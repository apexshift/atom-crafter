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

  // Called by the renderer on project open: ensures src/wordpress.ts exists
  // when sources.json has at least one enabled source with content types.
  ipcMain.handle('wp:init', () => {
    const root = projectRoot();
    if (!root) return;
    const file = readSources(root);
    const hasEnabled = file.sources.some(
      (s) => s.enabled !== false && s.contentTypes.length > 0,
    );
    if (!hasEnabled) return;
    const loaderAbs = path.join(root, LOADER_REL);
    if (!fs.existsSync(loaderAbs)) {
      regenerateLoader(root);
    }
  });
}

export function cleanupWp(): void {
  send = () => {};
  projectRoot = () => null;
}
