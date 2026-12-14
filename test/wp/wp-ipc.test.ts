// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import { isLayered } from '../../electron-renderer/features/style-panel/lib/css-layers.ts';
import { globalStyle } from '../helpers/layoutStyle.ts';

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
type IpcHandler = (event: unknown, payload: unknown) => Promise<unknown>;
const ipcHandlers = new Map<string, IpcHandler>();
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: IpcHandler) {
      ipcHandlers.set(channel, fn);
    },
  },
};
const realRequire = Module.prototype.require;
Module.prototype.require = function (this: unknown, id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};

type WpModule = {
  registerWp: (bag: { send: (channel: string, payload?: unknown) => void; projectRoot: () => string | null }) => void;
  cleanupWp: () => void;
};
function isWpModule(value: unknown): value is WpModule {
  return typeof value === 'object' && value !== null && 'registerWp' in value && 'cleanupWp' in value;
}
function requireWp(): WpModule {
  const loaded: unknown = require('../../electron-main/wp/wp.ts');
  if (!isWpModule(loaded)) throw new Error('expected wp');
  return loaded;
}
const { registerWp, cleanupWp } = requireWp();

Module.prototype.require = realRequire;
restoreTsLoader();

const temps: string[] = [];

function makeRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-wp-ipc-'));
  temps.push(root);
  return root;
}

function register(root: string | null): void {
  registerWp({ send: () => {}, projectRoot: () => root });
}

function call(channel: string, payload?: unknown): Promise<unknown> {
  const fn = ipcHandlers.get(channel);
  if (!fn) throw new Error(`${channel} was not registered`);
  return fn(null, payload);
}

afterEach(() => {
  cleanupWp();
  ipcHandlers.clear();
  vi.unstubAllGlobals();
});

afterAll(() => {
  for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
});

describe('wp IPC channels parse their payloads', () => {
  test('every wp channel registers through handle()', () => {
    register(null);
    expect([...ipcHandlers.keys()].sort()).toEqual([
      'wordpress:collections',
      'wordpress:disable',
      'wordpress:enable',
      'wordpress:inferSchema',
      'wordpress:remove',
      'wordpress:save',
      'wordpress:saveSchema',
      'wordpress:scaffoldProject',
      'wordpress:sync',
      'wordpress:test',
      'wp:init',
      'wp:readSources',
    ]);
  });

  test('a malformed payload rejects with the channel and the field', async () => {
    register(makeRoot());
    await expect(call('wordpress:disable', { id: 42 })).rejects.toThrow('wordpress:disable: id must be a string');
    await expect(call('wordpress:test', 'https://example.com')).rejects.toThrow('wordpress:test: payload must be an object');
    await expect(call('wordpress:collections', { sourceId: '', restBase: 'posts' }))
      .rejects.toThrow('wordpress:collections: sourceId must be a non-empty string');
    await expect(call('wordpress:saveSchema', { sourceId: 's', restBase: 'posts', schema: {} }))
      .rejects.toThrow('wordpress:saveSchema: schema must be an object with a string inferredAt');
  });

  test('readSources ignores whatever payload arrives and reads the open project', async () => {
    register(makeRoot());
    expect(await call('wp:readSources', { anything: true })).toEqual({ version: 1, sources: [] });
  });

  test('init with no project open is false', async () => {
    register(null);
    expect(await call('wp:init')).toBe(false);
  });

  test('save keeps the loose fields it always tolerated', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const root = makeRoot();
    register(root);
    const result = await call('wordpress:save', {
      id: '',
      url: 'https://example.com',
      label: 7,
      contentTypes: [{ restBase: 'posts', label: 'Posts' }, 'junk'],
    });
    expect(result).toEqual({ ok: true });
    const sources = await call('wp:readSources');
    expect(sources).toMatchObject({
      sources: [{ url: 'https://example.com', label: 'https://example.com', contentTypes: [{ restBase: 'posts', label: 'Posts' }] }],
    });
  });

  test('scaffoldProject keeps its own messages for a blank name or a missing folder', async () => {
    register(null);
    const base = { parentPath: makeRoot(), url: 'https://example.com', contentTypes: [] };
    await expect(call('wordpress:scaffoldProject', { ...base, name: '   ' })).rejects.toThrow(/^Give the site a name\.$/);
    await expect(call('wordpress:scaffoldProject', { ...base, name: 'site', parentPath: path.join(base.parentPath, 'nope') }))
      .rejects.toThrow(/^Choose where the site should go first\.$/);
  });

  test('a WordPress project starts with cascade layers', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    register(null);
    const parentPath = makeRoot();
    const dir = path.join(parentPath, 'site');
    const result = await call('wordpress:scaffoldProject', { name: 'site', parentPath, url: 'https://example.com', contentTypes: [] });
    expect(result).toEqual({ ok: true, projectPath: dir });
    expect(isLayered(globalStyle(fs.readFileSync(path.join(dir, 'src/layouts/BaseLayout.astro'), 'utf8')))).toBe(true);
    const meta = JSON.parse(fs.readFileSync(path.join(dir, '.atomcrafter/project.json'), 'utf8'));
    expect(meta).toEqual({ version: 1, starter: 'wordpress-headless', designSystem: false, cssLayers: 1 });
  });
});
