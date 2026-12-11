// Dev server — the canvas Astro and the history-preview Astro.
//
// Preview checkouts stay on Git: ensurePreviewWorktree / removePreviewWorktree.
// Canvas start lazy-requires Project on disk's install() when the astro bin
// is missing, so the two don't cycle at require time. Injected routes live
// here — Pages does not call this sibling, only this module's own
// project:injectedRoutes adapter does. Cleanup kills the preview process and
// the canvas, and leaves leftover worktree checkouts to Git, in any order.

import {
  ATTR,
  CACHE_DIR,
  CSS,
  DOM_ID,
  EVENT,
  HASH,
  RAW_QUERY,
  ROUTE,
  TEMPLATE_MARKERS_SELECTOR,
  VIRTUAL,
} from '../../shared/canvasProtocol.ts';
import path from 'node:path';
import fs from 'node:fs';
import { removeProjectFile, replaceProjectText } from '../documents/projectText.ts';
import {
  spawn,
  execFile,
  spawnSync,
  execFileSync,
  type ChildProcess,
  type ChildProcessByStdio,
} from 'node:child_process';
import type { Readable } from 'node:stream';

import { morphClientPath, MODULE_EXT } from '../app/appPaths.ts';
import { resolveNodeBin, nodeCliCommand } from '../project/nodeBin.ts';
import { findFreePort, portAnswers, serverAlive } from './netProbe.ts';
import { probeUrl } from './devProbe.ts';
import { readInjectedRoutes } from '../project/injectedRoutes.ts';
import { ensurePreviewWorktree, removePreviewWorktree } from '../git/git.ts';
import { handle } from '../ipcHandle.ts';
import { parseOptionalProjectPath } from '../ipcParse.ts';
import { parseDevProbe, parseDevProjectPath, parseNoPayload, parsePreviewAtCommit } from './devRequests.ts';
import type { DevDiagnoseKind, DevStartResult, TrailingSlashMode } from '../../shared/ipcContracts.ts';

/** Spawned with stdio `['ignore', 'pipe', 'pipe']` — stdin ignored, out/err piped. */
type PipedProc = ChildProcessByStdio<null, Readable, Readable>;

const isWin = process.platform === 'win32';

export interface RegisterDevBag {
  send: (channel: string, payload?: unknown) => void;
  projectRoot: () => string | null;
  getWindow: () => unknown;
}

type DevSend = RegisterDevBag['send'];
type ProjectRoot = RegisterDevBag['projectRoot'];

let send: DevSend = () => {};
let projectRoot: ProjectRoot = () => null;

function errMessage(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const msg = Reflect.get(err, 'message');
    if (typeof msg === 'string') return msg;
  }
  return String(err);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isProjectInstallModule(
  value: unknown
): value is { install: () => Promise<void> } {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof Reflect.get(value, 'install') === 'function'
  );
}

function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------

/** {proc, url, projectPath, bin, daemon, external, bare} | null. At most one. */
interface DevServerState {
  proc: ChildProcess | null;
  url: string;
  projectPath: string;
  bin?: string;
  daemon?: boolean;
  external?: boolean;
  bare?: boolean;
}

interface PreviewProcState {
  proc: PipedProc;
  url: string;
  ref: string;
  port: number;
}

let devServer: DevServerState | null = null;
let devLogBuffer: string[] = [];
let devStartInFlight: Promise<DevStartResult> | null = null;

function pushDevLog(chunk: string): void {
  devLogBuffer.push(chunk);
  // Keep roughly the last 200 chunks.
  if (devLogBuffer.length > 200) devLogBuffer = devLogBuffer.slice(-200);
  send('dev:log', chunk);
}

function recentDevLog(maxChars = 1200): string {
  const text = devLogBuffer.join('').replace(/\x1b\[[0-9;]*m/g, '');
  return text.slice(-maxChars).trim();
}

// Astro >= 5 keeps a per-project single-instance lock and reports the
// already-running server's URL when it refuses to start. The message format
// varies: "already running.\n  URL: http://..." on a TTY, or a JSON log line
// "Dev server already running at http://localhost:4322 (pid 69052)" otherwise —
// so grab the first URL that follows "already running".
function parseExistingServer(log: string): string | null {
  const m = log.match(/already running[\s\S]*?(https?:\/\/[^\s"\\)]+)/i);
  const url = m?.[1];
  return url ? url.replace(/\/+$/, '') : null;
}

function stopDevServer(): void {
  if (!devServer) return;
  const { proc, daemon, bin, projectPath } = devServer;
  devServer = null;
  // Daemonized servers (Astro >= 7 forks a background process) stop via the CLI.
  if (daemon && bin) {
    try {
      const [cmd, argv] = nodeCliCommand(bin, ['dev', 'stop']);
      execFile(cmd, argv, { cwd: projectPath, timeout: 10000 }, () => {});
    } catch {
      /* best effort */
    }
    return;
  }
  // External servers (started by the user, e.g. in a terminal) are never killed.
  if (!proc) return;
  try {
    const pid = proc.pid;
    if (isWin) {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { shell: true });
    } else if (pid != null) {
      process.kill(-pid, 'SIGTERM');
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    try {
      proc.kill('SIGTERM');
    } catch {
      /* already gone */
    }
  }
}

// Astro's dev server enforces the project's `trailingSlash`. Under 'always' a
// slashless URL is answered with a 404 and Astro's own "Do you want to go to
// /de/hotel/ instead?" page; under 'never' the slash is the 404. The canvas
// points at real URLs, so it has to know which spelling this project serves.
const TRAILING_SLASH_MODES: readonly TrailingSlashMode[] = ['always', 'never', 'ignore'];
const ASTRO_CONFIG_FILES = [
  'astro.config.mjs',
  'astro.config.js',
  'astro.config.mts',
  'astro.config.ts',
  'astro.config.cjs',
] as const;

function isTrailingSlashMode(value: unknown): value is TrailingSlashMode {
  return value === 'always' || value === 'never' || value === 'ignore';
}

// Read from the config's text, not by importing it: the file is ESM, is often
// TypeScript, and is written to be loaded by Astro rather than by this
// process. Whole-line comments go first so a commented-out setting doesn't
// count; a trailing `//` is left alone because it can't be told from the one
// in a URL without really parsing.
function trailingSlashFromSource(text: string): TrailingSlashMode | null {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
  const m = code.match(/(^|[\s,{])trailingSlash\s*:\s*['"`](always|never|ignore)['"`]/);
  const mode = m?.[2];
  return isTrailingSlashMode(mode) ? mode : null;
}

/**
 * What the dev server resolved beats what the config says: it has been
 * through Astro's own defaults, and it accounts for a value that arrives by
 * variable, spread or integration rather than as a literal. Only this app's
 * own server writes it, so it is only trustworthy while that server is the
 * one running for the open project — an adopted external server never loads
 * the marker config, and a file left behind by an earlier run would answer
 * for a config that has since changed. Throws without identity.
 */
export function trailingSlash(): TrailingSlashMode {
  const root = requireRoot();
  const ours = devServer && devServer.projectPath === root && !devServer.external;
  try {
    if (!ours) throw new Error('no server of ours');
    const resolved: unknown = JSON.parse(
      fs.readFileSync(path.join(root, 'node_modules', CACHE_DIR, 'resolved.json'), 'utf8')
    );
    if (isRecord(resolved) && isTrailingSlashMode(resolved['trailingSlash'])) {
      return resolved['trailingSlash'];
    }
  } catch {
    /* no server has run yet — read the config instead */
  }
  for (const file of ASTRO_CONFIG_FILES) {
    let text: string;
    try {
      text = fs.readFileSync(path.join(root, file), 'utf8');
    } catch {
      continue;
    }
    const mode = trailingSlashFromSource(text);
    if (mode) return mode;
    break; // the first config that exists is the one Astro loads
  }
  return 'ignore'; // Astro's default, and the one that serves either spelling
}

/**
 * Routes this project serves that it has no file for. Preview only — these
 * live inside a dependency, so nothing here is editable. Throws without
 * identity. Only this module's project:injectedRoutes adapter calls it.
 */
export function injectedRoutes() {
  return readInjectedRoutes(requireRoot());
}

// Wraps the project's Astro config (dev preview only) with a Vite plugin
// that swaps each page's source for a marker-annotated equivalent — every
// model node is wrapped in <template data-atom-s/e="path"> pairs so the
// preview can outline the node selected/hovered in the app. Written into
// node_modules/.atom so it never shows up in the user's git status; the file
// on disk is untouched.
// Renders one component in isolation for the palette hover preview (served
// at /__atom/preview?c=Name by the injected route below). Project styles are
// eagerly imported so components look like they do on the site, and
// placeholder slot content is passed so slot-driven components (buttons,
// headings, wrappers) render something visible instead of an empty shell.
// The iframe hosting this is a real 1440x810 viewport that the app scales
// down as a whole (see .comp-preview), so the component lays out — media
// queries, vw/vh and all — the way it does on a desktop screen. Nothing here
// scales; the page only reports whether there was anything to draw.
// Which concrete URLs a dynamic route ([slug].astro) actually stands for.
//
// getStaticPaths is ordinary JS — it can read a content collection, hit an API,
// map over anything — so the only reliable way to know its paths is to run it,
// and the only thing that can run it is the dev server itself. Hence an
// injected endpoint rather than parsing the frontmatter.
//
// The page module is imported lazily through a glob: importing it evaluates
// module scope (where getStaticPaths lives) but not the component body, so
// nothing that needs Astro.params runs here.
const PATHS_ENDPOINT = `// Generated by AtomCrafter (dev preview only) — do not edit.
export const prerender = false;

const pages = import.meta.glob('/src/pages/**/*.{astro,md,mdx}');

// getStaticPaths' props ARE the page's Astro.props — the only place the editor
// can see REAL data for a dynamic route, the entry behind the canvas with its
// values in it. What crosses the wire is a SAMPLE, not the data: long strings
// are clipped, long lists cut short, deep nesting stopped, and anything JSON
// can't hold (a function, a symbol) dropped. Enough to show a designer what a
// field holds and what it is called; never enough to be worth its weight.
const MAX_STRING = 160;
const MAX_ITEMS = 8;
const MAX_DEPTH = 6;
export function sample(value, depth) {
  const d = depth || 0;
  if (value === null || value === undefined) return null;
  const t = typeof value;
  if (t === 'string') return value.length > MAX_STRING ? value.slice(0, MAX_STRING) + '…' : value;
  if (t === 'number' || t === 'boolean') return value;
  if (t !== 'object') return undefined; // functions, symbols, bigints
  // A date is a value, not a shape: kept as one, tagged so the editor can say
  // "date" rather than showing an object with no keys.
  if (value instanceof Date)
    return { __atomcrafter: 'date', value: isNaN(value.getTime()) ? null : value.toISOString() };
  if (d >= MAX_DEPTH) return { __atomcrafter: 'deep' };
  if (Array.isArray(value)) {
    const out = value.slice(0, MAX_ITEMS).map((v) => {
      const s = sample(v, d + 1);
      return s === undefined ? null : s;
    });
    if (value.length > MAX_ITEMS) out.push({ __atomcrafter: 'more', count: value.length - MAX_ITEMS });
    return out;
  }
  const out = {};
  for (const key of Object.keys(value)) {
    let s;
    try {
      s = sample(value[key], d + 1);
    } catch {
      continue; // a getter that throws is not worth the whole entry
    }
    if (s !== undefined) out[key] = s;
  }
  return out;
}

// Named for the importer's sake: /__atom/data samples entries the same way.
export const SAMPLE = sample;

export async function GET({ url }) {
  const rel = url.searchParams.get('p') || '';
  const body = { entries: [], error: null };
  try {
    // The glob keys are project-root-absolute, matching what the app sends.
    const load = pages['/' + rel.replace(/^\\/+/, '')];
    if (!load) {
      body.error = 'Page not found: ' + rel;
    } else {
      const mod = await load();
      if (typeof mod.getStaticPaths === 'function') {
        const result = await mod.getStaticPaths();
        body.entries = (Array.isArray(result) ? result : [])
          .filter((e) => e && typeof e === 'object' && e.params && typeof e.params === 'object')
          .map((e, i) => ({
            params: e.params,
            // Only the first few: the editor shows ONE entry's data at a time,
            // and a collection of 400 posts would otherwise cross the wire in
            // full every time the frontmatter changes.
            props: i < 30 ? sample(e.props) : null,
          }));
      }
    }
  } catch (err) {
    body.error = String((err && err.message) || err);
  }
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
  });
}
`;

// The other half of the picker's data: a page that never declares
// getStaticPaths still reads collections in its frontmatter
// (`const posts = await getCollection("blog")`), and that is the common list
// page. One entry is all a picker needs to show what a post HAS.
const DATA_ENDPOINT = `// Generated by AtomCrafter (dev preview only) — do not edit.
export const prerender = false;

import { SAMPLE } from './paths.js';

export async function GET({ url }) {
  const name = url.searchParams.get('c') || '';
  // A particular entry when the editor knows which one — a reference names it
  // — and otherwise the first, which is enough to show what a collection has.
  const id = url.searchParams.get('id') || '';
  const body = { entry: null, error: null };
  if (!/^[\\w-]+$/.test(name) || (id && (!/^[\\w\\-./]+$/.test(id) || id.includes('..')))) {
    body.error = 'Bad collection or entry name';
    return json(body);
  }
  try {
    // Imported here rather than at the top: a project with no content config
    // has no astro:content to import, and this route must not take the dev
    // server down with it.
    const { getCollection, getEntry } = await import('astro:content');
    if (id) {
      const entry = await getEntry(name, id);
      body.entry = entry ? SAMPLE(entry) : null;
    } else {
      const entries = await getCollection(name);
      body.entry = entries && entries.length ? SAMPLE(entries[0]) : null;
    }
  } catch (err) {
    body.error = String((err && err.message) || err);
  }
  return json(body);
}

const json = (body) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
`;

const PREVIEW_PAGE = `---
// Generated by AtomCrafter (dev preview only) — do not edit.
// On-demand so Astro.url keeps its query string (prerendered pages get
// their searchParams stripped, even in dev).
export const prerender = false;
const styles = import.meta.glob('/src/styles/**/*.{css,scss}', { eager: true });
const mods = import.meta.glob('/src/components/**/*.astro');
const name = Astro.url.searchParams.get('c') || '';
let C = null;
if (/^[A-Za-z][\\w-]*$/.test(name)) {
  for (const [p, load] of Object.entries(mods)) {
    if (p.endsWith('/' + name + '.astro')) {
      C = (await load()).default;
      break;
    }
  }
}
---
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; height: 100%; overflow: hidden; background: #f2f2f2; }
      #${DOM_ID.stage} {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        visibility: hidden;
      }
      #${DOM_ID.empty} {
        position: absolute;
        inset: 0;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        text-align: center;
        font: 12px/1.5 -apple-system, system-ui, sans-serif;
        color: #8a8a8a;
      }
      body.${CSS.isEmpty} #${DOM_ID.empty} { display: flex; }
    </style>
  </head>
  <body>
    <div id="${DOM_ID.stage}">{C ? <C>{name}</C> : null}</div>
    <div id="${DOM_ID.empty}">Nothing to preview — this component needs props or slot content.</div>
    <script is:inline>
      (function () {
        var stage = document.getElementById(${JSON.stringify(DOM_ID.stage)});
        function hasBox(el) {
          for (var i = 0; i < el.children.length; i++) {
            var q = el.children[i].getBoundingClientRect();
            if (q.width || q.height) return true;
          }
          return false;
        }
        var scheduled = false;
        function fit() {
          scheduled = false;
          if (!hasBox(stage)) {
            document.body.classList.add(${JSON.stringify(CSS.isEmpty)});
            return;
          }
          document.body.classList.remove(${JSON.stringify(CSS.isEmpty)});
          stage.style.visibility = 'visible';
        }
        function refit() {
          if (scheduled) return;
          scheduled = true;
          requestAnimationFrame(fit);
        }
        fit();
        // In dev, Vite injects component CSS asynchronously and images decode
        // later, so what is drawn changes after the first check. Re-check on
        // any size change, on late <style>/<link> injection, and on media load.
        window.addEventListener('load', refit);
        window.addEventListener('resize', refit);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
        if (window.ResizeObserver) {
          var ro = new ResizeObserver(refit);
          ro.observe(stage);
          for (var i = 0; i < stage.children.length; i++) ro.observe(stage.children[i]);
        }
        new MutationObserver(refit).observe(document.head, { childList: true, subtree: true });
        new MutationObserver(refit).observe(stage, { childList: true, subtree: true });
        document.addEventListener('load', refit, true); // images/iframes
        [60, 200, 600, 1200].forEach(function (ms) { setTimeout(refit, ms); });
      })();
    </script>
  </body>
</html>
`;

// The page patcher, handed to every page as a module. It lives in its own
// file rather than as a string in here because it is real code that has to
// stay readable — and it runs in the browser, not in this process.
// vite.morph.config.mjs bundles it (with shared/canvasProtocol inlined) into
// dist/electron/morphClient.js so the project's Vite can serve it as a
// virtual module without resolving relative imports into AtomCrafter (#767).
// The virtual module's `load` reads that file from disk on each request so a
// morph rebuild is picked up without rewriting this generated config.
const MORPH_CLIENT_PATH = morphClientPath();
const MORPH_CLIENT_READY = fs.existsSync(MORPH_CLIENT_PATH);

// `is:inline` so Astro leaves it exactly as written and the browser asks the
// dev server for it — which is what puts it in the module graph, and what
// gives it an import.meta.hot to listen on.
const MORPH_TAG_HTML = MORPH_CLIENT_READY
  ? `<script type="module" src="/@id/__x00__${VIRTUAL.morphId}" is:inline></script>`
  : '';

// Node's own parser, asked the same question it will be asked at startup.
// Cheap next to spawning a dev server, and it turns a whole class of mistake
// in the generated config from "no preview" into "preview without extras".
function parsesAsModule(file: string): boolean {
  try {
    const bin = resolveNodeBin();
    if (!bin) return true; // nothing to check with — let Astro have its say
    const out = spawnSync(bin, ['--check', file], { encoding: 'utf8', timeout: 10000 });
    if (out.error || out.status === null) return true; // check could not run
    return out.status === 0;
  } catch {
    return true;
  }
}

function writeMarkerConfig(projectPath: string): string | null {
  try {
    const dir = path.join(projectPath, 'node_modules', CACHE_DIR);
    fs.mkdirSync(dir, { recursive: true });
    // Stale until this run's astro:config:done writes it again; until then the
    // config's own text is the better answer.
    removeProjectFile(projectPath, path.join(dir, 'resolved.json'));
    removeProjectFile(projectPath, path.join(dir, 'routes.json'));
    const userCfg = ['astro.config.mjs', 'astro.config.js', 'astro.config.ts'].find((f) =>
      fs.existsSync(path.join(projectPath, f))
    );
    // The dev server is a plain Node process, and plain Node can't read
    // inside app.asar — it would fail the config import and take the whole
    // preview down. build.asarUnpack keeps a real copy on disk beside the
    // archive; this points at that copy. Unpacked in dev too (no asar in the
    // path), so the replace is a no-op there. The compiled parser under dist/
    // when the app runs, its source when a test does.
    const parserPath = path
      .join(__dirname, `../parse/astroParser${MODULE_EXT}`)
      .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    const parsePagePath = path
      .join(__dirname, `../../engine/astro/parsePage${MODULE_EXT}`)
      .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    const printPath = path
      .join(__dirname, `../../engine/astro/print${MODULE_EXT}`)
      .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    const pagesDir = toPosix(path.join(projectPath, 'src', 'pages'));
    const srcDir = toPosix(path.join(projectPath, 'src'));
    const projectDirPosix = toPosix(projectPath);
    const cfg = `// Generated by AtomCrafter (dev preview only) — do not edit.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
${userCfg ? `import userConfig from '../../${userCfg}';` : 'const userConfig = {};'}

const require = createRequire(import.meta.url);
const { resolveChunks } = require(${JSON.stringify(
      parserPath
    )});
const { parsePage } = require(${JSON.stringify(
      parsePagePath
    )});
const { serializePageMarked, markChunkHtml } = require(${JSON.stringify(
      printPath
    )});
const PAGES_DIR = ${JSON.stringify(pagesDir)};
const SRC_DIR = ${JSON.stringify(srcDir)};
const PROJECT_DIR = ${JSON.stringify(projectDirPosix)};

// A <template> marker is an element like any other: it sits between two
// siblings and :nth-child counts it. Outside the canvas nothing needs it, so
// the page takes those out itself.
//
// The comment markers stay. They are invisible to selectors, to layout and to
// the box model, and they are the one thing on the page that says which node
// is which — the patcher that replaces a full reload matches the server's new
// rendering against the live document through them, and without them it would
// be guessing from tag names. A comment in devtools is a small price for not
// rebuilding an element that was only meant to change its text.
const ATOM_CLEANUP = [
  '<script is:inline>',
  ${JSON.stringify(`if (!location.hash.includes(${JSON.stringify(HASH.design)})) {`)},
  ${JSON.stringify(`  for (const t of document.querySelectorAll(${JSON.stringify(TEMPLATE_MARKERS_SELECTOR)})) t.remove();`)},
  '}',
  '</script>',
].join('\\n');

// Must hook \`load\` (not \`transform\`): Astro's own compiler plugin is also
// enforce:'pre' and runs first, so a transform would receive compiled JS —
// and returning Astro source at that point breaks the module graph.
// Astro renders components on the server, so Vite cannot hot-swap one: any
// edit to a page or a component it uses ends in "reload the document". A
// reload restarts every CSS animation, rewinds every <video>, drops scroll
// position and closes whatever the user had open — which in an editor is the
// state you were looking at when you made the change.
//
// Everything else the dev server does is wanted, including stylesheet updates
// and invalidation, so none of it is touched here. Only the one message that
// throws the page away is caught, and turned into a request to patch the page
// instead. Vite reaches the browser through more than one object and which
// one Astro picks depends on its version, so every distinct channel is
// wrapped; identity dedupes the ones that are really the same object.
// What the <style> blocks of a file said the last time it was looked at.
// Comparing the source rather than the compiled output is deliberate: Astro's
// scope hash comes from the file's path, so identical style blocks compile to
// identical CSS, and reading the file cannot disturb the module graph.
const atomStyleText = new Map();
const atomReadFile = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
const atomStyleTextOf = (src) => (src.match(/<style[^>]*>[\\s\\S]*?<\\/style>/gi) || []).join('\\n');
const atomIsStyleModule = (m) => {
  const u = m.url || m.id || '';
  return u.indexOf('type=style') !== -1 || u.indexOf('lang.css') !== -1 || /\\.css($|\\?)/.test(u);
};

const atomMorph = {
  name: ${JSON.stringify(VIRTUAL.morphPlugin)},
  resolveId(id) {
    if (id === ${JSON.stringify(VIRTUAL.morphId)}) return ${JSON.stringify(VIRTUAL.morphResolved)};
    return null;
  },
  load(id) {
    if (id !== ${JSON.stringify(VIRTUAL.morphResolved)}) return null;
    try {
      return readFileSync(${JSON.stringify(MORPH_CLIENT_PATH)}, 'utf8');
    } catch {
      return null;
    }
  },
  // Vite reapplies a page's extracted stylesheet whenever its .astro file
  // changes, whether or not a single character of that CSS is different. The
  // browser treats the rewritten <style> as a new stylesheet, so every
  // animation it defines starts over — once per keystroke while typing into a
  // text field, which is exactly the thing this feature exists to stop. When
  // the style blocks in the file are byte for byte what they were, the
  // stylesheet updates are dropped and only the page patch goes out.
  //
  // When the CSS *did* change, we must not fall through to Astro's full-reload:
  // configureServer rewrites full-reload → atom:page-changed, and that morph
  // path never re-fetches already-loaded ?astro&type=style modules (canvas
  // stays on the previous background while the styles panel shows the new one).
  // Return the modules for HMR and ping the canvas to reload style modules.
  handleHotUpdate(ctx) {
    if (!/\\.(astro|md|mdx)$/i.test(ctx.file)) return;
    const before = atomStyleText.get(ctx.file);
    const now = atomStyleTextOf(atomReadFile(ctx.file));
    atomStyleText.set(ctx.file, now);
    if (before === undefined) return;
    if (before !== now) {
      try { ctx.server.hot.send({ type: 'custom', event: ${JSON.stringify(EVENT.stylesChanged)} }); } catch (_) {}
      try { ctx.server.ws.send({ type: 'custom', event: ${JSON.stringify(EVENT.stylesChanged)} }); } catch (_) {}
      return ctx.modules;
    }
    const rest = ctx.modules.filter((m) => !atomIsStyleModule(m));
    return rest.length === ctx.modules.length ? undefined : rest;
  },
  configureServer(server) {
    const seen = new Set();
    const channels = [server.hot, server.ws];
    for (const env of Object.values(server.environments || {})) channels.push(env && env.hot);
    for (const ch of channels) {
      if (!ch || typeof ch.send !== 'function' || seen.has(ch)) continue;
      seen.add(ch);
      const send = ch.send.bind(ch);
      ch.send = (...args) => {
        const payload = args[0];
        if (payload && payload.type === 'full-reload') {
          return send({ type: 'custom', event: ${JSON.stringify(EVENT.pageChanged)} });
        }
        return send(...args);
      };
    }
  },
};

const ATOM_MORPH_TAG = ${JSON.stringify(MORPH_TAG_HTML)};

const atomMarkers = {
  name: ${JSON.stringify(VIRTUAL.markersPlugin)},
  enforce: 'pre',
  load(id) {
    const qi = id.indexOf('?');
    const file = qi === -1 ? id : id.slice(0, qi);
    const query = qi === -1 ? '' : id.slice(qi + 1);
    // A <Fragment set:html={x} /> renders from an imported HTML string, so
    // the page's own markers can't reach inside it. serializePageMarked tags
    // the ?raw import with the Fragment's key; mark the chunk here so its
    // nodes outline like any other. Runs before vite:asset's own ?raw load.
    if (query) {
      const m = new RegExp(${JSON.stringify(`(?:^|&)${RAW_QUERY.mark}=([^&]+)`)}).exec(query);
      if (!m) return null;
      try {
        const marked = markChunkHtml(
          readFileSync(file, 'utf8'),
          decodeURIComponent(m[1]),
          new RegExp(${JSON.stringify(`(?:^|&)${RAW_QUERY.group}=1(?:&|$)`)}).test(query)
        );
        return marked == null ? null : 'export default ' + JSON.stringify(marked) + ';';
      } catch {
        return null;
      }
    }
    if (!file.endsWith('.astro')) return null;
    // Pages mark with bare paths. Every other .astro under src — components
    // and layouts — marks with its own namespace, so opening one and
    // selecting inside it outlines on the canvas like a page does. Without
    // this a component's internals have no markers at all.
    const isPage = file.startsWith(PAGES_DIR + '/');
    if (!isPage && !file.startsWith(SRC_DIR + '/')) return null;
    try {
      const source = readFileSync(file, 'utf8');
      // Seeded here so the very first edit already has something to compare
      // against, rather than spending one stylesheet rewrite learning it.
      if (!atomStyleText.has(file)) atomStyleText.set(file, atomStyleTextOf(source));
      const parsed = parsePage(source);
      if (!parsed.editable) return null;
      resolveChunks(parsed.model, file);
      // Project-relative, matching what the app derives from the open file.
      const rel = file.slice(PROJECT_DIR.length + 1);
      const marked = isPage
        ? serializePageMarked(parsed.model)
        : serializePageMarked(parsed.model, rel + '|');
      return isPage ? marked + ATOM_CLEANUP + ATOM_MORPH_TAG : marked;
    } catch {
      return null;
    }
  },
};

// Markdown can't use the load hook above: Astro's own \`astro:markdown\` plugin
// is enforce:'pre', owns load for .md, and reads the file off disk itself — so
// there is nothing to intercept. The document AST is the hook it does hand out,
// and it's the right place anyway.
//
// One marker pair per ROOT node, numbered to match that block's index in the
// app's tree. Frontmatter isn't in the tree so it isn't counted; an MDX import
// is (the app keeps it as a node) but isn't wrapped, because a template in the
// middle of the import block would be rendered content.
const ATOM_BLOCK_TYPES = [
  'paragraph', 'heading', 'thematicBreak', 'blockquote', 'list', 'html', 'code',
  'definition', 'footnoteDefinition', 'table', 'math', 'containerDirective',
  'leafDirective', 'mdxJsxFlowElement', 'mdxFlowExpression',
];
const atomSatteriMarkers = () => {
  const plugin = { name: ${JSON.stringify(VIRTUAL.markersPlugin)} };
  const visit = (node, ctx) => {
    const parent = ctx.parent(node);
    if (!parent || parent.type !== 'root') return;
    const raw = ctx.indexOf(node);
    if (raw == null) return;
    // Frontmatter is a root child here but not a node in the app's tree, so
    // everything after it would be numbered one too high.
    const children = parent.children || [];
    let offset = 0;
    for (let i = 0; i < raw && i < children.length; i++) {
      if (children[i] && (children[i].type === 'yaml' || children[i].type === 'toml')) offset++;
    }
    const path = String(raw - offset);
    ctx.insertBefore(node, { type: 'html', value: '<template ' + ${JSON.stringify(ATTR.markerStart)} + '="' + path + '"></template>' });
    ctx.insertAfter(node, { type: 'html', value: '<template ' + ${JSON.stringify(ATTR.markerEnd)} + '="' + path + '"></template>' });
  };
  for (const type of ATOM_BLOCK_TYPES) plugin[type] = visit;
  return plugin;
};

// Only when the project is on the processor Astro ships by default, and only
// when it hasn't chosen its own. \`markdown.remarkPlugins\` is NOT a safe
// fallback: on Astro 7 it needs @astrojs/markdown-remark installed, and setting
// it without that fails config validation — the dev server wouldn't start at
// all. A project this can't reach simply gets no markdown outlines; editing
// through the structure is unaffected.
let atomMarkdownProcessor = null;
try {
  const { satteri } = await import('@astrojs/markdown-satteri');
  atomMarkdownProcessor = satteri({ mdastPlugins: [atomSatteriMarkers] });
} catch {
  /* different Astro, different processor — skip the markers */
}

// Isolated component previews for the palette hover cards.
const atomPreviewRoute = {
  name: ${JSON.stringify(VIRTUAL.previewRoute)},
  hooks: {
    // The app builds canvas URLs from page file paths, and \`trailingSlash\`
    // decides whether this server answers /de/hotel or /de/hotel/. Hand back
    // the resolved value — it has been through Astro's defaults, and it holds
    // however the project arrived at it, literal or not.
    'astro:config:done': ({ config }) => {
      try {
        writeFileSync(
          new URL('./resolved.json', import.meta.url),
          JSON.stringify({
            trailingSlash: config.trailingSlash,
            base: config.base,
          })
        );
      } catch {
        /* the app falls back to reading the config's text */
      }
    },
    // Every route this project will serve, as Astro resolved it — the files
    // under src/pages AND anything an integration injected. A site whose pages
    // come from a package has nothing on disk for the app to find (issue #7),
    // and this list is the only place they exist. Written beside resolved.json
    // rather than served: the app already reads that directory, and a file
    // needs no route of its own to fetch it through.
    'astro:routes:resolved': ({ routes }) => {
      try {
        writeFileSync(
          new URL('./routes.json', import.meta.url),
          JSON.stringify(
            (routes || [])
              .filter((r) => r && r.pattern && !String(r.pattern).startsWith(${JSON.stringify(ROUTE.prefix)}))
              .map((r) => ({
                pattern: r.pattern,
                // 'project' is a file under src/pages, 'external' came from an
                // integration, 'internal' is Astro's own (404, and friends).
                origin: r.origin || null,
                entrypoint: r.entrypoint || null,
                params: r.params || [],
              }))
          )
        );
      } catch {
        /* an Astro without this hook simply never calls it */
      }
    },
    'astro:config:setup': ({ injectRoute }) => {
      injectRoute({ pattern: ${JSON.stringify(ROUTE.preview)}, entrypoint: ${JSON.stringify(
        toPosix(path.join(dir, 'preview.astro'))
      )} });
      injectRoute({ pattern: ${JSON.stringify(ROUTE.paths)}, entrypoint: ${JSON.stringify(
        toPosix(path.join(dir, 'paths.js'))
      )} });
      injectRoute({ pattern: ${JSON.stringify(ROUTE.data)}, entrypoint: ${JSON.stringify(
        toPosix(path.join(dir, 'data.js'))
      )} });
    },
  },
};

const base = userConfig || {};
export default {
  ...base,
  // The floating dev toolbar is viewport-fixed clutter in an editor canvas,
  // and it would sit on top of component thumbnails. Only this app's dev
  // server is affected — the project's own \`astro dev\` is untouched.
  devToolbar: { enabled: false },
  // Astro compresses HTML by default, and the marker <template>s above turn a
  // text node's boundary whitespace into whitespace between elements — which
  // the compressor is free to drop. "Be <Rotator />" then renders as
  // "BeFOUND." on the canvas while the real build keeps the space. Off here
  // so the canvas shows the spacing the source actually has; the project's
  // own dev server and build keep whatever it configured.
  compressHTML: false,
  integrations: [...(base.integrations || []), atomPreviewRoute],
  markdown: {
    ...(base.markdown || {}),
    ...(atomMarkdownProcessor && !(base.markdown && base.markdown.processor)
      ? { processor: atomMarkdownProcessor }
      : {}),
  },
  vite: {
    ...(base.vite || {}),
    plugins: [atomMarkers, atomMorph, ...((base.vite && base.vite.plugins) || [])],
  },
};
`;
    const cfgPath = path.join(dir, 'astro.config.mjs');
    replaceProjectText(projectPath, cfgPath, cfg);
    replaceProjectText(projectPath, path.join(dir, 'preview.astro'), PREVIEW_PAGE);
    replaceProjectText(projectPath, path.join(dir, 'paths.js'), PATHS_ENDPOINT);
    replaceProjectText(projectPath, path.join(dir, 'data.js'), DATA_ENDPOINT);
    // This file is assembled here and handed to Astro as its config. If it
    // will not parse, Astro does not start, and the project gets no preview at
    // all — the editor's own canvas broken by the editor's own scaffolding,
    // over something the project never asked for. Read it back the way node
    // will and say no rather than hand over something that cannot load: the
    // caller falls back to a plain dev server, which costs the outlines and
    // the live patching and keeps everything else working.
    if (!parsesAsModule(cfgPath)) {
      pushDevLog(
        '\n[atomcrafter] the generated preview config did not parse; starting the dev ' +
          'server without it. Outlines and live updates are off for this session.\n'
      );
      return null;
    }
    return cfgPath;
  } catch {
    return null; // preview still works, just without outlines
  }
}

async function spawnDevServer(
  projectPath: string,
  localBin: string,
  force: boolean,
  bare?: boolean
): Promise<string> {
  const port = await findFreePort(4321);
  const args = ['dev', '--port', String(port), '--host', '127.0.0.1'];
  // Astro resolves --config against the project root and rejects absolute
  // paths ([ConfigNotFound]), so pass it relative to the spawn cwd.
  // `bare` is the last resort: the project's own config, none of this app's,
  // so a preview still comes up even if what this app generates cannot run.
  const markerCfg = bare ? null : writeMarkerConfig(projectPath);
  if (markerCfg) args.push('--config', toPosix(path.relative(projectPath, markerCfg)));
  if (force) args.push('--force');

  const [cmd, argv] = nodeCliCommand(localBin, args);
  const proc: PipedProc = spawn(cmd, argv, {
    cwd: projectPath,
    // Only the Windows .cmd shim needs a shell to run at all. Going through
    // one when we have a real node.exe path would re-split it on spaces —
    // "C:\Program Files\nodejs\node.exe" is the common case.
    shell: isWin && cmd === localBin,
    // No stdin pipe — the daemon child can inherit CLI stdio, and a pipe
    // that closes when the CLI exits has been observed to kill it.
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  });

  const url = `http://127.0.0.1:${port}`;
  devServer = { proc, url, projectPath, bin: localBin };

  proc.stdout.on('data', (d: Buffer | string) => pushDevLog(d.toString()));
  proc.stderr.on('data', (d: Buffer | string) => pushDevLog(d.toString()));
  proc.on('error', (err) => pushDevLog(`\n[spawn error] ${errMessage(err)}\n`));
  proc.on('exit', (code) => {
    if (devServer && devServer.proc === proc) {
      // Astro >= 7 daemonizes: the CLI exits 0 after forking the real server
      // into a background process. That's a success, not a failure.
      const running = recentDevLog().match(
        /Dev server running at (https?:\/\/[^\s"\\)]+)/i
      );
      if (code === 0 && running) {
        devServer = { proc: null, url, projectPath, daemon: true, bin: localBin };
      } else {
        devServer = null;
        send('dev:exit', { code, log: recentDevLog() });
      }
    }
  });

  // The daemon's own failure reasons only land in `astro dev logs`.
  const failureDetail = async (): Promise<string> => {
    let log = recentDevLog();
    try {
      const [logCmd, logArgs] = nodeCliCommand(localBin, ['dev', 'logs']);
      const { stdout } = await new Promise<{ stdout: string }>((resolve, reject) => {
        execFile(logCmd, logArgs, { cwd: projectPath, timeout: 10000 }, (err, so) => {
          if (err) reject(err);
          else resolve({ stdout: so.toString() });
        });
      });
      const tail = stdout.trim().split('\n').slice(-12).join('\n');
      if (tail) log += `\n\n— astro dev logs —\n${tail}`;
    } catch {
      /* no daemon logs available */
    }
    return log;
  };

  // Wait until the port answers so the iframe doesn't load into a dead server.
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (!devServer) {
      throw new Error('Dev server exited before it was ready.\n\n' + (await failureDetail()));
    }
    if (await portAnswers(port)) return url;
    await new Promise<void>((r) => setTimeout(r, 300));
  }
  throw new Error('Astro dev server did not start within 60 seconds.\n\n' + (await failureDetail()));
}

// Astro's daemon lock file (.astro/dev.json) — the source of truth for an
// already-running background server, regardless of who started it.
function readAstroLock(projectPath: string): { url: string } | null {
  try {
    const data: unknown = JSON.parse(
      fs.readFileSync(path.join(projectPath, '.astro', 'dev.json'), 'utf8')
    );
    if (isRecord(data) && typeof data['url'] === 'string') {
      return { url: data['url'] };
    }
  } catch {
    /* no lock */
  }
  return null;
}

async function doDevStart(projectPath: string): Promise<DevStartResult> {
  if (devServer && devServer.projectPath === projectPath) {
    // For adopted external servers, make sure it's still alive.
    if (devServer.external) {
      if (await serverAlive(devServer.url)) {
        return { url: devServer.url, external: true };
      }
      devServer = null;
    } else {
      return { url: devServer.url };
    }
  }
  stopDevServer();
  devLogBuffer = [];

  // Without this the failure is the shim's "env: node: No such file or
  // directory", which reads like a broken project rather than a missing tool.
  if (!resolveNodeBin() && !isWin) {
    throw new Error(
      'Node.js could not be found. AtomCrafter launched from the Dock only sees the system PATH, ' +
        'so a Node installed by Homebrew, nvm, fnm, or volta has to be on it. Install Node, ' +
        'or launch AtomCrafter from a terminal, and try again.'
    );
  }

  const binName = isWin ? 'astro.cmd' : 'astro';
  const localBin = path.join(projectPath, 'node_modules', '.bin', binName);
  if (!fs.existsSync(localBin)) {
    // Dependencies missing or incomplete — install with the right PM first.
    // Lazy-required: Project on disk calls this module's trailingSlash() the
    // same way, and a top-level require on both sides would cycle.
    const projectMod: unknown = require(`../project/project${MODULE_EXT}`);
    if (!isProjectInstallModule(projectMod)) {
      throw new Error('project.ts is missing install');
    }
    await projectMod.install();
    send('progress', { message: null });
    if (!fs.existsSync(localBin)) {
      throw new Error('astro is not installed in this project (no node_modules/.bin/astro after install). Is astro listed in package.json dependencies?');
    }
  }

  // A lock file means a daemon exists (possibly stale, possibly started
  // without the app's marker config) — pass --force so ours replaces it.
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const force = attempt > 0 || !!readAstroLock(projectPath);
    try {
      // Retry with --force: first-attempt daemon startup can flake (stale
      // daemon state, vite re-optimizing after a config change).
      return { url: await spawnDevServer(projectPath, localBin, force) };
    } catch (err) {
      lastErr = err;
      // Another dev server already running for this project?
      const existing = parseExistingServer(recentDevLog());
      if (existing) {
        const alive = await serverAlive(existing);
        if (alive) {
          // Adopt the user's own server instead of fighting it.
          devServer = { proc: null, url: existing, projectPath, external: true };
          return { url: existing, external: true };
        }
      }
      devLogBuffer = [];
      await new Promise<void>((r) => setTimeout(r, 800));
    }
  }
  // Everything above ran with this app's generated config. A project whose
  // preview will not come up is worse than one without outlines, so try once
  // more on the project's own config before giving up. What starts here has no
  // markers and no live patching — an edit reloads the page, the way it did
  // before any of this — but the canvas is a canvas again.
  try {
    const url = await spawnDevServer(projectPath, localBin, true, true);
    pushDevLog(
      '\n[atomcrafter] the preview would not start with this app\'s config, so it is ' +
        'running on the project\'s own. Outlines and live updates are off; the ' +
        'log above says why.\n'
    );
    if (devServer) devServer.bare = true;
    return { url, bare: true };
  } catch {
    throw lastErr; // report the first failure: it is the one that explains it
  }
}

// ---------------------------------------------------------------------------
// Why the dev server won't start
//
// A raw Astro log tells a user nothing actionable. Nearly every failure that
// isn't the project's own code is one of: no Node at all, a Node too old for
// the version of Astro the project pins, or dependencies never installed —
// so name which one it is and what the project actually needs.
// ---------------------------------------------------------------------------

// engines.node ranges as they're actually written ("18.20.8 || ^20.3.0 ||
// >=22.0.0", ">=22.12.0"). Anything this can't parse counts as satisfied:
// the point is to explain a failure that already happened, never to block a
// launch over a range we couldn't read.
type SemVer = [number, number, number];

function satisfiesRange(version: string | null, range: string | null): boolean {
  if (!version || !range) return true;
  const parse = (v: string): SemVer | null => {
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(v));
    if (!m?.[1] || !m[2] || !m[3]) return null;
    return [+m[1], +m[2], +m[3]];
  };
  const cur = parse(version);
  if (!cur) return true;
  const cmp = (a: SemVer, b: SemVer): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  return range.split('||').some((partRaw) => {
    const part = partRaw.trim();
    const target = parse(part);
    if (!target) return true; // "*", "latest", something exotic — don't judge
    if (part.startsWith('>=')) return cmp(cur, target) >= 0;
    if (part.startsWith('>')) return cmp(cur, target) > 0;
    if (part.startsWith('^')) return cur[0] === target[0] && cmp(cur, target) >= 0;
    if (part.startsWith('~')) return cur[0] === target[0] && cur[1] === target[1] && cmp(cur, target) >= 0;
    return cmp(cur, target) === 0;
  });
}

function nodeVersionOf(bin: string): string | null {
  try {
    return execFileSync(bin, ['--version'], {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Previewing an old version
//
// A second, deliberately dumb dev server pointed at a checkout of an old
// commit. Git owns the checkout; this owns the process. None of the primary
// server's machinery applies: a preview is read-only, so it needs no markers,
// no morph client and no click-to-select — it only has to render. That is
// `bare` on spawnDevServer, which already exists as the primary server's
// last-resort path.
//
// At most one, kept apart from the canvas devServer, whose daemon detection,
// external-server adoption and log plumbing are all keyed to there being
// exactly one of those.
// ---------------------------------------------------------------------------

let previewProc: PreviewProcState | null = null; // {proc, url, ref, port} | null

async function stopPreview(): Promise<void> {
  const cur = previewProc;
  if (!cur) return;
  previewProc = null;
  try {
    cur.proc.kill();
  } catch {
    /* already gone */
  }
}

/**
 * Called once at app ready. Binds every dev:* / preview:* / project:injectedRoutes
 * handle. The bag is always the full three fields; Dev ignores getWindow and
 * never writes identity.
 */
export function registerDev({ send: s, projectRoot: pr, getWindow: _getWindow }: RegisterDevBag): void {
  send = s;
  projectRoot = pr;

  // Serialize dev:start calls — concurrent spawns race Astro's daemon lock
  // and the loser dies with "exited before becoming ready".
  handle('dev:start', parseOptionalProjectPath, () => {
    if (devStartInFlight) return devStartInFlight;
    const root = requireRoot();
    devStartInFlight = doDevStart(root)
      // Now that a server has resolved the config, this is the authoritative
      // answer — the scan before it could only read the config's text.
      .then((r) => ({ ...r, trailingSlash: trailingSlash() }))
      .finally(() => {
        devStartInFlight = null;
      });
    return devStartInFlight;
  });

  handle('dev:stop', parseNoPayload, async () => {
    stopDevServer();
    return { ok: true };
  });

  handle('dev:probe', parseDevProbe, probeUrl);

  handle('dev:diagnose', parseOptionalProjectPath, async () => {
    const projectPath = requireRoot();
    const nodePath = resolveNodeBin();
    const nodeVersion = nodePath ? nodeVersionOf(nodePath) : null;

    let astroVersion: string | null = null;
    let requires: string | null = null;
    try {
      const pkg: unknown = JSON.parse(
        fs.readFileSync(path.join(projectPath, 'node_modules', 'astro', 'package.json'), 'utf8')
      );
      if (isRecord(pkg)) {
        astroVersion = typeof pkg['version'] === 'string' ? pkg['version'] : null;
        const engines = pkg['engines'];
        if (isRecord(engines) && typeof engines['node'] === 'string') {
          requires = engines['node'];
        }
      }
    } catch {
      /* astro not installed — reported as its own kind below */
    }

    const hasDeps = fs.existsSync(path.join(projectPath, 'node_modules'));
    const nodeOk = nodeVersion ? satisfiesRange(nodeVersion, requires) : false;

    let kind: DevDiagnoseKind = 'unknown';
    if (!nodePath) kind = 'no-node';
    else if (!hasDeps || !astroVersion) kind = 'no-deps';
    else if (!nodeOk) kind = 'node-too-old';

    return {
      kind,
      nodePath,
      nodeVersion,
      astroVersion,
      requires,
      launchedFromGui: !process.env['SHELL'],
    };
  });

  handle('preview:atCommit', parsePreviewAtCommit, async ({ ref }) => {
    const projectPath = requireRoot();
    const dir = await ensurePreviewWorktree(ref);

    // A server already up just needs the checkout moved under it — Vite
    // notices the files changed and reloads, which is far quicker than
    // starting Astro again for every commit somebody clicks.
    if (previewProc?.proc && !previewProc.proc.killed) {
      previewProc.ref = ref;
      return { url: previewProc.url, ref, reused: true };
    }

    const bin = isWin ? 'astro.cmd' : 'astro';
    const localBin = path.join(projectPath, 'node_modules', '.bin', bin);
    if (!fs.existsSync(localBin)) {
      throw new Error(
        'This project’s packages aren’t installed, so an older version can’t be shown. Install them and try again.'
      );
    }
    const port = await findFreePort(4500);
    const [cmd, argv] = nodeCliCommand(localBin, [
      'dev',
      '--port',
      String(port),
      '--host',
      '127.0.0.1',
    ]);
    const proc: PipedProc = spawn(cmd, argv, {
      cwd: dir,
      shell: isWin && cmd === localBin,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
    });
    const url = `http://127.0.0.1:${port}`;
    let log = '';
    proc.stdout.on('data', (d: Buffer | string) => {
      log += d.toString();
    });
    proc.stderr.on('data', (d: Buffer | string) => {
      log += d.toString();
    });
    previewProc = { proc, url, ref, port };
    proc.on('exit', () => {
      if (previewProc?.proc === proc) previewProc = null;
    });

    // Wait for it to answer rather than guessing at a delay. An old commit can
    // need packages that are not installed now, and that shows up as a server
    // that never comes up — so the failure has to be caught here and explained,
    // not left as a blank canvas.
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      if (proc.exitCode !== null || proc.killed) break;
      if (await serverAlive(url)) return { url, ref, reused: false };
      await new Promise<void>((r) => setTimeout(r, 400));
    }
    await stopPreview();
    try {
      await removePreviewWorktree();
    } catch {
      /* the checkout is disposable; nothing here is the user's work */
    }
    // The commonest real cause, said in those terms rather than as a stack trace.
    const missing = /Cannot find (?:module|package) ['"]?([^'"\s]+)/i.exec(log);
    const missingName = missing?.[1];
    throw new Error(
      missingName
        ? `That version needs ${missingName}, which isn’t installed here. It can’t be shown without it.`
        : 'That version wouldn’t start. It may need packages that aren’t installed any more.'
    );
  });

  handle('preview:stop', parseDevProjectPath, async () => {
    await stopPreview();
    await removePreviewWorktree();
    return { ok: true };
  });

  handle('project:injectedRoutes', parseDevProjectPath, async () => ({ routes: injectedRoutes() }));
}

/**
 * Host calls as part of cleanupAll(). Stops our canvas and kills preview, in
 * any order. Does not delete .atom (a canvas-start side-effect) and does not
 * remove the preview worktree — Git's own cleanup force-removes leftover
 * checkouts. Does not unbind IPC. Idempotent.
 */
export function cleanupDev(): void {
  stopDevServer();
  void stopPreview();
  devStartInFlight = null;
}
