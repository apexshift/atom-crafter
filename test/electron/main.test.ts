// @vitest-environment node

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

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

type IpcHandler = (event: unknown, payload?: unknown) => Promise<unknown>;
type Bag = { projectRoot: () => string | null };

const ipcHandlers = new Map<string, IpcHandler>();
const capabilityCalls: string[] = [];
let bag: Bag | null = null;
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-main-'));
const temps = [userData];

const webContents = {
  copy: vi.fn(),
  paste: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  reload: vi.fn(),
  send: vi.fn(),
  setWindowOpenHandler() {},
};
const openExternal = vi.fn(async () => undefined);
const writeText = vi.fn();

class FakeWindow {
  webContents = webContents;
  loadURL() {
    return Promise.resolve();
  }
  loadFile() {
    return Promise.resolve();
  }
  on() {}
  isDestroyed() {
    return false;
  }
  static getAllWindows() {
    return [];
  }
}

const electronStub = {
  app: {
    whenReady: () => Promise.resolve(),
    isReady: () => false,
    on() {},
    getPath: () => userData,
    isPackaged: false,
    exit() {},
    quit() {},
  },
  BrowserWindow: FakeWindow,
  screen: {
    getCursorScreenPoint() {
      throw new Error('no display');
    },
  },
  ipcMain: {
    handle(channel: string, fn: IpcHandler) {
      ipcHandlers.set(channel, fn);
    },
    on() {},
  },
  dialog: {},
  shell: { openExternal },
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({}) },
  protocol: { registerSchemesAsPrivileged() {}, handle() {} },
  net: {},
  nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
  clipboard: { writeText },
};

function isBag(value: unknown): value is Bag {
  return typeof value === 'object' && value !== null && 'projectRoot' in value && typeof value.projectRoot === 'function';
}

const capability = new Proxy(
  {},
  {
    get: (_target, name) => (arg?: unknown) => {
      capabilityCalls.push(String(name));
      if (name === 'registerWatch' && isBag(arg)) bag = arg;
    },
  },
);

const CAPABILITIES = [
  '../preview/terminal.ts',
  '../project/watch.ts',
  '../git/git.ts',
  '../parse/pages.ts',
  '../assets/assets.ts',
  '../style/styles.ts',
  '../content/content.ts',
  '../project/project.ts',
  '../preview/dev.ts',
  '../design-system/framework.ts',
  '../design-system/designSystemMigrate.ts',
  '../style/breakpoints.ts',
  '../style/columnGuides.ts',
  '../properties/componentPropertiesIpc.ts',
  '../wp/wp.ts',
];

const realRequire = Module.prototype.require;

function invoke(channel: string, payload?: unknown): Promise<unknown> {
  const fn = ipcHandlers.get(channel);
  if (!fn) throw new Error(`${channel} was not registered`);
  return fn(null, payload);
}

function root(): string | null {
  if (!bag) throw new Error('registerWatch was not given the bag');
  return bag.projectRoot();
}

function astroProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-main-project-'));
  temps.push(dir);
  fs.writeFileSync(path.join(dir, 'astro.config.mjs'), 'export default {};\n');
  return dir;
}

beforeAll(async () => {
  installTsLoader();
  Module.prototype.require = function (this: unknown, id: string) {
    if (id === 'electron') return electronStub;
    if (id === 'electron-updater') return { autoUpdater: {} };
    if (CAPABILITIES.includes(id)) return capability;
    return realRequire.call(this, id);
  };
  require('../../electron-main/app/main.ts');
  await Promise.resolve();
});

afterAll(() => {
  Module.prototype.require = realRequire;
  restoreTsLoader();
  for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
});

describe('main -- the app shell channels', () => {
  test('native edits reach the window that has the caret', async () => {
    for (const action of ['copy', 'paste', 'undo', 'redo'] as const) {
      expect(await invoke(`native:${action}`)).toEqual({ ok: true });
      expect(webContents[action], `native:${action} calls webContents.${action}()`).toHaveBeenCalledTimes(1);
    }
  });

  test('a recent is added, listed and removed', async () => {
    const dir = astroProject();
    expect(await invoke('recents:add', dir)).toEqual({ ok: true });
    expect(root(), 'adding a recent opens it').toBe(dir);
    expect(await invoke('recents:list')).toEqual([
      expect.objectContaining({ path: dir, name: path.basename(dir), thumb: null, stale: true, canRefresh: false }),
    ]);
    expect(await invoke('recents:remove', dir)).toEqual({ ok: true });
    expect(await invoke('recents:list')).toEqual([]);
  });

  test('closing lets go of the project, starts the window over and hands the next one to the new window once', async () => {
    const dir = astroProject();
    const next = astroProject();
    await invoke('recents:add', dir);
    capabilityCalls.length = 0;
    expect(await invoke('project:close', next)).toEqual({ ok: true });
    for (const cleanup of ['cleanupDev', 'cleanupTerminal', 'cleanupWatch', 'cleanupGit']) {
      expect(capabilityCalls, `project:close calls ${cleanup}`).toContain(cleanup);
    }
    expect(root(), 'nothing is open after close').toBeNull();
    expect(webContents.reload).toHaveBeenCalledTimes(1);
    expect(await invoke('project:pending')).toBe(next);
    expect(root(), 'the pending project is opened as it is handed over').toBe(next);
    expect(await invoke('project:pending'), 'and is consumed').toBeNull();
  });

  test('a close with no usable next project leaves nothing pending', async () => {
    expect(await invoke('project:close', 42)).toEqual({ ok: true });
    expect(await invoke('project:close', '')).toEqual({ ok: true });
    expect(await invoke('project:pending')).toBeNull();
  });

  test('settings:get answers the settings in memory', async () => {
    expect(await invoke('settings:get')).toEqual({ sound: false });
  });

  test('only web links leave the app', async () => {
    expect(await invoke('shell:openExternal', 'file:///etc/passwd')).toEqual({ ok: true });
    expect(await invoke('shell:openExternal', 42)).toEqual({ ok: true });
    expect(openExternal).not.toHaveBeenCalled();
    expect(await invoke('shell:openExternal', 'https://example.com')).toEqual({ ok: true });
    expect(openExternal).toHaveBeenCalledWith('https://example.com');
  });

  test('selection:copy with no project open copies nothing', async () => {
    expect(await invoke('selection:copy', { keys: ['src/pages/index.astro#0'] })).toEqual({ ok: false });
    expect(writeText).not.toHaveBeenCalled();
  });

  test('malformed payloads reject with the channel and the field', async () => {
    await expect(invoke('recents:add', 42)).rejects.toThrow('recents:add: projectPath must be a non-empty string');
    await expect(invoke('recents:remove', '')).rejects.toThrow('recents:remove: projectPath must be a non-empty string');
    await expect(invoke('recents:refreshThumb', 42)).rejects.toThrow('recents:refreshThumb: payload must be an object');
    await expect(invoke('recents:refreshThumb', { url: 'http://localhost:4321' })).rejects.toThrow(
      'recents:refreshThumb: projectPath must be a non-empty string',
    );
    await expect(invoke('selection:copy', { projectPath: '/p', keys: 'a' })).rejects.toThrow(
      'selection:copy: keys must be an array',
    );
  });
});
