// @vitest-environment node
// Dev server as a capability: register, cleanup, and the two siblings
// (injectedRoutes, trailingSlash). The seam is the four exports plus a plain
// Host bag — ipcMain is stubbed so register does not throw, and canvas/preview
// spawning (real Astro, real network) is not driven through captured handlers.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);
function requireModule() {
  const _m = require('module');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as typeof import('module');
}
const Module = requireModule();
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

const handlers: Record<string, (...args: unknown[]) => unknown> = {};
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: (...args: unknown[]) => unknown) {
      handlers[channel] = fn;
    },
    on() {},
  },
};
// Dev pulls git/git.ts (ESM); strip types to CJS so the electron stub below
// can intercept `import { ipcMain } from 'electron'`.
installTsLoader();
const realRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};
type DevRoute = { pattern: string; route: string; origin: string; entrypoint: string; params: string[] };
function requireDev() {
  const _m = require('../../electron-main/preview/dev.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    registerDev: (bag: {
      send: (channel: string, payload?: unknown) => void;
      projectRoot: () => string | null;
      getWindow: () => null;
    }) => void;
    cleanupDev: () => void;
    injectedRoutes: () => DevRoute[];
    trailingSlash: () => string;
  };
}
const {
  registerDev,
  cleanupDev,
  injectedRoutes,
  trailingSlash,
} = requireDev();
Module.prototype.require = realRequire;
restoreTsLoader();

function bag(overrides: Partial<{
  send: (channel: string, payload?: unknown) => void;
  projectRoot: () => string | null;
  getWindow: () => null;
}> = {}) {
  return {
    send: overrides.send || (() => {}),
    projectRoot: overrides.projectRoot || (() => null),
    getWindow: overrides.getWindow || (() => null),
  };
}

function invoke(channel: string, raw?: unknown): unknown {
  const fn = handlers[channel];
  if (!fn) throw new Error(`${channel} was not registered`);
  return fn(null, raw);
}

const dirs: string[] = [];
function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-dev-cap-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  cleanupDev();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('dev server — canvas and history preview, as a capability', () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerDev(bag());
    expect(() => cleanupDev(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupDev(), 'and a second call is still safe').not.toThrow();
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupDev(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('injectedRoutes() throws when nothing is open', () => {
    registerDev(bag());
    expect(() => injectedRoutes(), 'no routes to report for a closed session').toThrow();
  });

  test('trailingSlash() throws when nothing is open', () => {
    registerDev(bag());
    expect(() => trailingSlash(), 'no config to read for a closed session').toThrow();
  });

  test('injectedRoutes() reads what the last dev server wrote, and none is none', () => {
    const dir = tmpDir();
    registerDev(bag({ projectRoot: () => dir }));
    expect(injectedRoutes(), 'a project that has never run a dev server has no injected routes').toEqual([]);
    const cacheDir = path.join(dir, 'node_modules', '.atom');
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(
      path.join(cacheDir, 'routes.json'),
      JSON.stringify([{ pattern: '/from-a-package', origin: 'external', entrypoint: 'node_modules/thing/src/p.astro', params: [] }])
    );
    expect(injectedRoutes().map((r) => r.route)).toEqual(['/from-a-package']);
  }, 20000);

  test('trailingSlash() reads the project config when no server of ours has run', () => {
    const dir = tmpDir();
    registerDev(bag({ projectRoot: () => dir }));
    expect(trailingSlash(), 'no config and no server: Astro\'s own default').toBe('ignore');
    fs.writeFileSync(path.join(dir, 'astro.config.mjs'), "export default { trailingSlash: 'always' };\n");
    expect(trailingSlash(), 'the config is read when nothing of ours has resolved it').toBe('always');
  });

  test('dev:stop is a no-op without identity', async () => {
    registerDev(bag());
    await expect(invoke('dev:stop'), 'stopping nothing does not throw').resolves.toEqual({ ok: true });
  });

  test('dev:probe runs without identity — URL-only', async () => {
    registerDev(bag());
    const result = await invoke('dev:probe', 'http://127.0.0.1:1');
    expect(result, 'a server that is not there just reads as not ok').toEqual({ ok: false, status: 0 });
  });

  test('dev:start, dev:diagnose, preview:atCommit throw without identity', async () => {
    registerDev(bag());
    await expect(invoke('dev:start', '/p'), 'no project to start a canvas for').rejects.toThrow('No project is open.');
    await expect(invoke('dev:diagnose', '/p'), 'no project to diagnose').rejects.toThrow('No project is open.');
    await expect(invoke('preview:atCommit', { ref: 'HEAD' }), 'no project to check out from').rejects.toThrow('No project is open.');
    await expect(invoke('project:injectedRoutes', { projectPath: '/p' }), 'no project to list injected routes for').rejects.toThrow('No project is open.');
  });

  test('dev:start and dev:diagnose take the bare project path the renderer sends, or nothing', async () => {
    registerDev(bag());
    await expect(invoke('dev:start'), 'no payload reaches the open-project check').rejects.toThrow('No project is open.');
    await expect(invoke('dev:diagnose', 42), 'a non-string path is refused').rejects.toThrow('dev:diagnose: projectPath must be a string');
  });

  test('dev:probe refuses a url that is not a string', async () => {
    registerDev(bag());
    await expect(invoke('dev:probe', 42)).rejects.toThrow('dev:probe: url must be a string');
  });

  test('preview:atCommit refuses a payload that is not an object, and coerces ref as before', async () => {
    registerDev(bag());
    await expect(invoke('preview:atCommit', 'HEAD')).rejects.toThrow('preview:atCommit: payload must be an object');
    await expect(invoke('preview:atCommit', { ref: 7 }), 'a numeric ref still reaches the open-project check').rejects.toThrow('No project is open.');
  });

  test('preview:stop and project:injectedRoutes refuse a project path that is not a string', async () => {
    registerDev(bag());
    await expect(invoke('preview:stop', { projectPath: 42 })).rejects.toThrow('preview:stop: projectPath must be a string');
    await expect(invoke('project:injectedRoutes', { projectPath: 42 })).rejects.toThrow('project:injectedRoutes: projectPath must be a string');
  });

  test('register binds every dev, preview and injected-routes channel', () => {
    registerDev(bag());
    for (const channel of ['dev:start', 'dev:stop', 'dev:probe', 'dev:diagnose', 'preview:atCommit', 'preview:stop', 'project:injectedRoutes']) {
      expect(typeof handlers[channel], `Dev binds ${channel}`).toBe('function');
    }
  });

  test('the host registers Dev at ready, wires cleanup, and never inspects the canvas slot', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const devSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'preview', 'dev.ts'), 'utf8');
    expect(/registerDev\(\{ send, projectRoot, getWindow \}\)/.test(main), ['the host registers Dev at ready with the full bag', 'Dev is still inlined in the host'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/cleanupDev\(\)/.test(main), 'cleanupAll tears Dev down').toBe(true);
    expect(!/\bdevServer\b/.test(main), ['the host never inspects the canvas slot', 'devServer is still referenced on the host'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const channel of ['dev:start', 'dev:stop', 'dev:probe', 'dev:diagnose', 'preview:atCommit', 'preview:stop', 'project:injectedRoutes']) {
      expect(!new RegExp(`ipcMain\\.handle\\('${channel}'`).test(main), [`${channel} moved off the host`, main.match(new RegExp(`ipcMain\\.handle\\('${channel}'.{0,40}`))?.[0]].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(!/ipcMain\.handle\('page:dynamicPaths'/.test(devSrc), 'Dev does not bind page:dynamicPaths').toBe(true);
    expect(!/markSelfWrite/.test(devSrc), 'Dev does not stamp writes — .atom is not a watch root').toBe(true);
    expect(
      /from '\.\.\/project\/nodeBin\.ts'/.test(devSrc) && /resolveNodeBin/.test(devSrc) && /nodeCliCommand/.test(devSrc),
      'Dev imports the host PATH surface rather than patching PATH itself'
    ).toBe(true);
    expect(
      /from '\.\.\/git\/git\.ts'/.test(devSrc) && /ensurePreviewWorktree/.test(devSrc) && /removePreviewWorktree/.test(devSrc),
      'Dev calls Git worktree siblings'
    ).toBe(true);
    expect(!/BrowserWindow/.test(devSrc), 'Dev does not construct a window').toBe(true);
    const cleanupAt = devSrc.indexOf('function cleanupDev');
    const cleanupBody = cleanupAt === -1 ? '' : devSrc.slice(cleanupAt);
    expect(!/removePreviewWorktree/.test(cleanupBody), 'cleanupDev does not remove the preview worktree — Git force-removes leftovers').toBe(true);
    expect(/stopDevServer\(\)/.test(cleanupBody) && /stopPreview\(\)/.test(cleanupBody), 'cleanupDev stops the canvas and kills preview').toBe(true);
  });
});
