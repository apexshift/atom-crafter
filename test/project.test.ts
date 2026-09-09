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
const Module = require('module') as typeof import('module');

class FakeChild extends EventEmitter {
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  pid = 4242;
  kill = vi.fn();
}

const spawnCalls: { cmd: string; args: string[] }[] = [];
const spawnedChildren: FakeChild[] = [];
function fakeSpawn(cmd: string, args: string[] = []) {
  spawnCalls.push({ cmd, args });
  const proc = new FakeChild();
  spawnedChildren.push(proc);
  return proc;
}

const handlers: Record<string, (...args: any[]) => any> = {};
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: (...args: any[]) => any) {
      handlers[channel] = fn;
    },
    on() {},
  },
};

const realRequire = Module.prototype.require;
const realChildProcess = realRequire.call(module, 'child_process') as typeof import('child_process');
Module.prototype.require = function (id: string) {
  if (id === 'electron') return electronStub;
  // Real fs/execFile stay real (run.js's PATH probe needs them); only the
  // direct spawn this module makes for create/install is faked.
  if (id === 'child_process') return { ...realChildProcess, spawn: fakeSpawn };
  return realRequire.apply(this, arguments as any);
};
const {
  registerProject,
  cleanupProject,
  install,
} = require('../electron/project.js') as {
  registerProject: (bag: {
    send: (channel: string, payload?: unknown) => void;
    projectRoot: () => string | null;
    getWindow: () => null;
  }) => void;
  cleanupProject: () => void;
  install: () => Promise<{ ok: true }>;
};
Module.prototype.require = realRequire;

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-project-cap-'));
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
    expect(spawnedChildren[0].kill, 'the child is killed without waiting on it').toHaveBeenCalled();
    spawnedChildren[0].emit('exit', 1);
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
    expect(spawnedChildren[0].kill).toHaveBeenCalled();
    spawnedChildren[0].emit('exit', 1);
    await expect(promise).rejects.toThrow();
  });

  test('the host registers Project at ready, wires cleanup, and no longer creates/installs itself', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
    const projectSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'project.js'), 'utf8');
    expect(
      /registerProject\(\{ send, projectRoot, getWindow \}\)/.test(main),
      'the host registers Project at ready with the full bag'
    ).toBe(true);
    expect(/cleanupProject\(\)/.test(main), 'cleanupAll tears Project down').toBe(true);
    expect(!/ipcMain\.handle\('project:createAstro'/.test(main), 'createAstro moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('project:createStarter'/.test(main), 'createStarter moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('project:scaffold'/.test(main), 'scaffold moved off the host').toBe(true);
    expect(!/ipcMain\.handle\('project:install'/.test(main), 'project:install moved off the host').toBe(true);
    expect(/ipcMain\.handle\('project:hasNodeModules'/.test(main), 'hasNodeModules stays on the host').toBe(true);
    expect(/ipcMain\.handle\('project:scan'/.test(main), 'scan stays on the host').toBe(true);
    const devSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'dev.js'), 'utf8');
    expect(
      /require\('\.\/project'\)/.test(devSrc) && /await install\(\)/.test(devSrc),
      'Dev server lazy-requires Project and calls install() when astro is missing'
    ).toBe(true);
    expect(!/openProjectRoot\s*=/.test(projectSrc), 'Project never writes identity').toBe(true);
    expect(!/BrowserWindow/.test(projectSrc), 'Project does not construct a window').toBe(true);
    expect(
      !/ipcMain\.handle\('cms:/.test(projectSrc) &&
        !/ipcMain\.handle\('src:/.test(projectSrc) &&
        !/ipcMain\.handle\('component:/.test(projectSrc),
      'cms:*/src:*/component:* stay on the host'
    ).toBe(true);
  });
});
