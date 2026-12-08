// Project on disk — create, install, scan, cms, src, and component.
//
// Welcome-screen create (`project:createAstro`, `project:createStarter`,
// `project:scaffold`) runs with identity `null`: nothing is open yet, so
// these never touch `projectRoot()` and never stamp one. `install()` is the
// other half — installing into the *open* project, exported for Dev server
// to call when it finds `node_modules` missing or incomplete.
//
// Every other handle here — scan, classes, cms:*, src:*, component:* —
// requires an open project: it ignores whatever `projectPath` the renderer
// sent and reads `projectRoot()` instead, throwing when nothing is open.
// JSON/JS collections stay here rather than moving to Content, which owns
// only Astro content collections.

import { ipcMain, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';

import { MODULE_EXT } from '../appPaths.ts';
import { ensureToolPath } from '../preview/run.ts';
import { scaffoldProject } from './scaffold.ts';
import { readMarkupClasses } from './markupClasses.ts';
import { atomDesignSystemDir, writeAtomDesignSystemProject } from '../design-system/designSystemProject.ts';
import { cloneGithubRepo, listGithubRepos } from './githubOpen.ts';
import { createStarter as buildStarter } from './starter.ts';
import { assertInProject, MAX_EDITABLE_BYTES } from '../fs/inProject.ts';
import { confine } from '../fs/confine.ts';
import { parseProjectRoot } from '../../shared/domain/paths.ts';
import { forgetOwnWrite, mkdirRecorded, noteOwnWrite, recordTreeGone } from '../fs/ownWrite.ts';
import { moveProjectFile, removeProjectTree, replaceProjectText } from '../fs/projectText.ts';
import {
  findCollections,
  replaceCollection,
  readGeneral,
  writeGeneral,
  GENERAL,
  type CollectionScanOpts,
} from '../parse/jsCollections.ts';
import { aliasMap, importersOf, resolveImport } from '../content/cmsRefs.ts';
import { componentFile, parseComponentFolder, type ComponentFileOpts } from '../properties/componentFile.ts';
import { moveComponentFile } from '../properties/componentMove.ts';
import { handle } from '../ipcHandle.ts';
import { parseComponentMove, parseFolderDir } from '../ipcRequests.ts';
import { componentUsage, instancesIn } from '../properties/componentUsage.ts';
import { parsePropSchema, type PropSchemaEntry } from '../../engine/astro/propSchema.ts';
import { parseExtendsTag, parseSlots, defaultSlotInline, rootTag, type RootTagResult } from '../../engine/astro/slots.ts';
import type { PageImport } from '../../shared/domain/pageModel.ts';
import type { Node } from '../../shared/domain/pageNode.ts';

const isWin = process.platform === 'win32';

type Send = (channel: string, payload?: unknown) => void;
type ProjectRoot = () => string | null;

export interface RegisterProjectBag {
  send: Send;
  projectRoot: () => string | null;
  getWindow: () => unknown;
}

let send: Send = () => {};
let projectRoot: ProjectRoot = () => null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errMessage(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const msg = Reflect.get(err, 'message');
    if (typeof msg === 'string') return msg;
  }
  return String(err);
}

function errCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null) {
    const code = Reflect.get(err, 'code');
    if (typeof code === 'string') return code;
  }
  return undefined;
}

function isDevExports(value: unknown): value is { trailingSlash: () => string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'trailingSlash') === 'function'
  );
}

function isPagesExports(
  value: unknown
): value is { routeForPage: (pagePath: string) => string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'routeForPage') === 'function'
  );
}

// Root the caller can trust — install() throws rather than fake a
// welcome-screen empty shape when nothing is open.
function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

function pathInside(projectPath: string, rel: string): string {
  const rootPath = fs.realpathSync(projectPath);
  const parsed = parseProjectRoot(rootPath);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const confined = confine(parsed.value, rel.split(path.sep).join('/'));
  if (!confined.ok) throw new Error(confined.error.message);
  return path.join(rootPath, ...confined.value.split('/'));
}

// Guards two creates from racing each other's file writes. Not consulted by
// install(): two calls to it while one is already running share the one
// child instead of throwing.
let creating = false;
// The child presently doing the create's own work (npm create-astro, or the
// post-create package install) — cleanup kills it without asking who owns
// it or what project it belongs to.
let createChild: ChildProcess | null = null;

interface InstallInFlight {
  proc: ChildProcess;
  promise: Promise<{ stdout: string; stderr: string }>;
}

// A project install in flight, kept so a second install() call while one is
// already running awaits the same child instead of racing it over the same
// node_modules.
let installInFlight: InstallInFlight | null = null;

type PackageManager = 'pnpm' | 'yarn' | 'bun' | 'npm';

function detectPackageManager(dir: string): PackageManager {
  if (fs.existsSync(path.join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(dir, 'yarn.lock'))) return 'yarn';
  if (fs.existsSync(path.join(dir, 'bun.lockb')) || fs.existsSync(path.join(dir, 'bun.lock')))
    return 'bun';
  return 'npm';
}

// The `npm install` (or pnpm/yarn/bun) child itself. Used both by install()
// against the open project and by the create flows against a folder that has
// no identity yet — the caller decides what `dir` means, this only runs the
// command and hands back the child so it can be tracked.
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000;

function spawnDependencyInstall(dir: string): InstallInFlight {
  ensureToolPath(); // npm/pnpm/yarn/bun are Node shims — same PATH problem as astro
  const pm = detectPackageManager(dir);
  send('progress', { message: `Installing dependencies (${pm} install)…` });
  const args = pm === 'npm' ? ['install', '--no-audit', '--no-fund'] : ['install'];
  const proc = spawn(isWin ? `${pm}.cmd` : pm, args, { cwd: dir, shell: isWin });
  const promise = new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killChild(proc);
    }, INSTALL_TIMEOUT_MS);
    proc.stdout?.on('data', (d: Buffer | string) => {
      stdout += d;
    });
    proc.stderr?.on('data', (d: Buffer | string) => {
      stderr += d;
    });
    proc.on('error', (err: Error) => {
      clearTimeout(timer);
      if (errCode(err) === 'ENOENT') {
        reject(
          new Error(
            `This project uses ${pm} (found its lockfile), but ${pm} is not installed. Install it and try again.`
          )
        );
      } else {
        reject(err);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`${pm} install timed out after ${INSTALL_TIMEOUT_MS / 60000} minutes.`));
      } else if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${pm} install failed: ${(stderr || stdout || '').slice(-400)}`));
      }
    });
  });
  return { proc, promise };
}

function killChild(proc: ChildProcess | null): void {
  if (!proc) return;
  try {
    if (isWin) spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { shell: true });
    else proc.kill('SIGTERM');
  } catch {
    /* already gone */
  }
}

async function withCreateGuard<T>(fn: () => Promise<T>): Promise<T> {
  if (creating) throw new Error('A project is already being created.');
  creating = true;
  try {
    return await fn();
  } finally {
    creating = false;
    createChild = null;
  }
}

/**
 * Installs into the open project. Throws without identity. Waits on (rather
 * than duplicates) an install already in flight — called directly here, and
 * lazily by Dev server when `node_modules` is missing or incomplete.
 */
export async function install(): Promise<{ ok: true }> {
  const root = requireRoot();
  if (installInFlight) {
    await installInFlight.promise;
    return { ok: true };
  }
  const { proc, promise } = spawnDependencyInstall(root);
  installInFlight = { proc, promise };
  try {
    await promise;
  } finally {
    if (installInFlight?.proc === proc) installInFlight = null;
  }
  return { ok: true };
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

// The page formats Astro routes from a file: .astro, plus markdown when the
// project has the integration for it (.md always, .mdx via @astrojs/mdx).
const PAGE_MD_RE = /\.mdx?$/i;

function listAstroFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      // Markdown only counts as a page. A .md under src/components isn't a
      // component, it's a README.
      else if (entry.name.endsWith('.astro') || (d.includes(`${path.sep}pages`) && PAGE_MD_RE.test(entry.name))) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out;
}

// The declaration text for every type this file imports, so `type Props =
// SeoProps` can be read when SeoProps lives in types.ts. One level deep and
// only within the project — enough for the shape components actually use,
// without turning this into a type checker.
function importedTypes(source: string, filePath: string, projectPath: string): string {
  const fm = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return '';
  const frontmatter = fm[1];
  if (frontmatter === undefined) return '';
  const out: string[] = [];
  const seen = new Set<string>();
  // `import type { A, B } from '…'`, `import { type A } from '…'`, and the
  // default form — a type-only import is the common way to write this, but a
  // plain `import { X }` of a type is legal too.
  const re = /import\s+(?:type\s+)?(\{[^}]*\}|[\w$]+)\s*from\s*['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(frontmatter)) !== null) {
    const clause = m[1];
    const spec = m[2];
    if (clause === undefined || spec === undefined) continue;
    const names = clause
      .replace(/[{}]/g, '')
      .split(',')
      .map((n) => {
        const cleaned = n.replace(/\btype\b/, '').split(/\s+as\s+/)[0];
        return cleaned === undefined ? '' : cleaned.trim();
      })
      .filter(Boolean);
    if (!names.length) continue;
    const target = resolveImportPath(projectPath, filePath, spec);
    if (!target || seen.has(target) || target.endsWith('.astro')) continue;
    seen.add(target);
    let text: string;
    try {
      text = fs.readFileSync(target, 'utf8');
    } catch {
      continue;
    }
    // Only the declarations that were actually imported, so an unrelated type
    // in the same file can't shadow one the component declares itself.
    for (const name of names) {
      const decl = new RegExp(
        `(?:^|\n)\\s*(?:export\\s+)?(?:type|interface)\\s+${name.replace(/[^\w$]/g, '')}\\b`
      ).exec(text);
      if (!decl) continue;
      const from = decl.index;
      // To the end of the declaration: an interface ends at its closing brace,
      // a type alias at the semicolon that closes it.
      let depth = 0;
      let end = text.length;
      for (let i = from; i < text.length; i++) {
        const c = text[i];
        if (c !== undefined && '{(['.includes(c)) depth++;
        else if (c !== undefined && '})]'.includes(c)) {
          depth--;
          if (depth === 0 && /\{/.test(text.slice(from, i))) {
            end = i + 1;
            break;
          }
        } else if (c === ';' && depth === 0 && from !== i) {
          end = i + 1;
          break;
        }
      }
      out.push(text.slice(from, end));
    }
  }
  return out.join('\n');
}

interface SafeSchema {
  schema: PropSchemaEntry[];
  extendsTag: string | null;
  slots: string[];
  slotText: boolean;
  renderTag: RootTagResult;
  hasRest: boolean;
}

function safeSchema(filePath: string, projectPath: string): SafeSchema {
  try {
    const source = fs.readFileSync(filePath, 'utf8');
    const schema = parsePropSchema(source, importedTypes(source, filePath, projectPath));
    resolveIdentifierDefaults(schema, source, filePath, projectPath);
    return {
      schema,
      extendsTag: parseExtendsTag(source),
      slots: parseSlots(source),
      // Where that default slot sits decides whether a fresh instance
      // arrives holding a word or empty — see defaultSlotInline.
      slotText: defaultSlotInline(source),
      // The HTML tag it renders as, so nesting rules apply through a
      // component the same way they do through a plain element.
      renderTag: rootTag(source),
      // A `...rest` spread on Astro.props means the component forwards
      // arbitrary attributes — the UI offers a free-form Attributes section.
      // Anchored to the end of the destructure rather than scanning forward
      // from its `{`: a rest element is always last, and looking forward
      // tripped over any `}` in front of it (`containerAttrs = {}, ...rest`).
      // The optional `: Type` covers an annotated destructure.
      hasRest: /\.\.\.\s*\w+\s*\}\s*(?::[^=]+)?=\s*Astro\.props/.test(source),
    };
  } catch {
    return { schema: [], extendsTag: null, slots: [], slotText: false, renderTag: null, hasRest: false };
  }
}

// ---------------------------------------------------------------------------
// Prop-default resolution: a default like `SITE_TITLE` is often an identifier
// imported from another module (or a local const in the frontmatter). Follow
// it to its literal value so the UI shows the real default.
// ---------------------------------------------------------------------------

function literalValue(raw: string | undefined): boolean | number | string | undefined {
  if (raw === undefined) return undefined;
  const s = raw.trim();
  if (/^(true|false)$/.test(s)) return s === 'true';
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  // Strings, including template literals without interpolation.
  if (/^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`$]*`)$/s.test(s)) {
    return s.slice(1, -1).replace(/\\(['"`\\])/g, '$1');
  }
  return undefined;
}

// Finds `export const NAME = <literal>` (or let/var, optional type note).
function constLiteralIn(code: string, name: string): boolean | number | string | undefined {
  const re = new RegExp(
    `(?:^|\\n)\\s*(?:export\\s+)?(?:const|let|var)\\s+${name}\\s*(?::[^=\\n]+)?=\\s*` +
      '("(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\'|`[^`$]*`|-?\\d+(?:\\.\\d+)?|true|false)'
  );
  const m = code.match(re);
  const raw = m?.[1];
  return raw !== undefined ? literalValue(raw) : undefined;
}

// Finds which module a named import binds `name` from: {orig, spec}.
function findNamedImport(code: string, name: string): { orig: string; spec: string } | null {
  const re = /import\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    const clause = m[1];
    const spec = m[2];
    if (clause === undefined || spec === undefined) continue;
    for (const part of clause.split(',')) {
      const seg = part.trim().replace(/^type\s+/, '');
      if (!seg) continue;
      const asMatch = seg.match(/^([\w$]+)\s+as\s+([\w$]+)$/);
      const orig = asMatch?.[1] !== undefined ? asMatch[1] : seg;
      const local = asMatch?.[2] !== undefined ? asMatch[2] : seg;
      if (local === name) return { orig, spec };
    }
  }
  return null;
}

function resolveModuleFile(spec: string, fromFile: string, projectPath: string): string | null {
  let base: string;
  if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec);
  else if (spec.startsWith('@/') || spec.startsWith('~/')) {
    base = path.join(projectPath, 'src', spec.slice(2));
  } else if (spec.startsWith('src/')) base = path.join(projectPath, spec);
  else return null;
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.mts`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.js'),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

function resolveIdentifierDefaults(
  schema: PropSchemaEntry[],
  source: string,
  filePath: string,
  projectPath: string
): void {
  for (const field of schema) {
    if (!Reflect.get(field, 'defaultExpr')) continue;
    const ident = String(field.default).trim();
    if (!/^[A-Za-z_$][\w$]*$/.test(ident)) continue;
    // Local const in the component's own frontmatter first.
    let value = constLiteralIn(source, ident);
    if (value === undefined) {
      const imp = findNamedImport(source, ident);
      if (imp) {
        const file = resolveModuleFile(imp.spec, filePath, projectPath);
        if (file) {
          try {
            value = constLiteralIn(fs.readFileSync(file, 'utf8'), imp.orig);
          } catch {
            /* unreadable module — leave the identifier as-is */
          }
        }
      }
    }
    if (value !== undefined) {
      field.default = value;
      Reflect.deleteProperty(field, 'defaultExpr');
      if (field.type === 'other') {
        field.type =
          typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string';
      }
    }
  }
}

// ---------------------------------------------------------------------------
// CMS — JSON data files under src/ edited as collections
// ---------------------------------------------------------------------------

const MAX_CMS_BYTES = 2 * 1024 * 1024;
// Config files that happen to live in src/ aren't content.
const CMS_SKIP = /^(tsconfig|jsconfig|package|package-lock|env\.d)\.json$/i;

// How a page's frontmatter is scanned: no exports there, and a list of plain
// strings is the content itself rather than a constant.
const PAGE_SCAN: CollectionScanOpts = { requireExport: false, allowPlainLists: true };

const isAstroRel = (rel: string): boolean => /\.astro$/i.test(String(rel || ''));

interface FrontmatterSpan {
  start: number;
  end: number;
}

// The frontmatter's own span, so a page's data can be read and written without
// the scanners ever seeing its markup.
function frontmatterSpan(source: string): FrontmatterSpan | null {
  const open = /^---[ \t]*\r?\n/.exec(source);
  if (!open) return null;
  const start = open[0].length;
  const close = source.slice(start).search(/\r?\n---[ \t]*(\r?\n|$)/);
  if (close === -1) return null;
  return { start, end: start + close };
}

function frontmatterOf(source: string): string | null {
  const span = frontmatterSpan(source);
  return span ? source.slice(span.start, span.end) : null;
}

// A JS/TS collection is addressed as `path/to/file.ts#EXPORT_NAME` — the file
// holds several, so the export name picks which one. A page's frontmatter uses
// the same form: `pages/index.astro#rotatingWords`.
function splitCmsRel(rel: unknown): { fileRel: string; exportName: string | null } {
  const at = String(rel || '').lastIndexOf('#');
  return at === -1
    ? { fileRel: String(rel || ''), exportName: null }
    : { fileRel: String(rel).slice(0, at), exportName: String(rel).slice(at + 1) };
}

// Refuses paths that escape src/.
function cmsAbs(projectPath: string, rel: string): string {
  const root = path.resolve(projectPath, 'src');
  const abs = path.resolve(root, rel || '');
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('Invalid data path');
  return abs;
}

// A field's type is inferred from its values, which can't tell a phone number
// from a line of text — or anything at all from an empty field. Types the user
// picked explicitly are remembered here, keyed by collection and field path.
const cmsMetaPath = (projectPath: string): string => path.join(projectPath, '.atomcrafter', 'cms.json');

function readCmsMeta(projectPath: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(cmsMetaPath(projectPath), 'utf8'));
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// Source files behind a symbol
// ---------------------------------------------------------------------------

type AliasEntry = [string, string[]];

// tsconfig/jsconfig `paths` for the open project, as [prefix, [targets]] with
// the trailing /* stripped. Astro's own config is extended, not read: only the
// project's aliases matter here, and those live in its own file.
function projectAliases(projectPath: string): AliasEntry[] {
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const file = path.join(projectPath, name);
    if (!fs.existsSync(file)) continue;
    try {
      // Config files allow comments and trailing commas; strip both rather
      // than pulling in a JSON5 parser for one field.
      const raw = fs
        .readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1')
        .replace(/,(\s*[}\]])/g, '$1');
      const json: unknown = JSON.parse(raw);
      if (!isRecord(json)) continue;
      const compilerOptions = json['compilerOptions'];
      if (!isRecord(compilerOptions)) continue;
      const paths = compilerOptions['paths'];
      if (!paths || !isRecord(paths)) continue;
      return Object.entries(paths).map(([k, v]): AliasEntry => [
        k.replace(/\*$/, ''),
        (Array.isArray(v) ? v : [v]).map((t) => String(t).replace(/\*$/, '')),
      ]);
    } catch {
      // A malformed config just means no aliases.
    }
  }
  return [];
}

const SRC_EXTS = ['', '.ts', '.js', '.mjs', '.mts', '.tsx', '.jsx', '.json', '.astro'] as const;

function firstExisting(base: string): string | null {
  for (const ext of SRC_EXTS) {
    const p = base + ext;
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  for (const ext of SRC_EXTS.slice(1)) {
    const p = path.join(base, 'index' + ext);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}

// The file an import specifier points at: relative paths, project aliases
// (`@/consts.ts`), and the usual extension guessing. Bare package names
// resolve to nothing — node_modules isn't the user's code to edit.
function resolveImportPath(projectPath: string, fromFile: string, spec: unknown): string | null {
  const s = String(spec || '');
  if (!s) return null;
  if (s.startsWith('.')) {
    return firstExisting(path.resolve(path.dirname(fromFile), s));
  }
  for (const [prefix, targets] of projectAliases(projectPath)) {
    if (!prefix || !s.startsWith(prefix)) continue;
    const rest = s.slice(prefix.length);
    for (const target of targets) {
      const found = firstExisting(path.resolve(projectPath, target, rest));
      if (found) return found;
    }
  }
  if (s.startsWith('/')) return firstExisting(path.join(projectPath, s.slice(1)));
  return null;
}

// 1-based line of `name`'s top-level declaration, so the editor can open on it.
function declarationLine(text: string, name: unknown): number {
  if (!name) return 0;
  const re = new RegExp(
    // `[ \t]*`, not `\s*`: with the m flag `\s` eats the newlines before the
    // declaration, and the match would start on a blank line above it.
    `^[ \\t]*(?:export\\s+)?(?:const|let|var|function|class)\\s+${String(name).replace(/[^\w$]/g, '')}\\b`,
    'm'
  );
  const m = re.exec(text);
  if (!m) return 0;
  return text.slice(0, m.index).split('\n').length;
}

interface ScannedComponent extends SafeSchema {
  path: string;
  name: string;
  folder: string;
  isLayout?: boolean;
  instances?: number;
}

interface CmsListFile {
  rel: string;
  name: string;
  dir: string;
  abs: string;
  fromFile?: boolean;
  fromPage?: boolean;
  data?: unknown;
  size?: number;
  error?: string;
}

/** IPC receive narrow for component:create. */
function receiveComponentCreateOpts(opts: unknown, projectPath: string): ComponentFileOpts {
  if (!isRecord(opts)) throw new Error('Invalid options.');
  const name = opts['name'];
  const pagePath = opts['pagePath'];
  if (typeof name !== 'string' || typeof pagePath !== 'string') {
    throw new Error('Invalid options.');
  }
  const out: ComponentFileOpts = { projectPath, pagePath, name };
  if (Array.isArray(opts['nodes'])) out.nodes = opts['nodes'] as Node[];
  if (Array.isArray(opts['imports'])) out.imports = opts['imports'] as PageImport[];
  if (Array.isArray(opts['props'])) {
    out.props = opts['props'].filter((p): p is string => typeof p === 'string');
  }
  if (typeof opts['blank'] === 'boolean') out.blank = opts['blank'];
  if (typeof opts['folder'] === 'string') out.folder = parseComponentFolder(opts['folder']);
  return out;
}

/**
 * Called once at app ready. Binds the folder-creation handles, the
 * `project:install` adapter, and every scan/cms/src/component handle.
 * Ignores `getWindow`; uses `send` and `projectRoot()`. Every handle below
 * `project:install` ignores whatever `projectPath` the renderer sent and
 * reads `projectRoot()` instead, throwing when nothing is open.
 *
 * @param {{ send: Function, projectRoot: () => string|null, getWindow: Function }} bag
 */
export function registerProject({ send: s, projectRoot: pr, getWindow: _getWindow }: RegisterProjectBag): void {
  send = s;
  projectRoot = pr;

  // Runs the real `npm create astro@latest`, answering the questions the CLI
  // would ask interactively with the choices collected in the app's wizard.
  // Output is streamed to the renderer so the user sees the same progress the
  // terminal would show. The chosen folder is the cwd and "." the target, so
  // create-astro never has to guess a name from a parent directory.
  ipcMain.handle('project:createAstro', async (_e, opts: unknown) =>
    withCreateGuard(async () => {
      const record = isRecord(opts) ? opts : {};
      const dir = record['dir'];
      const template = typeof record['template'] === 'string' ? record['template'] : 'basics';
      const doInstall = record['install'] === undefined ? true : Boolean(record['install']);
      const git = record['git'] === undefined ? true : Boolean(record['git']);
      const ai = record['ai'] === undefined ? false : Boolean(record['ai']);
      if (typeof dir !== 'string' || !dir || !fs.existsSync(dir)) {
        throw new Error('Choose a folder for the new project first.');
      }
      ensureToolPath(); // npm is a Node shim — same PATH problem as astro

      const args = [
        'create',
        'astro@latest',
        '.',
        '--',
        '--template',
        template,
        doInstall ? '--install' : '--no-install',
        git ? '--git' : '--no-git',
        ...(ai ? [] : ['--no-ai']),
        '--skip-houston',
        '--yes', // accept defaults for anything not covered above
      ];

      send('create:log', `> npm ${args.join(' ')}\n\n`);

      return new Promise<{ ok: true; installed: boolean }>((resolve, reject) => {
        let proc: ChildProcess;
        try {
          proc = spawn(isWin ? 'npm.cmd' : 'npm', args, {
            cwd: dir,
            shell: isWin,
            env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', CI: '1' },
          });
        } catch (err) {
          reject(new Error(`Could not run npm: ${errMessage(err)}`));
          return;
        }
        createChild = proc;

        let tail = '';
        const onOut = (d: Buffer | string): void => {
          // create-astro animates with cursor moves and line clears; strip the
          // escape codes so the log pane reads as plain text.
          const text = d
            .toString()
            .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
            .replace(/\r/g, '\n');
          tail = (tail + text).slice(-4000);
          send('create:log', text);
        };
        proc.stdout?.on('data', onOut);
        proc.stderr?.on('data', onOut);
        proc.on('error', (err: Error) => {
          reject(
            new Error(
              errCode(err) === 'ENOENT'
                ? 'npm could not be found. Install Node.js (which includes npm) and try again.'
                : `Could not run npm: ${errMessage(err)}`
            )
          );
        });
        proc.on('exit', (code) => {
          if (code === 0) {
            // Sanity-check that a project actually landed.
            if (!fs.existsSync(path.join(dir, 'package.json'))) {
              reject(new Error(`create-astro finished but no package.json appeared.\n\n${tail}`));
              return;
            }
            resolve({ ok: true, installed: doInstall });
          } else {
            reject(new Error(`create-astro exited with code ${code}.\n\n${tail}`));
          }
        });
      });
    })
  );

  // Starting from a starter. The scaffolder, the first commit and the
  // package's name are in ./starter.ts; what is here is the install that
  // follows and the log the wizard reads.
  ipcMain.handle('project:createStarter', async (_e, opts: unknown) =>
    withCreateGuard(async () => {
      const record = isRecord(opts) ? opts : {};
      const starter = typeof record['starter'] === 'string' ? record['starter'] : 'lumos';
      const parentPath = typeof record['parentPath'] === 'string' ? record['parentPath'] : undefined;
      const name = typeof record['name'] === 'string' ? record['name'] : undefined;
      ensureToolPath(); // npm and git are both on the PATH the Dock does not have
      const result = await buildStarter({
        starter,
        ...(parentPath !== undefined ? { parentPath } : {}),
        ...(name !== undefined ? { name } : {}),
        onLog: (text) => send('create:log', text),
      });
      send('create:log', '\n> installing dependencies\n');
      const { proc, promise } = spawnDependencyInstall(result.projectPath);
      createChild = proc;
      await promise;
      send('progress', { message: null });
      return result;
    })
  );

  ipcMain.handle('project:listGithubRepos', async () => listGithubRepos());

  ipcMain.handle('project:cloneGithub', async (_e, opts: unknown) => {
    const record = isRecord(opts) ? opts : {};
    const parentPath = typeof record['parentPath'] === 'string' ? record['parentPath'] : '';
    const repo = typeof record['repo'] === 'string' ? record['repo'] : '';
    const projectPath = await cloneGithubRepo(parentPath, repo);
    return { projectPath };
  });

  ipcMain.handle('project:createAtomDesignSystem', async (_e, opts: unknown) =>
    withCreateGuard(async () => {
      const record = isRecord(opts) ? opts : {};
      const parentPath = typeof record['parentPath'] === 'string' ? record['parentPath'] : '';
      const name = typeof record['name'] === 'string' ? record['name'] : '';
      const dir = atomDesignSystemDir(parentPath, name);
      writeAtomDesignSystemProject(dir, name.trim(), {
        settings: record['settings'],
        css: record['css'],
      });
      send('create:log', '\n> installing dependencies\n');
      const { proc, promise } = spawnDependencyInstall(dir);
      createChild = proc;
      await promise;
      send('progress', { message: null });
      return { projectPath: dir };
    })
  );

  ipcMain.handle('project:scaffold', async (_e, opts: unknown) =>
    withCreateGuard(async () => {
      const record = isRecord(opts) ? opts : {};
      const dir = record['dir'];
      const name = record['name'];
      if (typeof dir !== 'string' || typeof name !== 'string') {
        throw new Error('Invalid scaffold options.');
      }
      scaffoldProject(dir, name);
      const { proc, promise } = spawnDependencyInstall(dir);
      createChild = proc;
      await promise;
      return { ok: true };
    })
  );

  // Thin adapter: identity, not the renderer's path, decides what gets
  // installed into.
  ipcMain.handle('project:install', async () => install());

  ipcMain.handle('project:hasNodeModules', async () => {
    return fs.existsSync(path.join(requireRoot(), 'node_modules'));
  });

  ipcMain.handle('project:scan', async () => {
    const projectPath = requireRoot();
    // Pages and Dev are lazy-required at the call so CommonJS never sees a
    // half-built exports object, and so capability tests can inject fakes into
    // the module cache before the first scan.
    const pagesMod: unknown = require(`../parse/pages${MODULE_EXT}`);
    if (!isPagesExports(pagesMod)) throw new Error('pages.ts is missing routeForPage');
    const { routeForPage } = pagesMod;
    // Dev and Project on disk call into each other (trailingSlash / install);
    // lazy-required at the call so CommonJS never sees a half-built exports
    // object from either side.
    const devMod: unknown = require(`../preview/dev${MODULE_EXT}`);
    if (!isDevExports(devMod)) throw new Error('dev.ts is missing trailingSlash');
    const { trailingSlash } = devMod;

    const src = path.join(projectPath, 'src');
    const pagesDir = path.join(src, 'pages');
    const layoutsDir = path.join(src, 'layouts');
    const componentsDir = path.join(src, 'components');

    const pages = listAstroFiles(pagesDir).map((p) => ({
      path: p,
      name: toPosix(path.relative(pagesDir, p)),
      route: routeForPage(p),
    }));

    // Including empty directories: pages for the pages tree, components for the list.
    const listSubdirs = (rootDir: string): string[] => {
      const folders: string[] = [];
      if (!fs.existsSync(rootDir)) return folders;
      const walkDirs = (d: string): void => {
        for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const full = path.join(d, entry.name);
          folders.push(toPosix(path.relative(rootDir, full)));
          walkDirs(full);
        }
      };
      walkDirs(rootDir);
      return folders;
    };
    const pageFolders = listSubdirs(pagesDir);
    const componentFolders = listSubdirs(componentsDir);

    // `folder` groups these in the components panel. Layouts are relative to
    // src, so they read as the folder they're actually in ("layouts", or
    // "layouts/marketing"); components are relative to src/components, whose
    // own root is the ungrouped case.
    const layouts: ScannedComponent[] = listAstroFiles(layoutsDir).map((p) => ({
      path: p,
      name: path.basename(p, '.astro'),
      folder: toPosix(path.relative(src, path.dirname(p))),
      isLayout: true,
      ...safeSchema(p, projectPath),
    }));

    const components: ScannedComponent[] = listAstroFiles(componentsDir).map((p) => ({
      path: p,
      name: path.basename(p, '.astro'),
      folder: toPosix(path.relative(componentsDir, path.dirname(p))),
      ...safeSchema(p, projectPath),
    }));

    // Instance counts: how often each component is used across every .astro
    // file in src (pages, layouts, and other components).
    const allSources = listAstroFiles(src).map((file) => {
      try {
        return { file, text: fs.readFileSync(file, 'utf8') };
      } catch {
        return { file, text: '' };
      }
    });
    // Layouts are counted too: they show up in the palette alongside
    // components, so the instance line has to mean the same thing for both.
    // Counted by the same function the "where is it used" list counts with —
    // when the number and the list disagree, nothing says which one is wrong.
    // That function counts under the name each FILE imports it as: a layout
    // imported as `Layout` is never written `<BaseLayout>`, and counting the
    // filename found none of them.
    const importAliases = aliasMap(projectPath);
    for (const comp of [...components, ...layouts]) {
      comp.instances = allSources.reduce(
        (n, { file, text }) =>
          n +
          (path.resolve(file) === path.resolve(comp.path)
            ? 0 // a file is not one of its own users
            : instancesIn(text, { file, targetPath: comp.path, name: comp.name, aliases: importAliases })),
        0
      );
    }

    return { pages, layouts, components, pageFolders, componentFolders, trailingSlash: trailingSlash() };
  });

  // Every CSS class name used anywhere under src/ — class attributes in markup
  // plus selectors in stylesheets and <style> blocks — for the class-prop
  // autocomplete in the props panel.
  ipcMain.handle('project:classes', async () => {
    const projectPath = requireRoot();
    const out = new Set<string>();
    const exts = /\.(astro|css|scss|less|html|jsx|tsx|js|ts|vue|svelte)$/i;
    const files: string[] = [];
    const walk = (d: string): void => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(d, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else if (exts.test(e.name)) files.push(full);
      }
    };
    walk(path.join(projectPath, 'src'));

    const addCssClasses = (css: string): void => {
      const re = /(?:^|[\s,{>~+()])\.(-?[A-Za-z_][A-Za-z0-9_-]*)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(css)) !== null) {
        const cls = m[1];
        if (cls !== undefined) out.add(cls);
      }
    };
    for (const f of files) {
      let content: string;
      try {
        content = fs.readFileSync(f, 'utf8');
      } catch {
        continue;
      }
      if (/\.(css|scss|less)$/i.test(f)) {
        addCssClasses(content);
        continue;
      }
      const attrRe = /class(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let m: RegExpExecArray | null;
      while ((m = attrRe.exec(content)) !== null) {
        for (const t of (m[1] ?? m[2] ?? '').split(/\s+/)) if (t) out.add(t);
      }
      const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
      let sm: RegExpExecArray | null;
      while ((sm = styleRe.exec(content)) !== null) {
        const css = sm[1];
        if (css !== undefined) addCssClasses(css);
      }
    }
    return [...out].sort();
  });

  // Class names Add class suggests. Markup and scripts under src/ and public/.
  // Stylesheet-only names stay on project:classes for the selector and Settings.
  ipcMain.handle('project:markupClasses', async () => readMarkupClasses(requireRoot()));

  // Where an import in a page actually points. The tag name is only a local
  // binding — `import Layout from '@/layouts/BaseLayout.astro'` renders as
  // <Layout> — so drilling into a component has to follow the import, not the
  // name.
  ipcMain.handle('project:resolveImport', async (_e, payload: unknown) => {
    const record = isRecord(payload) ? payload : {};
    return {
      path: resolveImport(requireRoot(), String(record['fromFile'] ?? ''), String(record['spec'] ?? '')),
    };
  });

  // Every .json under src/, with its parsed contents. Files are small enough
  // that parsing them all up front is cheaper than a round trip per collection,
  // and it lets the panel show item counts without opening anything.
  ipcMain.handle('cms:list', async () => {
    const projectPath = requireRoot();
    const root = path.join(projectPath, 'src');
    const files: CmsListFile[] = [];
    if (!fs.existsSync(root)) return { files };
    const walk = (dir: string, rel: string): void => {
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        const entryRel = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(full, entryRel);
        } else if (/\.(ts|js|mjs|mts)$/i.test(entry.name) && !/\.d\.ts$/i.test(entry.name)) {
          // Exported record arrays edit like a JSON collection. They're grouped
          // under their file rather than their folder, since one file usually
          // holds several and the folder alone wouldn't tell them apart.
          let source = '';
          try {
            if (fs.statSync(full).size > MAX_CMS_BYTES) continue;
            source = fs.readFileSync(full, 'utf8');
          } catch {
            continue;
          }
          if (!/export\s+const\s+[A-Za-z_$][\w$]*\s*(?::[^=]+)?=\s*\[/.test(source)) continue;
          // Single values (site name, url, a count) have no rows to repeat, so
          // they ride together as one "General" record at the top of the file's
          // group rather than being invisible.
          const general = readGeneral(source);
          if (general) {
            files.push({
              rel: `${entryRel}#${GENERAL}`,
              name: 'General',
              dir: entryRel,
              abs: full,
              fromFile: true,
              data: general,
            });
          }
          for (const col of findCollections(source)) {
            if (!col.data) continue; // computed contents — nothing safe to write back
            files.push({
              rel: `${entryRel}#${col.name}`,
              name: col.name,
              dir: entryRel, // the file is the group
              abs: full,
              fromFile: true,
              data: col.data,
            });
          }
        } else if (/\.astro$/i.test(entry.name)) {
          // A page's own data — the lists and values declared in its
          // frontmatter — edits like any other collection, grouped under the
          // page. Nothing is exported there, and a list of plain strings is
          // content rather than a constant, so the scan is told both.
          let source = '';
          try {
            if (fs.statSync(full).size > MAX_CMS_BYTES) continue;
            source = fs.readFileSync(full, 'utf8');
          } catch {
            continue;
          }
          const body = frontmatterOf(source);
          if (!body) continue;
          // Single values ride together as one "General" record, the same way a
          // data file's do.
          const general = readGeneral(body, PAGE_SCAN);
          if (general) {
            files.push({
              rel: `${entryRel}#${GENERAL}`,
              name: 'General',
              dir: entryRel,
              abs: full,
              fromFile: true,
              fromPage: true,
              data: general,
            });
          }
          for (const col of findCollections(body, PAGE_SCAN)) {
            if (!col.data) continue;
            files.push({
              rel: `${entryRel}#${col.name}`,
              name: col.name,
              dir: entryRel,
              abs: full,
              fromFile: true,
              fromPage: true,
              data: col.data,
            });
          }
        } else if (/\.json$/i.test(entry.name) && !CMS_SKIP.test(entry.name)) {
          const file: CmsListFile = { rel: entryRel, name: entry.name, dir: rel, abs: full };
          try {
            const stat = fs.statSync(full);
            file.size = stat.size;
            if (stat.size > MAX_CMS_BYTES) {
              file.error = 'This file is too large to edit here (over 2 MB).';
            } else {
              file.data = JSON.parse(fs.readFileSync(full, 'utf8'));
            }
          } catch (err) {
            file.error = `Not valid JSON — ${String(errMessage(err) || err).replace(/\s+in JSON.*$/, '')}`;
          }
          files.push(file);
        }
      }
    };
    walk(root, '');
    files.sort((a, b) => a.rel.localeCompare(b.rel));
    return { files };
  });

  ipcMain.handle('cms:read', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const rel = isRecord(payload) ? payload['rel'] : undefined;
    const { fileRel, exportName } = splitCmsRel(rel);
    const abs = cmsAbs(projectPath, fileRel);
    if (!exportName) return { data: JSON.parse(fs.readFileSync(abs, 'utf8')) };
    const file = fs.readFileSync(abs, 'utf8');
    // A page's data lives in its frontmatter; everything below it is markup the
    // scanners must never see.
    const page = isAstroRel(fileRel);
    const source = page ? frontmatterOf(file) : file;
    if (source == null) throw new Error(`src/${fileRel} has no frontmatter.`);
    const scan = page ? PAGE_SCAN : undefined;
    if (exportName === GENERAL) {
      const general = readGeneral(source, scan);
      if (!general) throw new Error(`src/${fileRel} has no single values left to edit.`);
      return { data: general };
    }
    const col = findCollections(source, scan).find((c) => c.name === exportName);
    if (!col) {
      throw new Error(
        page
          ? `${exportName} is no longer declared in src/${fileRel}.`
          : `${exportName} is no longer exported from src/${fileRel}.`
      );
    }
    if (!col.data) throw new Error(`${exportName} isn't plain data — ${col.reason}.`);
    return { data: col.data };
  });

  // Writes the collection back, matching the file's existing indentation so
  // the diff stays limited to what the user actually changed.
  ipcMain.handle('cms:write', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const record = isRecord(payload) ? payload : {};
    const rel = record['rel'];
    const data = record['data'];
    const { fileRel, exportName } = splitCmsRel(rel);
    if (exportName) {
      const abs = cmsAbs(projectPath, fileRel);
      if (!fs.existsSync(abs)) throw new Error(`src/${fileRel} no longer exists.`);
      // Only the edited span is rewritten — imports, comments and the file's
      // other exports are left exactly as they were.
      const file = fs.readFileSync(abs, 'utf8');
      // Only the frontmatter is handed to the writer for a page, and only its
      // span is spliced back — the markup below is never re-serialized.
      const page = isAstroRel(fileRel);
      const span = page ? frontmatterSpan(file) : null;
      if (page && !span) throw new Error(`src/${fileRel} has no frontmatter.`);
      const source = page && span ? file.slice(span.start, span.end) : file;
      const scan = page ? PAGE_SCAN : undefined;
      const written =
        exportName === GENERAL
          ? writeGeneral(source, isRecord(data) ? data : {}, scan)
          : replaceCollection(source, exportName, Array.isArray(data) ? data : [], scan);
      if (written == null) throw new Error(`Couldn't write ${exportName} back into src/${fileRel}.`);
      const next = page && span ? file.slice(0, span.start) + written + file.slice(span.end) : written;
      replaceProjectText(projectPath, abs, next);
      send('cms:changed', {});
      // Editing a page's own frontmatter changes a file the editor may have
      // open. Our writes are invisible to the watcher, so say so directly —
      // otherwise the model would keep the old data and write it back over this.
      if (page) send('fs:changed', { files: [abs] });
      return { ok: true };
    }
    const abs = cmsAbs(projectPath, String(rel || ''));
    // A save still in flight when the collection is deleted must not recreate
    // the file — the editor closes a moment after the delete lands.
    if (!fs.existsSync(abs)) throw new Error(`src/${rel} no longer exists.`);
    let indent: string | number = 2;
    let trailingNewline = true;
    const before = fs.readFileSync(abs, 'utf8');
    const match = before.match(/\n([ \t]+)\S/);
    const indentGroup = match?.[1];
    if (indentGroup !== undefined) indent = indentGroup === '\t' ? '\t' : indentGroup.length;
    trailingNewline = /\n$/.test(before);
    replaceProjectText(projectPath, abs, JSON.stringify(data, null, indent) + (trailingNewline ? '\n' : ''));
    send('cms:changed', {});
    return { ok: true };
  });

  // New collections land in src/data/, the conventional home for Astro content
  // that isn't a content collection.
  ipcMain.handle('cms:create', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const name = isRecord(payload) ? payload['name'] : undefined;
    const slug = String(name)
      .trim()
      .toLowerCase()
      .replace(/\.json$/i, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    if (!slug) throw new Error('Give the collection a name.');
    const rel = `data/${slug}.json`;
    const abs = cmsAbs(projectPath, rel);
    if (fs.existsSync(abs)) throw new Error(`src/${rel} already exists.`);
    mkdirRecorded(path.dirname(abs));
    replaceProjectText(projectPath, abs, '[]\n');
    send('cms:changed', {});
    return { rel };
  });

  ipcMain.handle('cms:meta', async () => ({ meta: readCmsMeta(requireRoot()) }));

  ipcMain.handle('cms:setMeta', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const record = isRecord(payload) ? payload : {};
    const rel = record['rel'];
    const fields = record['fields'];
    if (typeof rel !== 'string') throw new Error('Invalid meta path.');
    const meta = readCmsMeta(projectPath);
    if (isRecord(fields) && Object.keys(fields).length) meta[rel] = fields;
    else delete meta[rel];
    const file = cmsMetaPath(projectPath);
    mkdirRecorded(path.dirname(file));
    replaceProjectText(projectPath, file, JSON.stringify(meta, null, 2) + '\n');
    return { ok: true };
  });

  // Deleting a collection rewrites the pages that imported it (see cmsRefs.js):
  // the import becomes `const clients = []`, which leaves every
  // `clients.map(...)` on the page working and rendering nothing.

  ipcMain.handle('cms:usage', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const rel = isRecord(payload) ? payload['rel'] : undefined;
    const abs = cmsAbs(projectPath, splitCmsRel(rel).fileRel);
    return { files: importersOf(projectPath, abs).map((h) => h.rel) };
  });

  ipcMain.handle('cms:delete', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const rel = isRecord(payload) ? payload['rel'] : undefined;
    const relStr = String(rel || '');
    // An export shares its file with other code, so there's no file to trash and
    // removing the statement is a code edit, not a content one.
    if (splitCmsRel(rel).exportName) {
      throw new Error('This collection is an export inside a source file — remove it in code.');
    }
    const abs = cmsAbs(projectPath, relStr);
    const hits = importersOf(projectPath, abs);
    for (const hit of hits) {
      replaceProjectText(projectPath, hit.file, hit.next);
    }
    await shell.trashItem(abs);
    const meta = readCmsMeta(projectPath);
    if (meta[relStr]) {
      delete meta[relStr];
      replaceProjectText(projectPath, cmsMetaPath(projectPath), JSON.stringify(meta, null, 2) + '\n');
    }
    send('cms:changed', {});
    // Our own writes are invisible to the watcher, so tell the app directly —
    // an open page holding the old import needs to reload.
    if (hits.length) send('fs:changed', { files: hits.map((h) => h.file) });
    return { ok: true, rewritten: hits.map((h) => h.rel) };
  });

  // Turn a piece of a page into a component of its own. The file is worked out
  // in componentFile.ts; writing it belongs here, with every other write.
  ipcMain.handle('component:create', async (_e, opts: unknown) => {
    const createOpts = receiveComponentCreateOpts(opts, requireRoot());
    const { path: target, rel, text } = componentFile(createOpts);
    mkdirRecorded(path.dirname(target));
    replaceProjectText(requireRoot(), target, text);
    return { path: target, rel, name: createOpts.name, text };
  });

  handle('componentfolder:create', parseFolderDir, async (payload) => {
    const folder = parseComponentFolder(payload.dir);
    const dest = path.join(requireRoot(), 'src', 'components', ...folder.split('/').filter(Boolean));
    mkdirRecorded(dest);
    noteOwnWrite();
    return { ok: true };
  });

  handle('component:move', parseComponentMove, async (payload) => {
    return moveComponentFile({
      projectPath: requireRoot(),
      fromPath: payload.fromPath,
      folder: payload.folder,
    });
  });

  handle('componentfolder:delete', parseFolderDir, async (payload) => {
    const folder = parseComponentFolder(payload.dir);
    if (!folder) throw new Error('Invalid folder.');
    const componentsDir = path.resolve(requireRoot(), 'src', 'components');
    const full = path.resolve(componentsDir, ...folder.split('/'));
    if (full === componentsDir || !full.startsWith(componentsDir + path.sep)) {
      throw new Error('Invalid folder.');
    }
    removeProjectTree(requireRoot(), full);
    return { ok: true };
  });

  // Which files hold instances of a component — the list behind the palette's
  // "23 instances".
  ipcMain.handle('component:usage', async (_e, payload: unknown) => {
    const record = isRecord(payload) ? payload : {};
    const name = record['name'];
    const exclude = record['exclude'];
    if (typeof name !== 'string') throw new Error('Missing component name.');
    return componentUsage({
      projectPath: requireRoot(),
      name,
      ...(typeof exclude === 'string' || exclude === null ? { exclude } : {}),
    });
  });

  ipcMain.handle('src:readSymbol', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const record = isRecord(payload) ? payload : {};
    const fromFile = record['fromFile'];
    const spec = record['spec'];
    const name = record['name'];
    if (!fromFile || typeof fromFile !== 'string') return { ok: false as const };
    const abs = resolveImportPath(projectPath, path.resolve(fromFile), spec);
    if (!abs) return { ok: false as const, reason: 'not-found' as const };
    assertInProject(abs, projectPath);
    const stat = fs.statSync(abs);
    if (stat.size > MAX_EDITABLE_BYTES) return { ok: false as const, reason: 'too-large' as const };
    const text = fs.readFileSync(abs, 'utf8');
    return {
      ok: true as const,
      rel: path.relative(projectPath, abs),
      text,
      line: declarationLine(text, name),
    };
  });

  // Where an import points, as a project-relative path. Same resolution as
  // src:readSymbol, but it never reads the file — the callers here are asking
  // about images, and their bytes are none of this channel's business.
  ipcMain.handle('src:resolvePath', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const record = isRecord(payload) ? payload : {};
    const fromFile = record['fromFile'];
    const spec = record['spec'];
    if (!fromFile || typeof fromFile !== 'string') return { ok: false as const };
    const abs = resolveImportPath(projectPath, path.resolve(fromFile), spec);
    if (!abs) return { ok: false as const };
    assertInProject(abs, projectPath);
    return { ok: true as const, rel: toPosix(path.relative(projectPath, abs)) };
  });

  ipcMain.handle('src:readText', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const rel = isRecord(payload) ? payload['rel'] : undefined;
    if (typeof rel !== 'string') throw new Error('Missing path.');
    const abs = assertInProject(path.resolve(projectPath, rel), projectPath);
    return { text: fs.readFileSync(abs, 'utf8') };
  });

  ipcMain.handle('src:writeText', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const record = isRecord(payload) ? payload : {};
    const rel = record['rel'];
    const text = record['text'];
    if (typeof rel !== 'string' || typeof text !== 'string') throw new Error('Invalid write.');
    const abs = pathInside(projectPath, rel);
    mkdirRecorded(path.dirname(abs));
    replaceProjectText(projectPath, abs, text);
    return { ok: true };
  });

  // IDE File tree CRUD (#594) — mkdir / rename / remove inside the open project.
  ipcMain.handle('src:mkdir', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const rel = isRecord(payload) ? payload['rel'] : undefined;
    if (typeof rel !== 'string' || !rel.trim()) throw new Error('Missing path.');
    const abs = pathInside(projectPath, rel);
    if (fs.existsSync(abs)) throw new Error('Something with that name already exists.');
    mkdirRecorded(abs);
    noteOwnWrite();
    return { ok: true };
  });

  ipcMain.handle('src:rename', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const record = isRecord(payload) ? payload : {};
    const fromRel = record['fromRel'];
    const toRel = record['toRel'];
    if (typeof fromRel !== 'string' || typeof toRel !== 'string') {
      throw new Error('Invalid rename.');
    }
    const from = pathInside(projectPath, fromRel);
    const to = pathInside(projectPath, toRel);
    if (from === to) return { ok: true };
    if (!fs.existsSync(from)) throw new Error('That path no longer exists.');
    if (fs.existsSync(to)) throw new Error('Something with that name already exists.');
    mkdirRecorded(path.dirname(to));
    moveProjectFile(projectPath, from, to);
    return { ok: true };
  });

  ipcMain.handle('src:remove', async (_e, payload: unknown) => {
    const projectPath = requireRoot();
    const rel = isRecord(payload) ? payload['rel'] : undefined;
    if (typeof rel !== 'string' || !rel.trim()) throw new Error('Missing path.');
    const abs = assertInProject(path.resolve(projectPath, rel), projectPath);
    if (!fs.existsSync(abs)) return { ok: true };
    const gone = recordTreeGone(abs);
    try {
      await shell.trashItem(abs);
    } catch (error) {
      for (const target of gone) forgetOwnWrite(target);
      throw error;
    }
    noteOwnWrite();
    return { ok: true };
  });
}

/**
 * Host calls as part of cleanupAll(). Kills whatever create or install child
 * is in flight without consulting `projectRoot()` — a child for a project
 * already closed still has to die. Does not unbind IPC. Idempotent.
 */
export function cleanupProject(): void {
  killChild(createChild);
  createChild = null;
  creating = false;
  killChild(installInFlight?.proc ?? null);
  installInFlight = null;
}
