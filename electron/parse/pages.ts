import { ROUTE } from '../../shared/canvasProtocol.ts';
import { ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

import {
  resolveChunks
} from './astroParser.ts';
import { parseMarkdownPage, serializeMarkdownPage } from '../../engine/markdown/parse.ts';
import { assertInProject } from '../fs/inProject.ts';
import { digestOf, projectFs, type WriteError } from '../fs/projectFs.ts';
import { mkdirRecorded, noteOwnWrite } from '../fs/ownWrite.ts';
import { parseProjectRoot, type Digest } from '../../shared/domain/paths.ts';
import { settledWrite } from '../fs/writeBase.ts';
import { handle } from '../ipcHandle.ts';
import { parseFolderDir, parsePageCreate, parsePageDelete, parsePageDynamicPaths, parsePageFolderRename, parsePageImportPathFor, parsePageGetOrder, parsePageMove, parsePageRead, parsePageRebaseImport, parsePageRename, parsePageReorder, parsePageWrite, parsePageWriteRaw } from '../ipcRequests.ts';
import { readAtomCrafterJson, writeAtomCrafterJson } from '../atomCrafter.ts';
import { moveProjectFile, removeProjectFile, removeProjectTree, writeProjectFiles } from '../fs/projectText.ts';
import { rewritePageReferences } from './pageLinkRewrite.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { openDocument } from '../../engine/document/documentHost.ts';
import { applyIntent, type Intent } from '../../engine/edit/intent.ts';
import { plan } from '../../engine/edit/planner.ts';
import { applySplices } from '../../engine/edit/splice.ts';
import type { PageOrderResult, PageRenameRequest, PageRenameResult, PageReorderRequest } from '../../shared/ipcContracts.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { serializePage, serializeNodes } from '../../engine/astro/print.ts';
import { parseTemplate } from '../../engine/astro/parseTemplate.ts';
import { type PageModel, type PageImport } from '../../shared/domain/pageModel.ts';
import { childrenOf, chunkFileOf, type Node } from '../../shared/domain/pageNode.ts';

type ProjectRoot = () => string | null;
type PagesSend = (channel: string, payload?: unknown) => void;

export interface RegisterPagesBag {
  send: PagesSend;
  projectRoot: ProjectRoot;
  getWindow: () => unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** IPC receive narrow for template:serializeNodes. */
function receiveNodes(nodes: unknown): Node[] {
  return Array.isArray(nodes) ? (nodes as Node[]) : [];
}


let projectRoot: ProjectRoot = () => null;
let send: PagesSend = () => {};

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

// Root the caller can trust — every handle throws rather than fake a
// welcome-screen empty shape when nothing is open.
function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

// Same containment the create/move/pagefolder handles need, one level
// tighter than the open project: a page cannot leave src/pages.
function resolvePagesDir(root: string, rel: string): string {
  const pagesDir = path.join(root, 'src', 'pages');
  const full = path.resolve(pagesDir, rel);
  if (full !== pagesDir && !full.startsWith(pagesDir + path.sep)) {
    throw new Error('Invalid folder.');
  }
  return full;
}

// The page formats Astro routes from a file: .astro, plus markdown when the
// project has the integration for it (.md always, .mdx via @astrojs/mdx).
const PAGE_MD_RE = /\.mdx?$/i;
const isMarkdownPage = (p: string): boolean => PAGE_MD_RE.test(p);
const isMdx = (p: string): boolean => /\.mdx$/i.test(p);

// The route a file under src/pages serves: index → /, foo/index → /foo.
// Throws without identity or when the file isn't under src/pages — the
// caller is expected to have a real page, not a guess.
export function routeForPage(pagePath: string): string {
  const root = requireRoot();
  const abs = assertInProject(pagePath, root);
  const pagesDir = path.join(root, 'src', 'pages');
  if (abs !== pagesDir && !abs.startsWith(pagesDir + path.sep)) {
    throw new Error('Not a page under src/pages.');
  }
  let rel = toPosix(path.relative(pagesDir, abs)).replace(/\.(astro|mdx?)$/i, '');
  if (rel === 'index') return '/';
  if (rel.endsWith('/index')) rel = rel.slice(0, -'/index'.length);
  return '/' + rel;
}

function routeVariants(route: string): string[] {
  if (route.includes('[')) return [];
  if (route === '/') return ['/'];
  const bare = route.endsWith('/') ? route.slice(0, -1) : route;
  return [bare, `${bare}/`];
}

function listMarkupFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name === '.git') continue;
      const full = path.join(current, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && /\.(astro|mdx)$/i.test(ent.name)) out.push(full);
    }
  };
  walk(dir);
  return out;
}

function rebaseDirectoryImports(source: string, fromDir: string, toDir: string): string {
  if (fromDir === toDir) return source;
  return source.replace(
    /(import\s[^'"]*?from\s*['"])(\.\.?\/[^'"]+)(['"])/g,
    (_m: string, pre: string, spec: string, post: string) => {
      const abs = path.resolve(fromDir, spec);
      let rel = toPosix(path.relative(toDir, abs));
      if (!rel.startsWith('.')) rel = './' + rel;
      return pre + rel + post;
    }
  );
}

function renamePage(payload: PageRenameRequest): PageRenameResult {
  const from = typeof payload.from === 'string' ? payload.from : '';
  const to = typeof payload.to === 'string' ? payload.to : '';
  if (!from || !to) return err({ code: 'INVALID', message: 'Invalid page name' });

  const root = requireRoot();
  const source0 = assertInProject(from, root);
  const pagesDir = path.join(root, 'src', 'pages');
  const dest = path.resolve(pagesDir, to);
  if (!dest.startsWith(pagesDir + path.sep)) return err({ code: 'INVALID', message: 'Invalid destination.' });
  if (source0 === dest) return ok({ renamedFile: dest, updatedFiles: [] });
  if (fs.existsSync(dest)) {
    return err({ code: 'CONFLICT', existing: dest, message: 'name already in use' });
  }

  const oldRoute = routeForPage(source0);
  const newRoute = routeForPage(dest);
  const ctxBase = {
    oldPagePath: source0,
    newPagePath: dest,
    oldRoutes: routeVariants(oldRoute),
    newRoute,
  };

  const srcDir = path.join(root, 'src');
  const rewritten = new Map<string, string>();
  for (const file of listMarkupFiles(srcDir)) {
    const source = fs.readFileSync(file, 'utf8');
    const next = rewritePageReferences(source, { ...ctxBase, importerPath: file });
    if (next !== source) rewritten.set(file, next);
  }

  let pageSource = rewritten.get(source0) ?? fs.readFileSync(source0, 'utf8');
  const pageRewritten = rewritten.has(source0);
  pageSource = rebaseDirectoryImports(pageSource, path.dirname(source0), path.dirname(dest));

  mkdirRecorded(path.dirname(dest));
  writeConfined(dest, pageSource);
  removeProjectFile(root, source0);

  const others = new Map<string, string>();
  for (const [file, next] of rewritten) {
    if (file === source0) continue;
    others.set(file, next);
  }
  writeProjectFiles(root, others);

  const updatedFiles = [...others.keys()];
  if (pageRewritten) updatedFiles.push(dest);
  return ok({ renamedFile: dest, updatedFiles });
}

function readOrder(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function readPageOrder(): PageOrderResult {
  try {
    const root = projectRoot();
    if (!root) return { order: [] };
    const fallback: string[] = [];
    const data = readAtomCrafterJson(root, 'pages.json', { order: fallback });
    return { order: readOrder(data.order) };
  } catch {
    return { order: [] };
  }
}

function writePageOrder(payload: PageReorderRequest): PageOrderResult {
  const root = requireRoot();
  const order = readOrder(payload.order);
  writeAtomCrafterJson(root, 'pages.json', { order });
  return { order };
}

// ---------------------------------------------------------------------------
// HTML chunks — resolution lives in astroParser so the dev server's marker
// config can reuse it.
// ---------------------------------------------------------------------------

// Writes any edited chunk subtrees back to their .html files. Compares
// normalized (reparsed) forms so untouched chunks aren't rewritten just for
// formatting differences.
function writeChunks(model: PageModel): void {
  const walk = (list: Node[]): void => {
    for (const node of list) {
      const chunkFile = chunkFileOf(node);
      const kids = childrenOf(node);
      if (chunkFile && Array.isArray(kids)) {
        const next = serializeNodes(kids);
        let unchanged = false;
        try {
          const disk = fs.readFileSync(chunkFile, 'utf8');
          const parsed = parseTemplate(disk);
          unchanged = parsed.clean && serializeNodes(parsed.nodes) === next;
        } catch {
          /* file missing — write it */
        }
        if (!unchanged) {
          writeConfined(chunkFile, next);
        }
      }
      if (Array.isArray(kids)) walk(kids);
    }
  };
  walk(model.nodes);
}

function editedText(pagePath: string, intents: readonly Intent[]): string {
  const disk = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, 'utf8') : '';
  if (!isMarkdownPage(pagePath)) {
    const planned = plan(disk, intents);
    if (planned.ok) return applySplices(disk, planned.value);
    const page = intents.filter((i) => i.kind === 'set-page').pop();
    if (planned.error.code !== 'not-editable' || page === undefined) throw new Error(planned.error.message);
    return serializePage(page.model);
  }
  let model = parseMarkdownPage(disk, { mdx: isMdx(pagePath) }).model;
  for (const intent of intents) {
    const applied = applyIntent(model, intent);
    if (!applied.ok) throw new Error(applied.error.message);
    model = applied.value;
  }
  return serializeMarkdownPage(model);
}

const styleReloads = new Map<string, () => void>();

export function styleBlocks(text: string): string {
  return (String(text).match(/<style[\s>][\s\S]*?<\/style>/gi) || []).join('\n');
}

function notifyStylesChanged(pagePath: string): void {
  send('page:maybe-changed', { styles: true, path: pagePath });
}

function writeConfined(pagePath: string, text: string, options?: { baseDigest?: Digest | null }): Result<{ digest: Digest }, WriteError> {
  const parsed = parseProjectRoot(requireRoot());
  if (!parsed.ok) throw new Error(parsed.error.message);
  const rel = path.relative(parsed.value, path.resolve(pagePath)).split(path.sep).join('/');
  const passDigest = options != null && 'baseDigest' in options;
  const written = projectFs.write(parsed.value, rel, Buffer.from(text, 'utf8'), {
    ...(passDigest ? { baseDigest: options.baseDigest ?? null } : {}),
  });
  if (!written.ok && !(written.error.code === 'conflict' && passDigest)) throw new Error(written.error.message);
  return written;
}

function cancelStyleReload(pagePath: string): void {
  const cancel = styleReloads.get(pagePath);
  if (cancel === undefined) return;
  styleReloads.delete(pagePath);
  cancel();
}

export function writePageText(pagePath: string, text: string, baseDigest?: Digest | null, intents: readonly Intent[] = []): Result<{ digest: Digest }, WriteError> {
  let prev = '';
  let disk: Digest | null = null;
  try {
    const bytes = fs.readFileSync(pagePath);
    prev = bytes.toString('utf8');
    disk = digestOf(bytes);
  } catch {
    disk = null;
  }
  const stylesChanged = styleBlocks(prev) !== styleBlocks(text);
  const base = baseDigest === undefined ? disk : baseDigest;
  const failure: { error: WriteError | null } = { error: null };
  const host = base === null ? null : openDocument<Intent>(base, {
    readDigest: () => digestOf(fs.readFileSync(pagePath)),
    write: (bytes, writeBase) => {
      const attempt = writeConfined(pagePath, bytes, { baseDigest: writeBase });
      if (!attempt.ok) failure.error = attempt.error;
      return attempt;
    },
  }, (run, ms) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  });
  let written: Result<{ digest: Digest }, WriteError>;
  if (host === null || intents.length === 0) {
    written = writeConfined(pagePath, text, baseDigest === undefined ? undefined : { baseDigest: base });
  } else {
    for (const intent of intents) host.intent(intent);
    const saved = host.save(text);
    const error = failure.error;
    if (saved.ok) written = ok({ digest: saved.digest });
    else if (saved.status === 'conflict' || error?.code === 'conflict') {
      written = err(error ?? { code: 'conflict', message: 'The file changed since it was read.' });
    } else throw new Error(error?.message ?? 'The write failed.');
  }
  if (!written.ok) return written;
  cancelStyleReload(pagePath);
  if (!stylesChanged) return written;
  if (host === null || !/<style[\s>]/i.test(text)) {
    notifyStylesChanged(pagePath);
    return written;
  }
  styleReloads.set(pagePath, host.defer(() => {
    styleReloads.delete(pagePath);
    notifyStylesChanged(pagePath);
  }));
  return written;
}

// Fill a route pattern in with one entry's params: /posts/[slug] + {slug:'a'}
// → /posts/a. A rest param ([...path]) holds a whole segment run, and an
// undefined one collapses rather than writing "undefined" into the URL.
function fillRoute(pattern: string, params: Record<string, unknown> | null | undefined): string {
  const filled = pattern.replace(/\[(\.\.\.)?([^\]]+)\]/g, (_m: string, rest: string | undefined, name: string) => {
    const value = params?.[name];
    if (value == null) return '';
    return String(value)
      .split('/')
      .map((s) => encodeURIComponent(s))
      .join('/');
  });
  // A dropped rest param leaves a double slash or a trailing one behind.
  return filled.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
}

/**
 * Called once at app ready. Binds every page:* / pagefolder:* handle.
 * Uses `send` to tell the renderer when `<style>` text changed (canvas
 * style-module reload). `getWindow` unused.
 *
 * @param {{ send: Function, projectRoot: () => string|null, getWindow: Function }} bag
 */
export function registerPages({ send: s, projectRoot: pr, getWindow: _getWindow }: RegisterPagesBag): void {
  send = typeof s === 'function' ? s : () => {};
  projectRoot = pr;

  // Sync template codec for the code dock HTML pane (#103). sendSync so the
  // renderer can keep TemplateCodec synchronous on the typing path.
  ipcMain.on('template:serializeNodes', (event, nodes: unknown) => {
    try {
      event.returnValue = { ok: true, value: serializeNodes(receiveNodes(nodes)) };
    } catch (err) {
      event.returnValue = { ok: false, error: String(err instanceof Error ? err.message : err) };
    }
  });
  ipcMain.on('template:parseTemplate', (event, source: unknown) => {
    try {
      event.returnValue = { ok: true, value: parseTemplate(String(source ?? '')) };
    } catch (err) {
      event.returnValue = { ok: false, error: String(err instanceof Error ? err.message : err) };
    }
  });

  handle('page:read', parsePageRead, async (pagePath) => {
    const abs = assertInProject(pagePath, requireRoot());
    const bytes = fs.readFileSync(abs);
    const source = bytes.toString('utf8');
    const digest = digestOf(bytes);
    // Markdown builds the same tree from a different syntax, so everything
    // downstream — structure, props, text editing, undo — is unchanged. Only
    // the writer has to know which one it is; model.format carries that.
    if (isMarkdownPage(abs)) {
      return { ...parseMarkdownPage(source, { mdx: isMdx(abs) }), source, digest };
    }
    const parsed = parsePage(source);
    if (parsed.editable) resolveChunks(parsed.model, abs);
    return { ...parsed, source, digest };
  });

  handle('page:write', parsePageWrite, async ({ pagePath, intents, baseDigest }) => {
    const abs = path.resolve(pagePath);
    const source = editedText(abs, intents);
    const settled = settledWrite(abs, writePageText(abs, source, baseDigest, intents), source);
    if (!settled.ok) return settled;
    if (!isMarkdownPage(abs)) for (const intent of intents) if (intent.kind === 'set-page') writeChunks(intent.model);
    return { ok: true, source, digest: settled.digest };
  });

  handle('page:writeRaw', parsePageWriteRaw, async (payload) => {
    const abs = path.resolve(payload.pagePath);
    const source = payload.source;
    const settled = settledWrite(abs, writePageText(abs, source, payload.baseDigest), source);
    if (!settled.ok) return settled;
    return { ok: true, digest: settled.digest };
  });

  handle('page:create', parsePageCreate, async (payload) => {
    const name = payload.name;
    const layout = payload.layout;
    const root = requireRoot();
    const pagesDir = path.join(root, 'src', 'pages');
    let fileName = name.trim().replace(/\.astro$/i, '');
    fileName = fileName.replace(/[^a-zA-Z0-9/_-]+/g, '-');
    if (!fileName) throw new Error('Invalid page name');
    const pagePath = resolvePagesDir(root, fileName + '.astro');
    if (fs.existsSync(pagePath)) throw new Error('A page with that name already exists.');
    mkdirRecorded(path.dirname(pagePath));

    const model: PageModel = { imports: [], extraFrontmatter: '', nodes: [] };
    if (layout) {
      const rel = toPosix(path.relative(path.dirname(pagePath), layout.path));
      model.imports.push({ name: layout.name, path: rel.startsWith('.') ? rel : './' + rel });
      model.nodes.push({ id: 'layout', kind: 'component', name: layout.name, props: {}, children: [] });
    }
    writeConfined(pagePath, serializePage(model));
    return { pagePath };
  });

  handle('page:delete', parsePageDelete, async (pagePath) => {
    const root = requireRoot();
    const abs = assertInProject(pagePath, root);
    removeProjectFile(root, abs);
    return { ok: true };
  });

  // Moves/renames a page within src/pages. `to` is the new path relative to
  // the pages dir (with extension). When the folder changes, relative
  // imports in the file's frontmatter are rewritten so they keep resolving.
  handle('page:move', parsePageMove, async (payload) => {
    const from = payload.from;
    const to = payload.to;
    const root = requireRoot();
    const source0 = assertInProject(from, root);
    const pagesDir = path.join(root, 'src', 'pages');
    const dest = path.resolve(pagesDir, to);
    if (!dest.startsWith(pagesDir + path.sep)) throw new Error('Invalid destination.');
    if (source0 === dest) return { newPath: dest };
    if (fs.existsSync(dest)) throw new Error('A page with that name already exists there.');
    mkdirRecorded(path.dirname(dest));

    const source = rebaseDirectoryImports(
      fs.readFileSync(source0, 'utf8'),
      path.dirname(source0),
      path.dirname(dest),
    );
    writeConfined(dest, source);
    removeProjectFile(root, source0);
    return { newPath: dest };
  });

  handle('page:rename', parsePageRename, async (payload) => {
    try {
      return renamePage(payload);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return err({ code: 'INVALID', message });
    }
  });

  handle('page:getOrder', parsePageGetOrder, async () => readPageOrder());

  handle('page:reorder', parsePageReorder, async (payload) => writePageOrder(payload));

  handle('pagefolder:create', parseFolderDir, async (payload) => {
    mkdirRecorded(resolvePagesDir(requireRoot(), payload.dir));
    noteOwnWrite();
    return { ok: true };
  });

  handle('pagefolder:rename', parsePageFolderRename, async (payload) => {
    const root = requireRoot();
    const a = resolvePagesDir(root, payload.from);
    const b = resolvePagesDir(root, payload.to);
    if (fs.existsSync(b)) throw new Error('A folder with that name already exists.');
    moveProjectFile(root, a, b);
    return { ok: true };
  });

  handle('pagefolder:delete', parseFolderDir, async (payload) => {
    const root = requireRoot();
    const full = resolvePagesDir(root, payload.dir);
    const pagesDir = path.join(root, 'src', 'pages');
    if (full === pagesDir) throw new Error('Invalid folder.');
    removeProjectTree(root, full);
    return { ok: true };
  });

  // The concrete URLs a dynamic page stands for, by asking the dev server to
  // run its getStaticPaths. Returns [] for a static page, and for any
  // failure — a page that can't answer is previewed at its own pattern,
  // exactly as before. The renderer supplies devUrl; Pages does not ask Dev
  // server for it and does not start one.
  handle('page:dynamicPaths', parsePageDynamicPaths, async ({ pagePath, devUrl }) => {
    const root = requireRoot();
    const abs = assertInProject(pagePath, root);
    const pattern = routeForPage(abs);
    if (!pattern.includes('[') || !devUrl) return { entries: [] };
    const rel = toPosix(path.relative(root, abs));
    try {
      const res = await fetch(`${devUrl}${ROUTE.paths}?p=${encodeURIComponent(rel)}`);
      if (!res.ok) return { entries: [], error: `Dev server returned ${res.status}` };
      const data: unknown = await res.json();
      const record = isRecord(data) ? data : {};
      const rawEntries = Array.isArray(record['entries']) ? record['entries'] : [];
      const entries = rawEntries.map((e: unknown) => {
        // A dev server started before this app was updated still answers
        // with bare params objects — read both shapes rather than break its
        // preview.
        const row = isRecord(e) ? e : null;
        const paramsRaw = row && 'params' in row ? row['params'] : row;
        const params = isRecord(paramsRaw) ? paramsRaw : {};
        const props = row && 'props' in row ? row['props'] : null;
        return {
          params,
          props: props || null,
          route: fillRoute(pattern, params),
          // The values themselves read better in a picker than "slug=hello-world".
          label: Object.values(params).map(String).join(' / ') || pattern,
        };
      });
      const errVal = record['error'];
      const error = typeof errVal === 'string' ? errVal : errVal == null ? null : String(errVal);
      return { entries, error };
    } catch (err) {
      return { entries: [], error: String(err instanceof Error ? err.message : err) };
    }
  });

  handle('page:importPathFor', parsePageImportPathFor, async ({ pagePath, targetPath }) => {
    const root = requireRoot();
    const absPage = assertInProject(pagePath, root);
    const absTarget = assertInProject(targetPath, root);
    const rel = toPosix(path.relative(path.dirname(absPage), absTarget));
    const relative = rel.startsWith('.') ? rel : './' + rel;
    const srcDir = path.join(root, 'src');
    const srcRelative = absTarget.startsWith(srcDir + path.sep)
      ? toPosix(path.relative(srcDir, absTarget))
      : null;
    return { relative, srcRelative };
  });

  // The same import, written for another page.
  //
  // A relative specifier says where a file is FROM WHERE IT IS WRITTEN, so
  // `../assets/hero.png` copied from src/pages/index.astro into
  // src/pages/blog/post.astro points at nothing. Anything else — an alias, a
  // bare package, `astro:content` — means the same thing wherever it is
  // written, and is handed back untouched.
  handle('page:rebaseImport', parsePageRebaseImport, async ({ fromPagePath, toPagePath, spec }) => {
    const root = requireRoot();
    if (!spec.startsWith('.')) return { path: spec };
    if (!fromPagePath || !toPagePath) return { path: spec };
    const absFrom = assertInProject(fromPagePath, root);
    const absTo = assertInProject(toPagePath, root);
    const abs = path.resolve(path.dirname(absFrom), spec);
    const rel = toPosix(path.relative(path.dirname(absTo), abs));
    return { path: rel.startsWith('.') ? rel : './' + rel };
  });
}

export function cleanupPages(): void {
  for (const cancel of styleReloads.values()) cancel();
  styleReloads.clear();
}

