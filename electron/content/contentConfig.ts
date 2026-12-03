import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { parseProjectRoot } from '../../shared/domain/paths.ts';
import { electronSourceDir } from '../appPaths.ts';
import { projectFs } from '../fs/projectFs.ts';

// Reads a project's Astro content config — src/content.config.ts — and reports
// what collections it declares.
//
// The config is TypeScript, it imports a virtual module Astro provides
// (`astro:content`), it may import the project's own loaders through its path
// aliases, and its schemas are real zod objects rather than anything
// declarative. Parsing that as text would be guesswork; the only way to know
// what a schema says is to let zod tell us. So the config is bundled with
// esbuild — the project's own copy, with `astro:content` and `astro/loaders`
// pointed at the stubs in ./content — and run once in a child process, which
// prints a manifest and exits.
//
// A child process because this executes project code: a config that throws, or
// a loader factory that hangs, must not take the app with it.

const SENTINEL = '<<<atomcrafter:content-config>>>';
const RUN_TIMEOUT = 20000;

const CONFIG_FILES = [
  'src/content.config.ts',
  'src/content.config.js',
  'src/content.config.mjs',
  'src/content.config.mts',
  // Where the config lived before Astro 5.
  'src/content/config.ts',
  'src/content/config.js',
  'src/content/config.mjs',
] as const;

export interface ContentConfigPath {
  abs: string;
  rel: string;
}

export interface ContentLoader {
  kind: string;
  name?: string | null;
  base?: string;
  pattern?: string | string[];
  file?: string;
  generateId?: boolean;
  parser?: boolean;
  [key: string]: unknown;
}

export interface ContentCollection {
  name: string;
  editable: boolean;
  loader?: ContentLoader;
  schema?: unknown;
  freeform?: boolean;
  error?: string;
  extensions?: string[];
  hasBody?: boolean;
  idFromFile?: boolean;
  crossFieldChecks?: boolean;
  [key: string]: unknown;
}

export interface ContentConfigManifest {
  collections: ContentCollection[];
  configPath?: string;
  missing?: boolean;
  error?: string;
  [key: string]: unknown;
}

export interface ValidateEntryResult {
  issues: unknown[];
  error?: string;
  unchecked?: boolean;
  [key: string]: unknown;
}

interface EsbuildBuildResult {
  metafile?: { inputs?: Record<string, unknown> };
}

interface EsbuildApi {
  build: (options: Record<string, unknown>) => Promise<EsbuildBuildResult>;
}

interface PendingReply {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

interface ContentService {
  projectPath: string;
  child: ChildProcessWithoutNullStreams;
  inputs: string[];
  stamp: string;
  pending: Map<number, PendingReply>;
  nextId: number;
  stderr: string;
  idle: ReturnType<typeof setTimeout> | null;
  resolveManifest: (value: ContentConfigManifest) => void;
  rejectManifest: (reason?: unknown) => void;
  manifest: ContentConfigManifest;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asContentManifest(value: unknown): ContentConfigManifest {
  if (!isRecord(value)) return { collections: [] };
  const collectionsRaw = value['collections'];
  const collections: ContentCollection[] = [];
  if (Array.isArray(collectionsRaw)) {
    for (const item of collectionsRaw) {
      if (!isRecord(item)) continue;
      const name = item['name'];
      collections.push({
        ...item,
        name: typeof name === 'string' ? name : '',
        editable: item['editable'] === true,
      });
    }
  }
  const out: ContentConfigManifest = { collections };
  if (typeof value['configPath'] === 'string') out.configPath = value['configPath'];
  if (value['missing'] === true) out.missing = true;
  if (typeof value['error'] === 'string') out.error = value['error'];
  return out;
}

export function configPathOf(projectPath: string): ContentConfigPath | null {
  for (const rel of CONFIG_FILES) {
    const abs = path.join(projectPath, rel);
    if (fs.existsSync(abs)) return { abs, rel };
  }
  return null;
}

// esbuild comes with Vite, which comes with Astro, so any project that can
// build can do this. Resolving it from the project (rather than shipping our
// own) keeps us on the version the project already runs.
function isEsbuildApi(value: unknown): value is EsbuildApi {
  return isRecord(value) && typeof value['build'] === 'function';
}

function esbuildOf(projectPath: string): EsbuildApi | null {
  const req = createRequire(path.join(projectPath, 'package.json'));
  for (const spec of ['esbuild', 'vite/node_modules/esbuild']) {
    try {
      const mod: unknown = req(spec);
      if (isEsbuildApi(mod)) return mod;
    } catch {
      /* try the next */
    }
  }
  return null;
}

// The generated bundle lives in the project so that `astro/zod` — left
// external, so the config and our stubs share one zod instance — resolves
// against the project's node_modules.
const workDirOf = (projectPath: string): string => path.join(projectPath, 'node_modules', '.atomcrafter');

// The stubs are copied into the project rather than bundled from where they
// sit, because in a packaged build they sit inside app.asar, which esbuild (a
// separate binary) cannot read.
function writeProjectText(projectPath: string, abs: string, text: string): void {
  const root = path.resolve(projectPath);
  const parsed = parseProjectRoot(root);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const rel = path.relative(root, path.resolve(abs)).split(path.sep).join('/');
  const written = projectFs.write(parsed.value, rel, Buffer.from(text, 'utf8'), {});
  if (!written.ok) throw new Error(written.error.message);
}

function stageRunner(projectPath: string, configAbs: string): { dir: string; entry: string } {
  const dir = workDirOf(projectPath);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['stub-astro-content.mjs', 'stub-astro-loaders.mjs', 'introspect.mjs'] as const) {
    writeProjectText(
      projectPath,
      path.join(dir, name),
      fs.readFileSync(path.join(electronSourceDir(), 'content', 'content-config-stubs', name), 'utf8'),
    );
  }
  const entry = path.join(dir, 'read-config.entry.mjs');
  writeProjectText(
    projectPath,
    entry,
    [
      `import { describe, validate } from ${JSON.stringify('./introspect.mjs')};`,
      `import * as config from ${JSON.stringify(configAbs)};`,
      `const S = ${JSON.stringify(SENTINEL)};`,
      // The config, or a loader it calls, may print. Every answer is prefixed,
      // so nothing the project says can be mistaken for one.
      'const send = (value) => process.stdout.write(S + JSON.stringify(value) + "\\n");',
      'send({ type: "manifest", value: describe(config) });',
      // The schemas stay loaded, and answer questions about entries until the
      // app has no more to ask. Re-reading the config for every keystroke would
      // cost a process spawn each time.
      'let buffer = "";',
      'process.stdin.on("data", (chunk) => {',
      '  buffer += chunk;',
      '  let at;',
      '  while ((at = buffer.indexOf("\\n")) >= 0) {',
      '    const line = buffer.slice(0, at); buffer = buffer.slice(at + 1);',
      '    if (!line.trim()) continue;',
      '    let request;',
      '    try { request = JSON.parse(line); } catch { continue; }',
      '    try {',
      '      const value = request.op === "validate" ? validate(config, request) : { error: "unknown request" };',
      '      send({ type: "reply", id: request.id, value });',
      '    } catch (err) {',
      '      send({ type: "reply", id: request.id, value: { error: String(err && err.message || err) } });',
      '    }',
      '  }',
      '});',
      'process.stdin.resume();',
      '',
    ].join('\n'),
  );
  return { dir, entry };
}

async function bundle(
  esbuild: EsbuildApi,
  projectPath: string,
  dir: string,
  entry: string
): Promise<{ outfile: string; inputs: string[] }> {
  const outfile = path.join(dir, 'read-config.mjs');
  const tsconfig = ['tsconfig.json', 'jsconfig.json']
    .map((n) => path.join(projectPath, n))
    .find((p) => fs.existsSync(p));
  const result = await esbuild.build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    write: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    absWorkingDir: projectPath,
    // The project's aliases (`@/loaders/events.ts`) are how the config reaches
    // its own code.
    tsconfig,
    alias: {
      'astro:content': path.join(dir, 'stub-astro-content.mjs'),
      'astro/loaders': path.join(dir, 'stub-astro-loaders.mjs'),
    },
    // One zod, resolved from the project — the schemas the config builds have
    // to be the same objects our introspection walks.
    external: ['astro/zod', 'astro:*'],
    // A CommonJS dependency pulled in by a loader still calls require(), which
    // an ESM bundle has no such thing as. Give it one, resolving from where the
    // bundle sits — inside the project.
    banner: {
      js: [
        "import { createRequire as __atomcrafterRequire } from 'node:module';",
        'const require = __atomcrafterRequire(import.meta.url);',
      ].join('\n'),
    },
    logLevel: 'silent',
    // Which files went in, so the answer can be cached until one of them
    // changes.
    metafile: true,
    sourcemap: false,
  });
  const inputs = result.metafile?.inputs ? Object.keys(result.metafile.inputs) : [];
  return { outfile, inputs };
}

// esbuild and node both decorate what they print; the first real lines are the
// part that names what went wrong.
function cleanError(text: unknown): string {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^at\s/.test(l) && !/^node:internal/.test(l));
  return lines.slice(0, 3).join(' ').slice(0, 500);
}

const stampOf = (projectPath: string, inputs: string[]): string =>
  inputs
    .map((rel) => {
      try {
        const stat = fs.statSync(path.resolve(projectPath, rel));
        return `${rel}:${stat.mtimeMs}:${stat.size}`;
      } catch {
        return `${rel}:gone`;
      }
    })
    .join('|');

// One live process per project, holding the config's schemas in memory.
//
// Reading the config is the expensive half — a bundle and a process start —
// and validating an entry against a schema is the cheap half, which is asked
// for on every edit. So the process that read the config stays around to answer
// those, and is replaced when the config it read changes.
const services = new Map<string, ContentService>();
const IDLE_TIMEOUT = 5 * 60 * 1000;

export function stopService(projectPath: string): void {
  const service = services.get(projectPath);
  if (!service) return;
  services.delete(projectPath);
  if (service.idle) clearTimeout(service.idle);
  for (const pending of service.pending.values()) pending.reject(new Error('The content config was reloaded.'));
  service.pending.clear();
  try {
    service.child.kill();
  } catch {
    /* already gone */
  }
}

function touch(service: ContentService): void {
  if (service.idle) clearTimeout(service.idle);
  // Nothing to answer for a while: let the process go, and pay for the next one
  // when it is actually needed.
  service.idle = setTimeout(() => stopService(service.projectPath), IDLE_TIMEOUT);
  service.idle.unref();
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

async function startService(projectPath: string, configAbs: string): Promise<ContentService> {
  const esbuild = esbuildOf(projectPath);
  if (!esbuild) throw new Error('Reading the content config needs the project dependencies installed.');

  const { dir, entry } = stageRunner(projectPath, configAbs);
  const { outfile, inputs } = await bundle(esbuild, projectPath, dir, entry);

  const child = spawn(process.execPath, [outfile], {
    cwd: projectPath,
    // Electron's own binary, told to behave as node, so this works the same in
    // a packaged app as it does in development.
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  // Deliberately not unref'd: the pipes are what carry the answers, and a
  // process with nothing else to do would exit mid-question. Callers outside
  // the app end with stopAllServices(); inside it, the idle timer does.
  let resolveManifest!: (value: ContentConfigManifest) => void;
  let rejectManifest!: (reason?: unknown) => void;
  const manifestPromise = new Promise<ContentConfigManifest>((resolve, reject) => {
    resolveManifest = resolve;
    rejectManifest = reject;
  });

  const service: ContentService = {
    projectPath,
    child,
    inputs,
    stamp: stampOf(projectPath, inputs),
    pending: new Map(),
    nextId: 1,
    stderr: '',
    idle: null,
    resolveManifest,
    rejectManifest,
    manifest: { collections: [] },
  };
  services.set(projectPath, service);

  let buffer = '';
  child.stdout.on('data', (chunk: Buffer | string) => {
    buffer += chunk;
    let at: number;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      const start = line.indexOf(SENTINEL);
      if (start === -1) continue; // something the project printed
      let message: unknown;
      try {
        message = JSON.parse(line.slice(start + SENTINEL.length));
      } catch {
        continue;
      }
      if (!isRecord(message)) continue;
      if (message['type'] === 'manifest') {
        service.resolveManifest(asContentManifest(message['value']));
      } else if (message['type'] === 'reply') {
        const id = message['id'];
        if (typeof id !== 'number') continue;
        const pending = service.pending.get(id);
        if (pending) {
          service.pending.delete(id);
          pending.resolve(message['value']);
        }
      }
    }
  });
  child.stderr.on('data', (chunk: Buffer | string) => {
    service.stderr = (service.stderr + String(chunk)).slice(-4000);
  });
  child.on('error', (err) => service.rejectManifest(err));
  child.on('exit', () => {
    service.rejectManifest(new Error(cleanError(service.stderr) || 'The content config could not be read.'));
    stopService(projectPath);
  });

  const timer = setTimeout(() => {
    service.rejectManifest(new Error('Reading the content config timed out.'));
    stopService(projectPath);
  }, RUN_TIMEOUT);
  timer.unref();

  try {
    service.manifest = await manifestPromise;
  } finally {
    clearTimeout(timer);
  }
  touch(service);
  return service;
}

// The service for a project, started or restarted as needed. Restarted when
// anything the config imports has changed on disk since it was read.
async function serviceFor(
  projectPath: string,
  { force = false }: { force?: boolean } = {}
): Promise<ContentService | null> {
  const existing = services.get(projectPath);
  if (existing && !force && existing.stamp === stampOf(projectPath, existing.inputs)) {
    touch(existing);
    return existing;
  }
  if (existing) stopService(projectPath);
  const found = configPathOf(projectPath);
  if (!found) return null;
  return startService(projectPath, found.abs);
}

/**
 * { collections: [...] } for a project, { missing: true } when it has no
 * content config, or { error } when the config could not be read.
 */
export async function readContentConfig(
  projectPath: string,
  { force = false }: { force?: boolean } = {}
): Promise<ContentConfigManifest> {
  const found = configPathOf(projectPath);
  if (!found) return { missing: true, collections: [] };
  try {
    const service = await serviceFor(projectPath, { force });
    if (!service) return { missing: true, collections: [] };
    return { ...service.manifest, configPath: found.rel };
  } catch (err) {
    return { collections: [], configPath: found.rel, error: cleanError(errorMessage(err)) };
  }
}

/**
 * Parses an entry's data with the collection's real schema, and reports what
 * zod says — including the rules that look at the whole entry rather than one
 * field, which are the ones a form cannot check on its own.
 */
export async function validateEntry(
  projectPath: string,
  { collection, data }: { collection: string; data: unknown }
): Promise<ValidateEntryResult> {
  let service: ContentService | null;
  try {
    service = await serviceFor(projectPath);
  } catch (err) {
    return { issues: [], error: cleanError(errorMessage(err)) };
  }
  if (!service) return { issues: [], unchecked: true };
  touch(service);
  const id = service.nextId++;
  const reply = new Promise<unknown>((resolve, reject) => {
    service.pending.set(id, { resolve, reject });
    const timer = setTimeout(() => {
      service.pending.delete(id);
      reject(new Error('Checking the entry timed out.'));
    }, RUN_TIMEOUT);
    timer.unref();
  });
  try {
    service.child.stdin.write(JSON.stringify({ id, op: 'validate', collection, data }) + '\n');
    const value = await reply;
    if (isRecord(value)) {
      const issues = Array.isArray(value['issues']) ? value['issues'] : [];
      const out: ValidateEntryResult = { issues };
      if (typeof value['error'] === 'string') out.error = value['error'];
      if (value['unchecked'] === true) out.unchecked = true;
      return { ...value, ...out };
    }
    return { issues: [] };
  } catch (err) {
    return { issues: [], error: cleanError(errorMessage(err)) };
  }
}

export const stopAllServices = (): void => {
  for (const projectPath of [...services.keys()]) stopService(projectPath);
};
