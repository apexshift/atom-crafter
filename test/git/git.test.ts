// @vitest-environment node
// Git as a capability: register, preview checkouts, cleanup. The seam is the
// four exports plus a plain Host bag — ipcMain is stubbed so register does
// not throw, and is not the thing under test.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);
const Module: typeof import('module') = require('module');
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

// Strip types to CJS so `import { ipcMain } from 'electron'` becomes a require
// the stub below can intercept (the transpile hook in test/loadElectronTs.cjs).
installTsLoader();
type IpcHandler = (event: unknown, payload?: unknown) => Promise<unknown>;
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
Module.prototype.require = function (id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};
const {
  registerGit,
  cleanupGit,
  ensurePreviewWorktree,
  removePreviewWorktree,
}: {
  registerGit: (bag: {
    send: (channel: string, payload?: unknown) => void;
    projectRoot: () => string | null;
    getWindow: () => null;
  }) => void;
  cleanupGit: () => void;
  ensurePreviewWorktree: (ref: string) => Promise<string>;
  removePreviewWorktree: () => Promise<void>;
} = require('../../electron-main/git/git.ts');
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

const gitCmd = (cwd: string, args: string[]) =>
  new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile('git', args, { cwd }, (err, stdout, stderr) => {
      if (err) {
        reject(Object.assign(err, { stdout, stderr }));
      } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });

const sh = async (dir: string, ...args: string[]) => (await gitCmd(dir, args)).stdout.trim();

const write = (dir: string, rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), body);
};

const dirs: string[] = [];

async function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-git-cap-'));
  dirs.push(dir);
  await sh(dir, 'init', '-q', '-b', 'main', '.');
  await sh(dir, 'config', 'user.email', 'tim@example.com');
  await sh(dir, 'config', 'user.name', 'Tim Ricks');
  write(dir, 'src/pages/index.astro', 'version one\n');
  await sh(dir, 'add', '-A');
  await sh(dir, 'commit', '-qm', 'one');
  const first = await sh(dir, 'rev-parse', 'HEAD');
  return { dir, first };
}

function invoke(channel: string, payload?: unknown): Promise<unknown> {
  const fn = ipcHandlers.get(channel);
  if (!fn) throw new Error(`${channel} was not registered`);
  return fn(null, payload);
}

afterEach(async () => {
  cleanupGit();
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('git — history, branches, and preview checkouts, as a capability', { timeout: 120000 }, () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerGit(bag());
    expect(() => cleanupGit(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupGit(), 'and a second call is still safe').not.toThrow();
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupGit(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('ensurePreviewWorktree throws when nothing is open', async () => {
    registerGit(bag());
    await expect(ensurePreviewWorktree('HEAD'), 'a checkout is not invented for a closed session').rejects.toThrow();
  });

  test('removePreviewWorktree is harmless when there was never a checkout', async () => {
    registerGit(bag());
    await expect(removePreviewWorktree(), 'removing nothing does not throw').resolves.toBeUndefined();
    await expect(removePreviewWorktree(), 'and doing it twice is still fine').resolves.toBeUndefined();
  });

  test('ensurePreviewWorktree returns the absolute checkout path', async () => {
    const { dir, first } = await project();
    registerGit(bag({ projectRoot: () => dir }));
    const made = await ensurePreviewWorktree(first);
    expect(path.isAbsolute(made), ['the path is absolute', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(made.startsWith(dir), ['and lives inside the open project', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.existsSync(made), ['and the checkout is on disk', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('removePreviewWorktree is idempotent and remembers the path after identity is gone', async () => {
    const { dir, first } = await project();
    let root: string | null = dir;
    registerGit(bag({ projectRoot: () => root }));
    const made = await ensurePreviewWorktree(first);
    await removePreviewWorktree();
    expect(!fs.existsSync(made), ['the checkout is gone', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await expect(removePreviewWorktree(), 'removing it twice is harmless').resolves.toBeUndefined();

    const again = await ensurePreviewWorktree(first);
    root = null;
    await removePreviewWorktree();
    expect(!fs.existsSync(again), ['the remembered path is removed even with nothing open', again].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('cleanupGit force-removes a leftover checkout', async () => {
    const { dir, first } = await project();
    registerGit(bag({ projectRoot: () => dir }));
    const made = await ensurePreviewWorktree(first);
    cleanupGit();
    expect(!fs.existsSync(made), ['a leftover checkout does not survive teardown', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(() => cleanupGit(), 'and cleanup is still safe a second time').not.toThrow();
  });

  test('cleanupGit still force-removes after identity is gone', async () => {
    const { dir, first } = await project();
    let root: string | null = dir;
    registerGit(bag({ projectRoot: () => root }));
    const made = await ensurePreviewWorktree(first);
    root = null;
    cleanupGit();
    expect(!fs.existsSync(made), ['the remembered path is removed even with nothing open', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('git:checkout rejects a branch that is not a string', async () => {
    const { dir } = await project();
    registerGit(bag({ projectRoot: () => dir }));
    await expect(invoke('git:checkout', { projectPath: dir, branch: 42 })).rejects.toThrow('git:checkout: branch must be a string');
    expect(await sh(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), 'nothing was switched').toBe('main');
  });

  test('the payloads the renderer sends still drive the repo', async () => {
    const { dir, first } = await project();
    registerGit(bag({ projectRoot: () => dir }));
    expect(await invoke('git:info', dir)).toMatchObject({ isRepo: true, branch: 'main', trunk: 'main', dirty: false });
    expect(await invoke('git:ghStatus')).toHaveProperty('installed');

    expect(await invoke('git:checkout', { projectPath: dir, branch: 'feature', create: true })).toMatchObject({ ok: true, from: 'main' });
    write(dir, 'src/pages/about.astro', 'about\n');
    expect(await invoke('git:status', { projectPath: dir })).toEqual([expect.objectContaining({ path: 'src/pages/about.astro' })]);
    expect(await invoke('git:commit', { projectPath: dir, message: 'about', paths: undefined })).toEqual({ ok: true, files: null });
    const log = await invoke('git:log', { projectPath: dir, limit: 1, skip: 0, withFiles: true });
    expect(log).toMatchObject({ commits: [{ subject: 'about', files: [expect.objectContaining({ path: 'src/pages/about.astro' })] }], atEnd: false });

    write(dir, 'src/pages/index.astro', 'unsaved\n');
    expect(await invoke('git:checkout', { projectPath: dir, branch: 'main', parkFirst: true })).toMatchObject({ ok: true, parkedFrom: 'feature' });
    expect(fs.readFileSync(path.join(dir, 'src/pages/index.astro'), 'utf8'), 'the unsaved work stayed on feature').toBe('version one\n');
    expect(await invoke('git:merge', { projectPath: dir, branch: 'feature' })).toMatchObject({ ok: true, into: 'main', changed: true });
    expect(await invoke('git:deleteBranch', { projectPath: dir, branch: 'feature' })).toEqual({ ok: true });

    expect(await invoke('git:restoreFile', { projectPath: dir, ref: first, path: 'src/pages/about.astro' })).toMatchObject({ ok: false, missing: true });
    expect(await invoke('git:restoreProject', { projectPath: dir, ref: first })).toEqual({ ok: true, parked: false });
    expect(fs.existsSync(path.join(dir, 'src/pages/about.astro')), 'the project is back at the first commit').toBe(false);
    expect(await invoke('git:park', { projectPath: dir })).toEqual({ ok: true, parked: true, branch: 'main' });
    expect(await invoke('git:unpark', { projectPath: dir })).toEqual({ restored: true });
    expect(await invoke('git:worktrees', { projectPath: dir })).toEqual([expect.objectContaining({ branch: 'main' })]);
  });

  test.each([
    ['ignores', 'sites/\n'],
    ['tracks', ''],
  ])('a project folder that a parent repository %s has no repository of its own', async (_, ignore) => {
    const { dir: parent } = await project();
    write(parent, '.gitignore', ignore);
    await sh(parent, 'add', '-A');
    await sh(parent, 'commit', '-qm', 'ignore');
    const parentHead = await sh(parent, 'rev-parse', 'HEAD');
    const dir = path.join(parent, 'sites', 'blog');
    write(dir, 'src/pages/index.astro', 'site\n');
    registerGit(bag({ projectRoot: () => dir }));

    expect(await invoke('git:info', dir)).toEqual({ isRepo: false });
    await expect(invoke('git:commit', { projectPath: dir, message: 'site' })).rejects.toThrow();
    expect(await sh(parent, 'rev-parse', 'HEAD'), 'nothing was committed to the parent').toBe(parentHead);
    expect(await sh(parent, 'status', '--porcelain', '--', 'sites'), 'nothing was staged in the parent').toBe(ignore ? '' : '?? sites/');

    expect(await invoke('git:init')).toEqual({ ok: true });
    expect(await invoke('git:info', dir)).toMatchObject({ isRepo: true, head: null });
  });

  test('the host registers it, and Git stays off preview servers and identity', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const gitSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'git', 'git.ts'), 'utf8');
    expect(/registerGit\(\{ send, projectRoot, getWindow \}\)/.test(main), ['the host registers Git at ready with the full bag', 'Git is still inlined in the host'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/cleanupGit\(\)/.test(main), ['and tears leftover checkouts down through cleanupAll', 'the host still removes worktrees itself'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/async function git\(/.test(main), ['there is no host git() wrapper', 'the host still wraps git'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const devSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'preview', 'dev.ts'), 'utf8');
    expect(!/ipcMain\.handle\('preview:atCommit'/.test(main), 'preview Astro spawn moved off the host onto Dev server').toBe(true);
    expect(/ensurePreviewWorktree\(ref\)/.test(devSrc), ['Dev server asks Git for the preview checkout', 'preview servers did not move onto Dev'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/ipcMain\.handle\('preview:/.test(gitSrc) && !/ipcMain\.handle\('shell:openExternal'/.test(gitSrc), ['Git does not bind preview:* or shell:openExternal', gitSrc.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/openProjectRoot\s*=/.test(gitSrc), 'Git never writes identity').toBe(true);
    expect(!/markSelfWrite/.test(gitSrc) && !/send\('.*:changed'/.test(gitSrc), ['Git does not stamp writes or send *:changed', 'a git operation looked like an in-app write'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/BrowserWindow/.test(gitSrc), 'Git does not construct a window').toBe(true);
    expect(/if \(!projectPath\) return \{ isRepo: false/.test(gitSrc), 'git:info has a closed shape when nothing is open').toBe(true);
    expect(/from '\.\.\/preview\/run\.ts'/.test(gitSrc) && /run\('gh'/.test(gitSrc) && /run\('git'/.test(gitSrc), ['Git calls host run for git and gh', 'Git spawned git itself'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
