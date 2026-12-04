// Pages — every page:* and pagefolder:* handle, chunk writes, and the
// <style> nudge timers. Closing a project cancels those timers so a file
// cannot be rewritten after identity is cleared. Scan-to-be can call
// routeForPage; Pages itself never asks Dev for injected routes.

import { ROUTE } from '../../shared/canvasProtocol.ts';
import { ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

import {
  parsePage,
  serializePage,
  parseTemplate,
  serializeNodes,
  resolveChunks,
  type PageModel,
  type AstroNode,
  type PageImport,
} from './astroParser.ts';
import { isPageModel } from './pageModelWire.ts';
import { parseMarkdownPage, serializeMarkdownPage } from './markdownParser.ts';
import { markSelfWrite } from '../project/watch.ts';
import { assertInProject } from '../fs/inProject.ts';
import { digestOf, projectFs, type WriteError } from '../fs/projectFs.ts';
import { parseProjectRoot, type Digest } from '../../shared/domain/paths.ts';
import { requireBaseDigest, settledWrite } from '../fs/writeBase.ts';
import { handle } from '../ipcHandle.ts';
import { readAtomCrafterJson, writeAtomCrafterJson } from '../atomCrafter.ts';
import { moveProjectFile, removeProjectFile, removeProjectTree, writeProjectFiles } from '../fs/projectText.ts';
import { rewritePageReferences } from './pageLinkRewrite.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { PageOrderResult, PageRenameRequest, PageRenameResult, PageReorderRequest } from '../../shared/ipcContracts.ts';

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
function receiveNodes(nodes: unknown): AstroNode[] {
  return Array.isArray(nodes) ? (nodes as AstroNode[]) : [];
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

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  markSelfWrite(source0);
  markSelfWrite(dest);
  writeConfined(dest, pageSource);
  removeProjectFile(root, source0);

  const others = new Map<string, string>();
  for (const [file, next] of rewritten) {
    if (file === source0) continue;
    markSelfWrite(file);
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
  const walk = (list: AstroNode[]): void => {
    for (const node of list) {
      if (node.chunkFile && Array.isArray(node.children)) {
        const next = serializeNodes(node.children);
        let unchanged = false;
        try {
          const disk = fs.readFileSync(node.chunkFile, 'utf8');
          const parsed = parseTemplate(disk);
          unchanged = parsed.clean && serializeNodes(parsed.nodes) === next;
        } catch {
          /* file missing — write it */
        }
        if (!unchanged) {
          markSelfWrite(node.chunkFile);
          writeConfined(node.chunkFile, next);
        }
      }
      if (Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(model.nodes);
}

// ---------------------------------------------------------------------------
// Style nudge timers
//
// Astro's dev server serves a page's <style> block ONE EDIT BEHIND: after the
// file changes it re-renders the HTML correctly, but hands the browser the
// *previous* transform of `…?astro&type=style&…`, and that module overwrites
// the (correct) CSS inlined in the SSR'd HTML. So a style edit only appeared
// on the canvas once the NEXT edit pushed the stale transform along — which
// read as "the panel writes the wrong value". Writing the same bytes a
// second time flushes it. Plain .css files transform correctly, so this is
// only for .astro files that carry a <style> block.
// ---------------------------------------------------------------------------

const STYLE_NUDGE_MS = 150;
const styleNudges = new Map<string, ReturnType<typeof setTimeout>>(); // path -> pending timer

export function styleBlocks(text: string): string {
  return (String(text).match(/<style[\s>][\s\S]*?<\/style>/gi) || []).join('\n');
}

function notifyStylesChanged(pagePath: string): void {
  send('page:maybe-changed', { styles: true, path: pagePath });
}

function writeConfined(pagePath: string, text: string, options?: { rewriteIdentical?: boolean; baseDigest?: Digest | null }): Result<{ digest: Digest }, WriteError> {
  const parsed = parseProjectRoot(requireRoot());
  if (!parsed.ok) throw new Error(parsed.error.message);
  const rel = path.relative(parsed.value, path.resolve(pagePath)).split(path.sep).join('/');
  const passDigest = options != null && 'baseDigest' in options;
  const written = projectFs.write(parsed.value, rel, Buffer.from(text, 'utf8'), {
    rewriteIdentical: options?.rewriteIdentical === true,
    ...(passDigest ? { baseDigest: options.baseDigest ?? null } : {}),
  });
  if (!written.ok && !(written.error.code === 'conflict' && passDigest)) throw new Error(written.error.message);
  return written;
}

export function writePageText(pagePath: string, text: string, baseDigest?: Digest | null): Result<{ digest: Digest }, WriteError> {
  let prev = '';
  try {
    prev = fs.readFileSync(pagePath, 'utf8');
  } catch {
    /* new file */
  }
  const stylesChanged = styleBlocks(prev) !== styleBlocks(text);
  markSelfWrite(pagePath);
  const written = writeConfined(pagePath, text, baseDigest === undefined ? undefined : { baseDigest });
  if (!written.ok) return written;
  if (!/<style[\s>]/i.test(text)) {
    if (stylesChanged) notifyStylesChanged(pagePath);
    return written;
  }
  clearTimeout(styleNudges.get(pagePath)); // a newer edit supersedes this one's nudge
  styleNudges.set(
    pagePath,
    setTimeout(() => {
      styleNudges.delete(pagePath);
      try {
        // Skip it if anything has changed the file since — the nudge must
        // never resurrect text that's already been superseded.
        if (fs.readFileSync(pagePath, 'utf8') !== text) return;
        markSelfWrite(pagePath);
        writeConfined(pagePath, text, { rewriteIdentical: true });
      } catch {
        /* file moved or deleted — nothing to flush */
      }
      // After the nudge so Astro's style transform is current. Morph's
      // page-changed path does not re-fetch ?astro&type=style modules, so
      // the renderer must tell the canvas to reload them (dock AND styles
      // panel both persist through this write).
      if (stylesChanged) notifyStylesChanged(pagePath);
    }, STYLE_NUDGE_MS),
  );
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

  // Payloads are typed by IpcChannels, but the renderer is still the other side
  // of a trust boundary: the String(x ?? '') coercions below are deliberate.
  handle('page:read', async (pagePath) => {
    const abs = assertInProject(String(pagePath ?? ''), requireRoot());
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

  handle('page:write', async (payload) => {
    const baseDigest = requireBaseDigest(payload);
    const pagePath = payload.pagePath;
    // The wire model is `unknown`; check its structure before serialising it
    // (pageModelWire.ts says what is and isn't checked).
    const model = payload.model;
    if (model === undefined || model === null) throw new Error('Missing model.');
    if (!isPageModel(model)) throw new Error('Malformed page model.');
    const abs = path.resolve(String(pagePath ?? ''));
    const markdown = isMarkdownPage(abs);
    const source = markdown ? serializeMarkdownPage(model) : serializePage(model);
    const settled = settledWrite(abs, writePageText(abs, source, baseDigest), source);
    if (!settled.ok) return settled;
    if (!markdown) writeChunks(model);
    return { ok: true, source, digest: settled.digest };
  });

  handle('page:writeRaw', async (payload) => {
    const abs = path.resolve(String(payload.pagePath ?? ''));
    const source = String(payload.source ?? '');
    const settled = settledWrite(abs, writePageText(abs, source, requireBaseDigest(payload)), source);
    if (!settled.ok) return settled;
    return { ok: true, digest: settled.digest };
  });

  handle('page:create', async (payload) => {
    const name = payload.name;
    const layout = payload.layout;
    const root = requireRoot();
    const pagesDir = path.join(root, 'src', 'pages');
    let fileName = String(name ?? '').trim().replace(/\.astro$/i, '');
    fileName = fileName.replace(/[^a-zA-Z0-9/_-]+/g, '-');
    if (!fileName) throw new Error('Invalid page name');
    const pagePath = resolvePagesDir(root, fileName + '.astro');
    if (fs.existsSync(pagePath)) throw new Error('A page with that name already exists.');
    fs.mkdirSync(path.dirname(pagePath), { recursive: true });

    const model: PageModel = { imports: [], extraFrontmatter: '', nodes: [] };
    if (layout) {
      const rel = toPosix(path.relative(path.dirname(pagePath), layout.path));
      model.imports.push({ name: layout.name, path: rel.startsWith('.') ? rel : './' + rel });
      model.nodes.push({ id: 'layout', kind: 'component', name: layout.name, props: {}, children: [] });
    }
    markSelfWrite(pagePath);
    writeConfined(pagePath, serializePage(model));
    return { pagePath };
  });

  handle('page:delete', async (pagePath) => {
    const root = requireRoot();
    const abs = assertInProject(String(pagePath ?? ''), root);
    markSelfWrite(abs);
    removeProjectFile(root, abs);
    return { ok: true };
  });

  // Moves/renames a page within src/pages. `to` is the new path relative to
  // the pages dir (with extension). When the folder changes, relative
  // imports in the file's frontmatter are rewritten so they keep resolving.
  handle('page:move', async (payload) => {
    const from = payload.from;
    const to = payload.to;
    const root = requireRoot();
    const source0 = assertInProject(String(from ?? ''), root);
    const pagesDir = path.join(root, 'src', 'pages');
    const dest = path.resolve(pagesDir, String(to ?? ''));
    if (!dest.startsWith(pagesDir + path.sep)) throw new Error('Invalid destination.');
    if (source0 === dest) return { newPath: dest };
    if (fs.existsSync(dest)) throw new Error('A page with that name already exists there.');
    fs.mkdirSync(path.dirname(dest), { recursive: true });

    const source = rebaseDirectoryImports(
      fs.readFileSync(source0, 'utf8'),
      path.dirname(source0),
      path.dirname(dest),
    );
    markSelfWrite(source0);
    markSelfWrite(dest);
    writeConfined(dest, source);
    removeProjectFile(root, source0);
    return { newPath: dest };
  });

  handle('page:rename', async (payload) => {
    try {
      return renamePage(payload);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return err({ code: 'INVALID', message });
    }
  });

  handle('page:getOrder', async () => readPageOrder());

  handle('page:reorder', async (payload) => writePageOrder(payload));

  handle('pagefolder:create', async (payload) => {
    fs.mkdirSync(resolvePagesDir(requireRoot(), String(payload.dir ?? '')), { recursive: true });
    return { ok: true };
  });

  handle('pagefolder:rename', async (payload) => {
    const root = requireRoot();
    const a = resolvePagesDir(root, String(payload.from ?? ''));
    const b = resolvePagesDir(root, String(payload.to ?? ''));
    if (fs.existsSync(b)) throw new Error('A folder with that name already exists.');
    moveProjectFile(root, a, b);
    return { ok: true };
  });

  handle('pagefolder:delete', async (payload) => {
    const root = requireRoot();
    const full = resolvePagesDir(root, String(payload.dir ?? ''));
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
  ipcMain.handle('page:dynamicPaths', async (_e, payload: { pagePath?: unknown; devUrl?: unknown }) => {
    const pagePath = payload.pagePath;
    const devUrl = payload.devUrl;
    const root = requireRoot();
    const abs = assertInProject(String(pagePath ?? ''), root);
    const pattern = routeForPage(abs);
    if (!pattern.includes('[') || !devUrl) return { entries: [] };
    const rel = toPosix(path.relative(root, abs));
    try {
      const res = await fetch(`${String(devUrl)}${ROUTE.paths}?p=${encodeURIComponent(rel)}`);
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

  ipcMain.handle('page:importPathFor', async (_e, payload: { pagePath?: unknown; targetPath?: unknown }) => {
    const root = requireRoot();
    const absPage = assertInProject(String(payload.pagePath ?? ''), root);
    const absTarget = assertInProject(String(payload.targetPath ?? ''), root);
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
  ipcMain.handle('page:rebaseImport', async (_e, payload: { fromPagePath?: unknown; toPagePath?: unknown; spec?: unknown }) => {
    const fromPagePath = payload.fromPagePath;
    const toPagePath = payload.toPagePath;
    const root = requireRoot();
    const text = String(payload.spec || '');
    if (!text.startsWith('.')) return { path: text };
    if (!fromPagePath || !toPagePath) return { path: text };
    const absFrom = assertInProject(String(fromPagePath), root);
    const absTo = assertInProject(String(toPagePath), root);
    const abs = path.resolve(path.dirname(absFrom), text);
    const rel = toPosix(path.relative(path.dirname(absTo), abs));
    return { path: rel.startsWith('.') ? rel : './' + rel };
  });
}

/**
 * Host calls as part of cleanupAll(). Cancels pending nudge timers without
 * flushing them — a closed project must not rewrite a file after identity is
 * cleared. Does not unbind IPC. Idempotent.
 */
export function cleanupPages(): void {
  for (const t of styleNudges.values()) clearTimeout(t);
  styleNudges.clear();
}

