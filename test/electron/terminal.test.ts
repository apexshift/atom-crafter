// @vitest-environment node

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';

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
const { install: installTsLoader }: { install: () => void } = require('../loadElectronTs.cjs');

installTsLoader();
type IpcHandler = (event: unknown, payload: unknown) => Promise<unknown>;
const ipcHandlers = new Map<string, IpcHandler>();
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: IpcHandler) {
      ipcHandlers.set(channel, fn);
    },
    on() {},
  },
};

type FakePty = { cwd: string; resized: Array<[number, number]>; killed: boolean };
const spawned: FakePty[] = [];
const nodePtyStub = {
  spawn(_shell: string, _args: string[], options: { cwd: string }) {
    const pty: FakePty = { cwd: options.cwd, resized: [], killed: false };
    spawned.push(pty);
    return {
      process: 'zsh',
      onData() {},
      onExit() {},
      write() {},
      pause() {},
      resume() {},
      resize(cols: number, rows: number) {
        pty.resized.push([cols, rows]);
      },
      kill() {
        pty.killed = true;
      },
    };
  },
};
const realRequire = Module.prototype.require;
Module.prototype.require = function (this: unknown, id: string) {
  if (id === 'electron') return electronStub;
  if (id === 'node-pty') return nodePtyStub;
  return realRequire.call(this, id);
};

type TerminalModule = {
  registerTerminal: (bag: {
    send: (channel: string, payload?: unknown) => void;
    projectRoot: () => string | null;
    getWindow: () => null;
  }) => void;
  cleanupTerminal: () => void;
};
function isTerminalModule(value: unknown): value is TerminalModule {
  return typeof value === 'object' && value !== null && 'registerTerminal' in value && 'cleanupTerminal' in value;
}
function requireTerminal(): TerminalModule {
  const loaded: unknown = require('../../electron-main/preview/terminal.ts');
  if (!isTerminalModule(loaded)) throw new Error('expected terminal');
  return loaded;
}
const { registerTerminal, cleanupTerminal } = requireTerminal();

const temps: string[] = [];
function project(): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ac-terminal-')));
  temps.push(root);
  return root;
}

function channel(name: string): IpcHandler {
  const fn = ipcHandlers.get(name);
  if (!fn) throw new Error(`${name} was not registered`);
  return fn;
}

function setup(root: string | null): void {
  registerTerminal({ send: () => {}, projectRoot: () => root, getWindow: () => null });
}

afterEach(() => {
  cleanupTerminal();
  spawned.length = 0;
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('terminal channels', () => {
  test('start opens a shell inside the open project and tolerates a missing autoLaunch', async () => {
    const root = project();
    setup(root);
    const start = channel('terminal:start');
    expect(await start(null, { id: 't1', cwd: path.join(root, 'src'), autoLaunch: null })).toEqual({ ok: true, id: 't1' });
    expect(spawned.map((p) => p.cwd)).toEqual([path.join(root, 'src')]);
    expect(await start(null, { id: 't2', cwd: os.tmpdir() }), 'outside the project is refused').toEqual({
      ok: false,
      error: 'Terminal can only open inside the current project.',
    });
    expect(await start(null, { id: '', cwd: root }), 'an empty id is refused').toEqual({
      ok: false,
      error: 'Terminal can only open inside the current project.',
    });
  });

  test('resize and close reach the live pty and answer ok:false for an unknown id', async () => {
    const root = project();
    setup(root);
    await channel('terminal:start')(null, { id: 't1', cwd: root });
    const resize = channel('terminal:resize');
    const close = channel('terminal:close');
    expect(await resize(null, { id: 't1', cols: 120, rows: 40 })).toEqual({ ok: true });
    expect(spawned[0]?.resized).toEqual([[120, 40]]);
    expect(await resize(null, { id: 'nope', cols: 120, rows: 40 })).toEqual({ ok: false });
    expect(await close(null, { id: 't1' })).toEqual({ ok: true });
    expect(spawned[0]?.killed).toBe(true);
    expect(await close(null, { id: 't1' }), 'a second close finds nothing').toEqual({ ok: false });
  });

  test('clipboardImage writes the bytes it is sent and refuses an empty image', async () => {
    setup(null);
    const paste = channel('terminal:clipboardImage');
    const result = await paste(null, { bytes: new Uint8Array([1, 2, 3]), mime: 'image/jpeg' });
    if (typeof result !== 'object' || result === null || !('path' in result) || typeof result.path !== 'string') {
      throw new Error(`expected a path, got ${JSON.stringify(result)}`);
    }
    expect(result.path.endsWith('.jpg')).toBe(true);
    expect([...fs.readFileSync(result.path)]).toEqual([1, 2, 3]);
    fs.rmSync(result.path, { force: true });
    expect(await paste(null, { bytes: 'not bytes', mime: 'image/png' })).toEqual({ ok: false, error: 'empty image' });
  });

  test('a malformed payload rejects with the channel and the field', async () => {
    setup(project());
    await expect(channel('terminal:resize')(null, { id: 't1', cols: 'wide', rows: 40 })).rejects.toThrow(
      'terminal:resize: cols must be a finite number',
    );
    await expect(channel('terminal:start')(null, { cwd: '/' })).rejects.toThrow('terminal:start: id must be a string');
  });
});
