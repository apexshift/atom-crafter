// @vitest-environment node

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';
import type { ProjectRoot } from '../../shared/domain/paths.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);
type NodeModule = typeof import('module') & { prototype: { require: (id: string) => unknown } };
function isNodeModule(value: unknown): value is NodeModule {
  return (typeof value === 'object' || typeof value === 'function') && value !== null && 'prototype' in value;
}
function requireNodeModule(): NodeModule {
  const loaded: unknown = require('module');
  if (!isNodeModule(loaded)) throw new Error('expected module');
  return loaded;
}
const Module = requireNodeModule();
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

installTsLoader();
type IpcHandler = (event: unknown, projectPath: unknown) => Promise<unknown>;
const ipcHandlers = new Map<string, IpcHandler>();
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: IpcHandler) {
      ipcHandlers.set(channel, fn);
    },
    on() {},
  },
};
const realRequire = Module.prototype.require;
Module.prototype.require = function (this: unknown, id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};

type WatchModule = {
  registerWatch: (bag: {
    send: (channel: string, payload?: unknown) => void;
    projectRoot: () => string | null;
    getWindow: () => null;
  }) => void;
  cleanupWatch: () => void;
};
function isWatchModule(value: unknown): value is WatchModule {
  return typeof value === 'object' && value !== null && 'registerWatch' in value && 'cleanupWatch' in value;
}
function requireWatch(): WatchModule {
  const loaded: unknown = require('../../electron-main/project/watch.ts');
  if (!isWatchModule(loaded)) throw new Error('expected watch');
  return loaded;
}

type PathsModule = {
  parseProjectRoot: (input: string) => { ok: true; value: ProjectRoot } | { ok: false };
};
function isPathsModule(value: unknown): value is PathsModule {
  return typeof value === 'object' && value !== null && 'parseProjectRoot' in value;
}
function requirePaths(): PathsModule {
  const loaded: unknown = require('../../shared/domain/paths.ts');
  if (!isPathsModule(loaded)) throw new Error('expected paths');
  return loaded;
}

type ProjectFsModule = {
  projectFs: {
    write: (root: ProjectRoot, candidate: string, bytes: Uint8Array, options: object) => { ok: boolean };
    move: (root: ProjectRoot, from: string, to: string) => { ok: boolean };
  };
};
function isProjectFsModule(value: unknown): value is ProjectFsModule {
  return typeof value === 'object' && value !== null && 'projectFs' in value;
}
function requireProjectFs(): ProjectFsModule {
  const loaded: unknown = require('../../electron-main/documents/projectFs.ts');
  if (!isProjectFsModule(loaded)) throw new Error('expected projectFs');
  return loaded;
}

type OwnWriteModule = {
  recordTreeGone: (absolute: string) => string[];
};
function isOwnWriteModule(value: unknown): value is OwnWriteModule {
  return typeof value === 'object' && value !== null && 'recordTreeGone' in value;
}
function requireOwnWrite(): OwnWriteModule {
  const loaded: unknown = require('../../electron-main/documents/ownWrite.ts');
  if (!isOwnWriteModule(loaded)) throw new Error('expected ownWrite');
  return loaded;
}

type TextModule = {
  writeProjectFiles: (projectPath: string, writes: ReadonlyMap<string, string>) => void;
};
function isTextModule(value: unknown): value is TextModule {
  return typeof value === 'object' && value !== null && 'writeProjectFiles' in value;
}
function requireText(): TextModule {
  const loaded: unknown = require('../../electron-main/documents/projectText.ts');
  if (!isTextModule(loaded)) throw new Error('expected projectText');
  return loaded;
}

type MoveModule = {
  moveComponentFile: (opts: { projectPath: string; fromPath: string; folder: string }) => { rel: string };
};
function isMoveModule(value: unknown): value is MoveModule {
  return typeof value === 'object' && value !== null && 'moveComponentFile' in value;
}
function requireMove(): MoveModule {
  const loaded: unknown = require('../../electron-main/properties/componentMove.ts');
  if (!isMoveModule(loaded)) throw new Error('expected componentMove');
  return loaded;
}

const { registerWatch, cleanupWatch } = requireWatch();
const { parseProjectRoot } = requirePaths();
const { recordTreeGone } = requireOwnWrite();
const { projectFs } = requireProjectFs();
const { writeProjectFiles } = requireText();
const { moveComponentFile } = requireMove();
Module.prototype.require = realRequire;
restoreTsLoader();

type Send = { channel: string; payload: unknown };
const sent: Send[] = [];
const temps: string[] = [];

function bag(overrides: Partial<{
  send: (channel: string, payload?: unknown) => void;
  projectRoot: () => string | null;
  getWindow: () => null;
}> = {}) {
  return {
    send: overrides.send || ((channel: string, payload?: unknown) => {
      sent.push({ channel, payload });
    }),
    projectRoot: overrides.projectRoot || (() => null),
    getWindow: overrides.getWindow || (() => null),
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function poll(ms: number, hit: () => boolean): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < ms) {
    if (hit()) return true;
    await delay(25);
  }
  return hit();
}

function payloadExternal(payload: unknown): boolean | undefined {
  if (typeof payload !== 'object' || payload === null || !('external' in payload)) return undefined;
  const value: unknown = Reflect.get(payload, 'external');
  return typeof value === 'boolean' ? value : undefined;
}

function isEcho(entry: Send): boolean {
  if (
    entry.channel === 'fs:changed' ||
    entry.channel === 'cms:changed' ||
    entry.channel === 'assets:changed' ||
    entry.channel === 'css:changed'
  ) {
    return true;
  }
  return entry.channel === 'page:maybe-changed' && payloadExternal(entry.payload) === true;
}

function changedFile(entry: Send, page: string): boolean {
  if (entry.channel !== 'fs:changed') return false;
  const payload = entry.payload;
  if (typeof payload !== 'object' || payload === null || !('files' in payload)) return false;
  const files: unknown = Reflect.get(payload, 'files');
  return Array.isArray(files) && files.some((file) => file === page);
}

function reportedExternal(page: string): boolean {
  return sent.some((entry) => changedFile(entry, page) || (entry.channel === 'page:maybe-changed' && payloadExternal(entry.payload) === true));
}

function makeProject(): { root: ProjectRoot; page: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-watch-'));
  temps.push(dir);
  const parsed = parseProjectRoot(dir);
  if (!parsed.ok) throw new Error('temp project is not a project root');
  fs.mkdirSync(path.join(dir, 'src'));
  const page = path.join(dir, 'src', 'page.astro');
  fs.writeFileSync(page, 'one\n');
  return { root: parsed.value, page };
}

function writePage(root: ProjectRoot, text: string): void {
  const written = projectFs.write(root, 'src/page.astro', Buffer.from(text), {});
  if (!written.ok) throw new Error('self-write failed');
}

async function startWatch(root: string): Promise<void> {
  registerWatch(bag({ projectRoot: () => root }));
  const start = ipcHandlers.get('watch:start');
  if (!start) throw new Error('watch:start was not registered');
  await start(null, root);
}

afterEach(() => {
  cleanupWatch();
  sent.length = 0;
  for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
  temps.length = 0;
});

describe("watch -- the project's files, as a capability", () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerWatch(bag());
    expect(() => cleanupWatch(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupWatch(), 'and a second call is still safe').not.toThrow();
  });

  test('watch:start rejects a project path that is not a string', async () => {
    registerWatch(bag());
    const start = ipcHandlers.get('watch:start');
    if (!start) throw new Error('watch:start was not registered');
    await expect(start(null, 42)).rejects.toThrow('watch:start: projectPath must be a string');
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupWatch(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('cleanup cancels a pending send', async () => {
    const project = makeProject();
    registerWatch(bag({ projectRoot: () => project.root }));
    writePage(project.root, 'poke\n');
    cleanupWatch();
    await delay(500);
    expect(sent.length === 0, ['a closed project does not emit after teardown', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
  });

  test('a self-write of a src astro file is not echoed', async () => {
    const project = makeProject();
    await startWatch(project.root);
    sent.length = 0;
    writePage(project.root, 'self\n');
    await delay(2000);
    expect(!sent.some(isEcho), ['a self-write does not echo', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
    expect(sent.some((entry) => entry.channel === 'page:maybe-changed' && payloadExternal(entry.payload) === false), ['the in-app poke is allowed', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
  });

  test('a removal recorded while the file is still there is not an outside edit', async () => {
    const project = makeProject();
    await startWatch(project.root);
    sent.length = 0;
    writePage(project.root, 'self\n');
    recordTreeGone(project.page);
    await delay(500);
    expect(!sent.some(isEcho), ['the queued write is still our bytes', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
    fs.unlinkSync(project.page);
    await delay(500);
    expect(!sent.some(isEcho), ['the removal is the recorded delete', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
  });

  test('a file created in a new directory is not an outside edit', async () => {
    const project = makeProject();
    await startWatch(project.root);
    await delay(300);
    sent.length = 0;
    writeProjectFiles(project.root, new Map([[path.join(project.root, 'src', 'pages', 'index.astro'), 'new page\n']]));
    await delay(500);
    expect(!sent.some(isEcho), ['the new directory is the writer\'s', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
  });

  test('moving a directory does not report its children as outside edits', async () => {
    const project = makeProject();
    const from = path.join(project.root, 'src', 'group');
    fs.mkdirSync(path.join(from, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(from, 'a.astro'), 'a\n');
    fs.writeFileSync(path.join(from, 'sub', 'b.astro'), 'b\n');
    await startWatch(project.root);
    await delay(300);
    sent.length = 0;
    const moved = projectFs.move(project.root, 'src/group', 'src/moved');
    if (!moved.ok) throw new Error('move failed');
    await delay(500);
    expect(!sent.some(isEcho), ['the moved pages stay in-app', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
  });

  test('moving a component into a new folder is not an outside edit', async () => {
    const project = makeProject();
    const card = path.join(project.root, 'src', 'components', 'Card.astro');
    fs.mkdirSync(path.dirname(card), { recursive: true });
    fs.mkdirSync(path.join(project.root, 'src', 'pages'), { recursive: true });
    fs.writeFileSync(card, '---\n---\n<div></div>\n');
    fs.writeFileSync(
      path.join(project.root, 'src', 'pages', 'index.astro'),
      "---\nimport Card from '../components/Card.astro';\n---\n<Card />\n",
    );
    fs.writeFileSync(
      path.join(project.root, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } } }),
    );
    await startWatch(project.root);
    await delay(300);
    sent.length = 0;
    const moved = moveComponentFile({
      projectPath: project.root,
      fromPath: card,
      folder: 'widgets',
    });
    expect(moved.rel).toBe('src/components/widgets/Card.astro');
    expect(fs.existsSync(path.join(project.root, 'src', 'components', 'widgets', 'Card.astro'))).toBe(true);
    await delay(500);
    expect(!sent.some(isEcho), ['the new folder is the writer\'s', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
    sent.length = 0;
    const outside = path.join(project.root, 'src', 'components', 'Outside.astro');
    fs.writeFileSync(outside, '<div></div>\n');
    const reported = await poll(2000, () => reportedExternal(outside));
    expect(reported, ['a later file in that folder is still outside', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
  });

  test('an external write within 1 second is reported', async () => {
    const project = makeProject();
    await startWatch(project.root);
    sent.length = 0;
    writePage(project.root, 'self\n');
    fs.writeFileSync(project.page, 'external\n');
    const reported = await poll(2000, () => reportedExternal(project.page));
    expect(reported, ['an external write within 1 second of the self-write is reported', JSON.stringify(sent)].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
  });

  test('an external write to a collection entry tells the CMS', async () => {
    const project = makeProject();
    fs.mkdirSync(path.join(project.root, 'src', 'content', 'notes'), { recursive: true });
    await startWatch(project.root);
    await delay(300);
    sent.length = 0;
    const entry = path.join(project.root, 'src', 'content', 'notes', 'from-disk.md');
    fs.writeFileSync(entry, '---\ntitle: From disk\n---\n');
    const told = await poll(2000, () => sent.some((item) => item.channel === 'cms:changed'));
    expect(told, JSON.stringify(sent)).toBe(true);
    expect(await poll(2000, () => sent.some((item) => changedFile(item, entry))), 'the page model still hears about it').toBe(true);
  });

  test('start watches the open project, not the path the renderer sends', async () => {
    const elsewhere = makeProject();
    registerWatch(bag({ projectRoot: () => null }));
    const start = ipcHandlers.get('watch:start');
    if (!start) throw new Error('watch:start was not registered');
    expect(await start(null, elsewhere.root), 'nothing open is not ok, whatever the payload says').toEqual({ ok: false });
  });

  test('start needs src/ and does not need public/', async () => {
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-watch-'));
    temps.push(bare);
    registerWatch(bag({ projectRoot: () => bare }));
    const start = ipcHandlers.get('watch:start');
    if (!start) throw new Error('watch:start was not registered');
    expect(await start(null, bare), 'a project with no src/ is not ok').toEqual({ ok: false });
    fs.mkdirSync(path.join(bare, 'src'));
    expect(await start(null, bare), 'src/ without public/ is ok').toEqual({ ok: true });
    expect(await start(null, bare), 'a second start restarts the watch').toEqual({ ok: true });
  });

  test('the host registers it, and Watch does not photograph', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const watch = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'project', 'watch.ts'), 'utf8');
    expect(/registerWatch\(\{ send, projectRoot, getWindow \}\)/.test(main), ['the host registers Watch at ready with the full bag', 'Watch is still inlined in the host'].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
    expect(/cleanupWatch\(\)/.test(main), ['and tears it down through cleanupAll', 'the host still closes watchers itself'].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
    expect(!/markSelfWrite/.test(main), 'the host has no writers of its own left to stamp').toBe(true);
    expect(!/markSelfWrite/.test(watch), 'the watcher matches a recorded digest').toBe(true);
    expect(!/scheduleThumb/.test(watch), ['Watch does not schedule recents thumbs', 'photographing leaked into Watch'].filter((item) => item != null && item !== '').join('\n    ')).toBe(true);
    expect(!/openProjectRoot\s*=/.test(watch), 'Watch never writes identity').toBe(true);
  });
});
