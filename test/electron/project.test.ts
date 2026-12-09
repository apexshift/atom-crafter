// @vitest-environment node
// Project on disk as a capability: register, cleanup, create/install
// concurrency, and install(). The seam is the three exports plus a plain
// Host bag — ipcMain and child_process's spawn are stubbed so register does
// not throw and create/install children are driven by hand rather than by
// a real npm.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test, vi } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);

function requireModule(): typeof import('module') {
  const m = require('module');
  if (typeof m !== 'function' && typeof m !== 'object') throw new Error('module must be a function or object');
  if (m === null) throw new Error('module must be non-null');
  return m as typeof import('module');
}

const Module = requireModule();
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

// project.ts pulls converted `.ts` siblings that `import` from 'electron';
// strip them to CJS so the stub below can intercept (the transpile hook in test/loadElectronTs.cjs).
installTsLoader();

class FakeChild extends EventEmitter {
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  pid = 4242;
  kill = vi.fn();
}

function childWasKilled(proc: FakeChild): boolean {
  if (process.platform === 'win32') {
    return spawnCalls.some((call) => call.cmd === 'taskkill' && call.args.includes(String(proc.pid)));
  }
  return proc.kill.mock.calls.length > 0;
}

const spawnCalls: { cmd: string; args: string[] }[] = [];
const spawnedChildren: FakeChild[] = [];
function fakeSpawn(cmd: string, args: string[] = []) {
  spawnCalls.push({ cmd, args });
  const proc = new FakeChild();
  spawnedChildren.push(proc);
  return proc;
}

const handlers: Record<string, (...args: unknown[]) => unknown> = {};
function mustHandle(channel: string): (...args: unknown[]) => unknown {
  const fn = handlers[channel];
  if (!fn) throw new Error(`${channel} was not registered`);
  return fn;
}
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: (...args: unknown[]) => unknown) {
      handlers[channel] = fn;
    },
    on() {},
  },
};

const realRequire = Module.prototype.require;

function requireChildProcess(): typeof import('child_process') {
  const m = realRequire.call(module, 'child_process');
  if (typeof m !== 'object') throw new Error('child_process must be an object');
  if (m === null) throw new Error('child_process must be non-null');
  return m as typeof import('child_process');
}

const realChildProcess = requireChildProcess();
Module.prototype.require = function (this: NodeRequire, id: string) {
  if (id === 'electron') return electronStub;
  // Only the create/install spawn is faked. Stub ensureToolPath too — a real
  // interactive login-shell PATH probe (≤5s) races Vitest's default timeout.
  // Intercept both `child_process` and `node:child_process`.
  if (id === 'child_process' || id === 'node:child_process') {
    return { ...realChildProcess, spawn: fakeSpawn };
  }
  if (id === './run.ts' || id.endsWith('/run.ts') || id.endsWith('/run.js')) {
    const real = realRequire.call(this, id);
    return { ...(typeof real === 'object' && real !== null ? real : {}), ensureToolPath() {} };
  }
  return realRequire.call(this, id);
};
type ProjectBag = {
  send: (channel: string, payload?: unknown) => void;
  projectRoot: () => string | null;
  getWindow: () => null;
};
type ProjectModule = {
  registerProject: (bag: ProjectBag) => void;
  cleanupProject: () => void;
  install: () => Promise<{ ok: true }>;
};

function requireProject(): ProjectModule {
  const m = require('../../electron-main/project/project.ts');
  if (typeof m !== 'object') throw new Error('project module must be an object');
  if (m === null) throw new Error('project module must be non-null');
  return m as ProjectModule;
}

const { registerProject, cleanupProject, install } = requireProject();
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

const dirs: string[] = [];
function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-project-cap-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  cleanupProject();
  spawnCalls.length = 0;
  spawnedChildren.length = 0;
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('project on disk — create/install, as a capability', () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerProject(bag());
    expect(() => cleanupProject(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupProject(), 'and a second call is still safe').not.toThrow();
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupProject(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('install() throws when nothing is open', async () => {
    registerProject(bag());
    await expect(install(), 'install cannot run without an open project').rejects.toThrow();
  });

  test('cleanup does not consult projectRoot() — a leftover create/install child for a closed project still dies', () => {
    registerProject(
      bag({
        projectRoot: () => {
          throw new Error('projectRoot() must not be read by cleanup');
        },
      })
    );
    expect(() => cleanupProject()).not.toThrow();
  });

  test('project:createAstro runs with identity null, streams create:log, and never touches projectRoot()', async () => {
    const dir = tmpDir();
    const sent: string[] = [];
    registerProject(
      bag({
        send: (channel) => sent.push(channel),
        projectRoot: () => {
          throw new Error('projectRoot() must not be consulted by create');
        },
      })
    );
    const promise = handlers['project:createAstro'](null, { dir, install: false });
    expect(spawnCalls.length, 'npm create was spawned').toBe(1);
    expect(sent).toContain('create:log');
    fs.writeFileSync(path.join(dir, 'package.json'), '{}');
    spawnedChildren[0].emit('exit', 0);
    await expect(promise).resolves.toMatchObject({ ok: true, installed: false });
  });

  test('a second create while one is running throws, and does not touch the folder', async () => {
    const dir = tmpDir();
    registerProject(bag());
    const first = handlers['project:createAstro'](null, { dir, install: false });
    await expect(
      handlers['project:scaffold'](null, { dir: tmpDir(), name: 'x' }),
      'a create already running blocks a second one'
    ).rejects.toThrow(/already being created/);
    fs.writeFileSync(path.join(dir, 'package.json'), '{}');
    spawnedChildren[0].emit('exit', 0);
    await first;
  });

  test('cleanupProject kills an in-flight create child', async () => {
    const dir = tmpDir();
    registerProject(bag());
    const promise = handlers['project:createAstro'](null, { dir, install: false });
    cleanupProject();
    const child = spawnedChildren[0];
    if (!child) throw new Error('no child was spawned');
    expect(childWasKilled(child), 'the child is killed without waiting on it').toBe(true);
    child.emit('exit', 1);
    await expect(promise).rejects.toThrow();
  });

  test('install() waits on an already-running install rather than spawning a second one', async () => {
    const dir = tmpDir();
    registerProject(bag({ projectRoot: () => dir }));
    const first = install();
    expect(spawnCalls.length, 'the first call spawns the install').toBe(1);
    const second = install();
    expect(spawnCalls.length, 'the second call shares the same child instead of racing it').toBe(1);
    spawnedChildren[0].emit('exit', 0);
    await expect(first).resolves.toEqual({ ok: true });
    await expect(second).resolves.toEqual({ ok: true });
  });

  test('cleanupProject kills an in-flight install child', async () => {
    const dir = tmpDir();
    registerProject(bag({ projectRoot: () => dir }));
    const promise = install();
    cleanupProject();
    const child = spawnedChildren[0];
    if (!child) throw new Error('no child was spawned');
    expect(childWasKilled(child), 'the install child is killed without waiting on it').toBe(true);
    child.emit('exit', 1);
    await expect(promise).rejects.toThrow();
  });

  test('the host registers Project at ready, wires cleanup, and no longer creates/installs itself', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const projectSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'project', 'project.ts'), 'utf8');
    expect(
      /registerProject\(\{ send, projectRoot, getWindow \}\)/.test(main),
      'the host registers Project at ready with the full bag'
    ).toBe(true);
    expect(/cleanupProject\(\)/.test(main), 'cleanupAll tears Project down').toBe(true);
    expect(!/ipcMain\.handle\('project:createAstro'/.test(main), 'createAstro moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('project:createStarter'/.test(main), 'createStarter moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('project:scaffold'/.test(main), 'scaffold moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('project:install'/.test(main), 'project:install moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('project:hasNodeModules'/.test(main), 'hasNodeModules moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('project:scan'/.test(main), 'scan moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('cms:/.test(main), 'cms:* moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('src:/.test(main), 'src:* moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('component:/.test(main), 'component:* moved off the host').toBe(true);
    const devSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'preview', 'dev.ts'), 'utf8');
    expect(
      /require\(`\.\.\/project\/project\$\{MODULE_EXT\}`\)/.test(devSrc) && /await projectMod\.install\(\)/.test(devSrc),
      'Dev server lazy-requires Project and calls install() when astro is missing'
    ).toBe(true);
    expect(!/openProjectRoot\s*=/.test(projectSrc), 'Project never writes identity').toBe(true);
    expect(!/BrowserWindow/.test(projectSrc), 'Project does not construct a window').toBe(true);
    for (const channel of ['project:scan', 'cms:list', 'src:writeText', 'component:create']) delete handlers[channel];
    registerProject(bag());
    expect(
      ['project:scan', 'cms:list', 'src:writeText', 'component:create'].filter((channel) => !handlers[channel]),
      'scan/cms/src/component now bind on Project'
    ).toEqual([]);
  });

  test('scan/cms/src/component ignore renderer projectPath and throw without identity', async () => {
    registerProject(bag());
    const elsewhere = '/somewhere/else';
    const payloads: Record<string, unknown> = {
      'project:hasNodeModules': elsewhere,
      'project:scan': elsewhere,
      'project:classes': elsewhere,
      'project:markupClasses': elsewhere,
      'cms:list': elsewhere,
      'cms:meta': elsewhere,
      'cms:read': { projectPath: elsewhere, rel: 'x.json' },
      'src:writeText': { projectPath: elsewhere, rel: 'x', text: 'x' },
      'component:usage': { projectPath: elsewhere, name: 'X' },
    };
    for (const [channel, payload] of Object.entries(payloads)) {
      await expect(mustHandle(channel)(null, payload), `${channel} throws when nothing is open`).rejects.toThrow(
        'No project is open.'
      );
    }
  });

  test('a malformed payload is rejected with the channel and the field', async () => {
    const dir = tmpDir();
    registerProject(bag({ projectRoot: () => dir }));
    await expect(mustHandle('src:writeText')(null, { rel: 'src/a.txt', text: 5 })).rejects.toThrow(
      'src:writeText: text must be a string'
    );
    await expect(mustHandle('project:scaffold')(null, { dir: 5, name: 'x' })).rejects.toThrow(
      'project:scaffold: dir must be a string'
    );
    await expect(mustHandle('project:scan')(null, { projectPath: dir })).rejects.toThrow(
      'project:scan: projectPath must be a string'
    );
    expect(fs.existsSync(path.join(dir, 'src', 'a.txt')), 'nothing was written').toBe(false);
    expect(spawnCalls, 'nothing was spawned').toEqual([]);
  });

  test('payloads the handlers coerced are still accepted', async () => {
    const dir = tmpDir();
    fs.mkdirSync(path.join(dir, 'src'));
    registerProject(bag({ projectRoot: () => dir }));
    await expect(mustHandle('project:resolveImport')(null, undefined)).resolves.toEqual({ path: null });
    await expect(mustHandle('src:readSymbol')(null, { spec: './x' })).resolves.toEqual({ ok: false });
    await expect(mustHandle('src:resolvePath')(null, null)).resolves.toEqual({ ok: false });
    await expect(mustHandle('cms:create')(null, { name: ' Clients.json ' })).resolves.toEqual({
      rel: 'data/clients.json',
    });
    expect(fs.readFileSync(path.join(dir, 'src', 'data', 'clients.json'), 'utf8')).toBe('[]\n');
  });

  test('src:mkdir through a shortcut does not create the outside folder', async () => {
    const dir = tmpDir();
    const outside = tmpDir();
    fs.mkdirSync(path.join(dir, 'src'));
    fs.symlinkSync(outside, path.join(dir, 'src', 'escape'));
    registerProject(bag({ projectRoot: () => dir }));

    await expect(mustHandle('src:mkdir')(null, { rel: 'src/escape/made' })).rejects.toThrow(/outside the project/);

    expect(fs.existsSync(path.join(outside, 'made'))).toBe(false);
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  test('src:writeText and src:rename through a shortcut leave the outside folder empty', async () => {
    const dir = tmpDir();
    const outside = tmpDir();
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src', 'a.txt'), 'a');
    fs.symlinkSync(outside, path.join(dir, 'src', 'escape'));
    registerProject(bag({ projectRoot: () => dir }));

    await expect(
      mustHandle('src:writeText')(null, { rel: 'src/escape/nested/note.txt', text: 'x' }),
    ).rejects.toThrow(/outside the project/);
    await expect(
      mustHandle('src:rename')(null, { fromRel: 'src/a.txt', toRel: 'src/escape/nested/b.txt' }),
    ).rejects.toThrow(/outside the project/);

    expect(fs.existsSync(path.join(outside, 'nested'))).toBe(false);
    expect(fs.readdirSync(outside)).toEqual([]);
    expect(fs.readFileSync(path.join(dir, 'src', 'a.txt'), 'utf8')).toBe('a');
  });

  test('project:scan calls Pages routeForPage() and Dev trailingSlash() by lazy require, not the renderer path', async () => {
    const dir = tmpDir();
    fs.mkdirSync(path.join(dir, 'src', 'pages'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'pages', 'index.astro'), '<h1>Hi</h1>');

    // Pages and Dev both require('electron') at module scope, which isn't
    // available under plain Node — so the fakes are injected straight into
    // the module cache rather than loading the real files.
    const pagesPath = require.resolve(path.join(__dirname, '..', '..', 'electron-main', 'parse', 'pages.ts'));
    const devPath = require.resolve(path.join(__dirname, '..', '..', 'electron-main', 'preview', 'dev.ts'));
    const calls: string[] = [];
    function fakeNodeModule(id: string, exports: NodeModule['exports']): NodeModule {
      const mod: NodeModule = {
        id,
        filename: id,
        loaded: true,
        exports,
        parent: null,
        children: [],
        paths: [],
        require: createRequire(id),
        isPreloading: false,
        path: path.dirname(id),
      };
      return mod;
    }
    require.cache[pagesPath] = fakeNodeModule(pagesPath, {
      routeForPage: (_p: string) => {
        calls.push('pages');
        return '/fake-route';
      },
    });
    require.cache[devPath] = fakeNodeModule(devPath, {
      trailingSlash: () => {
        calls.push('dev');
        return 'never';
      },
    });
    try {
      registerProject(bag({ projectRoot: () => dir }));
      const rawResult = await handlers['project:scan'](null, '/a-different-path-entirely');
      if (typeof rawResult !== 'object') throw new Error('expected scan result object');
      if (rawResult === null) throw new Error('expected non-null scan result');
      const result = rawResult as { pages: unknown[]; trailingSlash: unknown };
      expect(result.pages).toEqual([expect.objectContaining({ name: 'index.astro', route: '/fake-route' })]);
      expect(result.trailingSlash).toBe('never');
      expect(calls).toEqual(['pages', 'dev']);
    } finally {
      delete require.cache[pagesPath];
      delete require.cache[devPath];
    }
  });
});
