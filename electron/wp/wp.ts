// WP connector IPC — registers wp:* handlers and wires regeneration.
//
// Pure logic lives in sourcesJson.ts and wpLoaderGenerator.ts; this module
// bridges those to the main process, stamps markSelfWrite before every disk
// touch, and keeps the send/projectRoot bag in sync.

import path from 'node:path';
import fs from 'node:fs';
import { ipcMain } from 'electron';
import { createRequire } from 'node:module';
import { MODULE_EXT } from '../appPaths.ts';
import {
  readSources,
  addSource,
  updateSource,
  setEnabled,
  deleteSource,
  type SourceEntry,
} from './sourcesJson.ts';
import { generateLoader } from './wpLoaderGenerator.ts';
import {
  testConnection,
  discoverCpts,
  fetchCollection,
  fetchPublishedPages,
  inferFieldSchema,
  type WpFetcher,
  type PageNode,
} from './wpRestClient.ts';
import { generateWpProjectFiles } from './wpProjectScaffolder.ts';
import { scaffoldProject } from '../scaffold.ts';
import type {
  WpTestRequest,
  WpSaveRequest,
  WpIdRequest,
  WpCollectionGroup,
  WpEntriesRequest,
  WpScaffoldProjectRequest,
  WpInferSchemaRequest,
  WpSaveSchemaRequest,
} from '../../shared/ipcContracts.ts';

const requireFromHere = createRequire(__filename);

function isWatchModule(value: unknown): value is { markSelfWrite: (p: string) => void } {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof Reflect.get(value, 'markSelfWrite') === 'function'
  );
}

function stampSelfWrite(filePath: string): void {
  const mod = requireFromHere(`../watch${MODULE_EXT}`);
  if (!isWatchModule(mod)) {
    throw new Error('watch.ts is missing markSelfWrite');
  }
  mod.markSelfWrite(filePath);
}

type Send = (channel: string, payload?: unknown) => void;
type ProjectRoot = () => string | null;

let send: Send = () => {};
let projectRoot: ProjectRoot = () => null;

function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

const SOURCES_REL = path.join('.atomcrafter', 'sources.json');
const LOADER_REL = path.join('src', 'wordpress.ts');

function regenerateLoader(root: string): void {
  const file = readSources(root);
  const enabled = file.sources.filter((s) => s.enabled !== false && s.contentTypes.length > 0);
  if (enabled.length === 0) return;
  const entry = enabled[0]!;
  const content = generateLoader(entry);
  const loaderAbs = path.join(root, LOADER_REL);
  stampSelfWrite(loaderAbs);
  fs.mkdirSync(path.dirname(loaderAbs), { recursive: true });
  fs.writeFileSync(loaderAbs, content, 'utf8');
  addWpImportBlock(root);
}

const CONFIG_CANDIDATES = [
  path.join('src', 'content.config.ts'),
  path.join('src', 'content.config.js'),
  path.join('src', 'content.config.mjs'),
  path.join('src', 'content.config.mts'),
];
const WP_MARKER_BEGIN = '// @atomcrafter:wp-begin';
const WP_MARKER_END = '// @atomcrafter:wp-end';

function findContentConfig(root: string): string | null {
  for (const rel of CONFIG_CANDIDATES) {
    const abs = path.join(root, rel);
    if (fs.existsSync(abs)) return abs;
  }
  return null;
}

function removeWpImportBlock(root: string): void {
  const cfgPath = findContentConfig(root);
  if (!cfgPath) return;
  let src: string;
  try {
    src = fs.readFileSync(cfgPath, 'utf8');
  } catch {
    return;
  }
  const beginIdx = src.indexOf(WP_MARKER_BEGIN);
  if (beginIdx === -1) return;
  const endIdx = src.indexOf(WP_MARKER_END, beginIdx);
  if (endIdx === -1) return;
  const before = src.slice(0, beginIdx).replace(/\n+$/, '');
  const after = src.slice(endIdx + WP_MARKER_END.length).replace(/^\n/, '');
  const updated = (before ? before + '\n' : '') + (after || '');
  stampSelfWrite(cfgPath);
  fs.writeFileSync(cfgPath, updated, 'utf8');
}

// Does the config already export a `collections` object (Astro ≤4 / atom-crafter
// introspect style)? If so we have to mutate it at load time — the describe()
// function in introspect.mjs reads `mod.collections`, not top-level named exports.
function hasCollectionsExport(src: string): boolean {
  return /export\s+(const|let|var)\s+collections\b/.test(src) ||
         /export\s*\{[^}]*\bcollections\b/.test(src);
}

function addWpImportBlock(root: string): void {
  let cfgPath = findContentConfig(root);
  if (!cfgPath) {
    // No content.config.ts exists yet — create a minimal one so the WP loader
    // is visible to the content system (and therefore to the CMS panel).
    cfgPath = path.join(root, 'src', 'content.config.ts');
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    // New file: declare a collections object directly from the WP exports.
    const block = `${WP_MARKER_BEGIN}\nimport * as _wp from './wordpress';\nexport const collections = _wp;\n${WP_MARKER_END}\n`;
    stampSelfWrite(cfgPath);
    fs.writeFileSync(cfgPath, block, 'utf8');
    return;
  }
  let src: string;
  try {
    src = fs.readFileSync(cfgPath, 'utf8');
  } catch {
    return;
  }
  if (src.includes(WP_MARKER_BEGIN)) {
    // Already present — re-write the block in case the strategy changed
    // (e.g. the user later added a `collections` export).
    removeWpImportBlock(root);
    src = src.slice(); // re-read not needed: removeWpImportBlock writes to disk
    try { src = fs.readFileSync(cfgPath, 'utf8'); } catch { return; }
  }
  // Choose the injection strategy based on the existing file shape.
  const block = hasCollectionsExport(src)
    // Existing collections object: mutate it at module load time.
    ? `\n${WP_MARKER_BEGIN}\nimport * as _wp from './wordpress';\nObject.assign(collections, _wp);\n${WP_MARKER_END}\n`
    // No collections export yet: create one so the content system's describe()
    // can read mod.collections. `export * from './wordpress'` does not set
    // mod.collections and breaks CMS panel introspection.
    : `\n${WP_MARKER_BEGIN}\nimport * as _wp from './wordpress';\nexport const collections = _wp;\n${WP_MARKER_END}\n`;
  stampSelfWrite(cfgPath);
  fs.writeFileSync(cfgPath, src + block, 'utf8');
}

function deleteLoader(root: string): void {
  const loaderAbs = path.join(root, LOADER_REL);
  if (fs.existsSync(loaderAbs)) {
    stampSelfWrite(loaderAbs);
    fs.rmSync(loaderAbs, { force: true });
  }
  removeWpImportBlock(root);
}

export function registerWp({
  send: s,
  projectRoot: pr,
}: {
  send: Send;
  projectRoot: ProjectRoot;
}): void {
  send = s;
  projectRoot = pr;

  ipcMain.handle('wp:readSources', () => {
    const root = requireRoot();
    return readSources(root);
  });

  ipcMain.handle('wp:addSource', (_e, entry: unknown) => {
    const root = requireRoot();
    stampSelfWrite(path.join(root, SOURCES_REL));
    const result = addSource(root, entry as SourceEntry);
    regenerateLoader(root);
    send('wp:changed', {});
    return result;
  });

  ipcMain.handle('wp:updateSource', (_e, id: unknown, patch: unknown) => {
    const root = requireRoot();
    stampSelfWrite(path.join(root, SOURCES_REL));
    const result = updateSource(root, id as string, patch as Partial<Omit<SourceEntry, 'id'>>);
    regenerateLoader(root);
    send('wp:changed', {});
    return result;
  });

  ipcMain.handle('wp:setEnabled', (_e, id: unknown, enabled: unknown) => {
    const root = requireRoot();
    stampSelfWrite(path.join(root, SOURCES_REL));
    const result = setEnabled(root, id as string, enabled as boolean);
    regenerateLoader(root);
    send('wp:changed', {});
    return result;
  });

  ipcMain.handle('wp:deleteSource', (_e, id: unknown) => {
    const root = requireRoot();
    stampSelfWrite(path.join(root, SOURCES_REL));
    const result = deleteSource(root, id as string);
    regenerateLoader(root);
    send('wp:changed', {});
    return result;
  });

  // Called by the renderer on project open: ensures src/wordpress.ts and the
  // content.config.ts import block both exist when sources are configured.
  // Returns true when files were written so the caller can decide to re-fetch.
  ipcMain.handle('wp:init', () => {
    const root = projectRoot();
    if (!root) return false;
    const file = readSources(root);
    const hasEnabled = file.sources.some(
      (s) => s.enabled !== false && s.contentTypes.length > 0,
    );
    if (!hasEnabled) return false;
    // Always regenerate so that addWpImportBlock runs and can create
    // content.config.ts if it was absent when the source was first saved.
    regenerateLoader(root);
    send('cms:changed', {});
    return true;
  });

  // Thin wrapper so the Node `fetch` global matches the WpFetcher interface.
  const nodeFetch: WpFetcher = async (url) => {
    const res = await fetch(url);
    return {
      ok: res.ok,
      status: res.status,
      json: () => res.json(),
      headers: { get: (name) => res.headers.get(name) },
    };
  };

  ipcMain.handle('wordpress:test', async (_e, payload: unknown) => {
    const { url } = payload as WpTestRequest;
    const connResult = await testConnection(url, nodeFetch);
    if (!connResult.ok) return { ok: false, kind: connResult.kind };
    const cptResult = await discoverCpts(url, nodeFetch);
    if (!cptResult.ok) return { ok: false, kind: cptResult.kind };
    return { ok: true, contentTypes: cptResult.types };
  });

  ipcMain.handle('wordpress:save', async (_e, payload: unknown) => {
    const root = requireRoot();
    const { id, url, label, contentTypes } = payload as WpSaveRequest;
    // Best-effort: fetch page tree at connection time.
    let pages: PageNode[] = [];
    try {
      const pagesResult = await fetchPublishedPages(url, nodeFetch);
      if (pagesResult.ok) pages = pagesResult.pages;
    } catch {
      // Network failure is non-fatal for the save operation.
    }
    stampSelfWrite(path.join(root, SOURCES_REL));
    if (id) {
      const patch: Partial<Omit<SourceEntry, 'id'>> = { url, contentTypes, pages };
      if (label !== undefined) patch.label = label;
      updateSource(root, id, patch);
    } else {
      const newId = `wp-${Date.now()}`;
      addSource(root, { id: newId, type: 'wordpress', url, label: label ?? url, enabled: true, contentTypes, pages });
    }
    regenerateLoader(root);
    send('cms:changed', {});
    return { ok: true };
  });

  ipcMain.handle('wordpress:disable', (_e, payload: unknown) => {
    const root = requireRoot();
    const { id } = payload as WpIdRequest;
    stampSelfWrite(path.join(root, SOURCES_REL));
    setEnabled(root, id, false);
    deleteLoader(root);
    send('cms:changed', {});
    return { ok: true };
  });

  ipcMain.handle('wordpress:enable', (_e, payload: unknown) => {
    const root = requireRoot();
    const { id } = payload as WpIdRequest;
    stampSelfWrite(path.join(root, SOURCES_REL));
    setEnabled(root, id, true);
    regenerateLoader(root);
    send('cms:changed', {});
    return { ok: true };
  });

  ipcMain.handle('wordpress:remove', (_e, payload: unknown) => {
    const root = requireRoot();
    const { id } = payload as WpIdRequest;
    stampSelfWrite(path.join(root, SOURCES_REL));
    deleteSource(root, id);
    deleteLoader(root);
    send('cms:changed', {});
    return { ok: true };
  });

  ipcMain.handle('wordpress:sync', async (_e, payload: unknown) => {
    const root = requireRoot();
    const { id } = payload as WpIdRequest;
    const file = readSources(root);
    const entry = file.sources.find((s) => s.id === id);
    if (!entry) throw new Error(`No WP source with id "${id}"`);
    const cptResult = await discoverCpts(entry.url, nodeFetch);
    if (!cptResult.ok) return { ok: false, kind: cptResult.kind };
    // Also refresh the page tree on every sync (best-effort).
    let pages: PageNode[] = entry.pages ?? [];
    try {
      const pagesResult = await fetchPublishedPages(entry.url, nodeFetch);
      if (pagesResult.ok) pages = pagesResult.pages;
    } catch {
      // Network failure for pages is non-fatal.
    }
    stampSelfWrite(path.join(root, SOURCES_REL));
    updateSource(root, id, { contentTypes: cptResult.types, pages });
    regenerateLoader(root);
    send('cms:changed', {});
    return { ok: true, contentTypes: cptResult.types };
  });

  ipcMain.handle('wordpress:collections', async (_e, payload: unknown) => {
    const { sourceId, restBase } = (payload ?? {}) as Partial<WpEntriesRequest>;
    if (!sourceId || !restBase) throw new Error('sourceId and restBase are required');
    const root = requireRoot();
    const file = readSources(root);
    const source = file.sources.find((s) => s.id === sourceId && s.type === 'wordpress');
    if (!source) throw new Error(`WordPress source ${JSON.stringify(sourceId)} not found`);
    const result = await fetchCollection(source.url, restBase, nodeFetch);
    if (!result.ok) throw new Error(result.kind);
    return { entries: result.items, total: result.items.length };
  });

  // Valid folder name: letters, numbers, dashes, dots, underscores.
  const NAME_RE = /^[A-Za-z0-9._-]+$/;

  ipcMain.handle('wordpress:scaffoldProject', async (_e, payload: unknown) => {
    const { name, parentPath, url, contentTypes } = (payload ?? {}) as WpScaffoldProjectRequest;

    if (typeof name !== 'string' || !name.trim()) {
      throw new Error('Give the site a name.');
    }
    if (!NAME_RE.test(name.trim())) {
      throw new Error('Use letters, numbers, dashes, dots or underscores for the folder name.');
    }
    if (typeof parentPath !== 'string' || !fs.existsSync(parentPath)) {
      throw new Error('Choose where the site should go first.');
    }
    if (typeof url !== 'string' || !url.trim()) {
      throw new Error('A WordPress URL is required.');
    }

    const folder = name.trim();
    const dir = path.join(parentPath, folder);
    if (fs.existsSync(dir)) {
      throw new Error(`${folder} already exists in that folder.`);
    }

    fs.mkdirSync(dir, { recursive: true });

    // Write the base Astro scaffold (package.json, layouts, components, etc.)
    scaffoldProject(dir, folder);

    // Best-effort: fetch published WP pages for individual stubs.
    // A failure here does not abort the project creation.
    let pages: PageNode[] = [];
    try {
      const pagesResult = await fetchPublishedPages(url, nodeFetch);
      if (pagesResult.ok) pages = pagesResult.pages;
    } catch {
      // Network unavailable or WP unreachable — proceed with no page stubs.
    }

    // Generate WP-specific files (pure function).
    const wpFiles = generateWpProjectFiles({
      name: folder,
      url,
      contentTypes: Array.isArray(contentTypes) ? contentTypes : [],
      pages,
    });

    for (const [rel, content] of Object.entries(wpFiles)) {
      const abs = path.join(dir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      stampSelfWrite(abs);
      fs.writeFileSync(abs, content, 'utf8');
    }

    // Initialise a git history if one doesn't exist yet.
    if (!fs.existsSync(path.join(dir, '.git'))) {
      try {
        const { spawn: spawnGit } = await import('node:child_process');
        const git = (args: string[]) =>
          new Promise<void>((resolve, reject) => {
            const proc = spawnGit('git', args, { cwd: dir });
            proc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`git exit ${code}`))));
            proc.on('error', reject);
          });
        await git(['init', '-b', 'main']);
        await git(['add', '-A']);
        await git([
          '-c', 'user.name=AtomCrafter',
          '-c', 'user.email=noreply@atomcrafter.app',
          'commit', '-m', `Start ${folder} with WordPress Headless`,
        ]);
      } catch {
        // Git failure is non-fatal — the project still works without history.
      }
    }

    return { ok: true as const, projectPath: dir };
  });

  ipcMain.handle('wordpress:inferSchema', async (_e, payload: unknown) => {
    const { sourceId, restBase } = (payload ?? {}) as Partial<WpInferSchemaRequest>;
    if (!sourceId || !restBase) throw new Error('sourceId and restBase are required');
    const root = requireRoot();
    const file = readSources(root);
    const source = file.sources.find((s) => s.id === sourceId && s.type === 'wordpress');
    if (!source) throw new Error(`WordPress source ${JSON.stringify(sourceId)} not found`);
    return inferFieldSchema(source.url, restBase, nodeFetch);
  });

  ipcMain.handle('wordpress:saveSchema', (_e, payload: unknown) => {
    const { sourceId, restBase, schema } = (payload ?? {}) as Partial<WpSaveSchemaRequest>;
    if (!sourceId || !restBase || !schema) throw new Error('sourceId, restBase, and schema are required');
    const root = requireRoot();
    const file = readSources(root);
    const source = file.sources.find((s) => s.id === sourceId && s.type === 'wordpress');
    if (!source) throw new Error(`WordPress source ${JSON.stringify(sourceId)} not found`);
    const schemas = { ...(source.schemas ?? {}), [restBase]: schema };
    stampSelfWrite(path.join(root, SOURCES_REL));
    updateSource(root, sourceId, { schemas });
    regenerateLoader(root);
    send('wp:changed', {});
    return { ok: true as const };
  });
}

export function cleanupWp(): void {
  send = () => {};
  projectRoot = () => null;
}
