// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire, Module } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require(path.join(here, '..', 'loadElectronTs.cjs'));

const handlers: Record<string, (event: null, payload?: unknown) => Promise<unknown>> = {};

installTsLoader();
const realRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  if (id === 'electron') {
    return {
      ipcMain: {
        handle(channel: string, fn: (event: null, payload?: unknown) => Promise<unknown>) {
          handlers[channel] = fn;
        },
      },
      dialog: {},
      shell: {},
    };
  }
  if (/(?:^|\/)watch\.(?:ts|js)$/.test(id)) return { markSelfWrite() {} };
  return realRequire.call(this, id);
};

function isAssets(value: unknown): value is {
  registerAssets: (bag: {
    send: () => void;
    projectRoot: () => string;
    getWindow: () => null;
  }) => void;
  cleanupAssets: () => void;
} {
  return typeof value === 'object' && value !== null && 'registerAssets' in value && 'cleanupAssets' in value;
}

function requireAssets() {
  const loaded: unknown = require('../../electron/assets/assets.ts');
  if (!isAssets(loaded)) throw new Error('expected assets');
  return loaded;
}

const { registerAssets, cleanupAssets } = requireAssets();
Module.prototype.require = realRequire;
restoreTsLoader();

const dirs: string[] = [];

function makeProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-write-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'public'));
  registerAssets({
    send: () => {},
    projectRoot: () => dir,
    getWindow: () => null,
  });
  return dir;
}

async function call(channel: string, payload?: unknown) {
  const fn = handlers[channel];
  if (!fn) throw new Error(`No handler for ${channel}`);
  return fn(null, payload);
}

afterEach(() => {
  cleanupAssets();
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
  dirs.length = 0;
});

test('writeText, move, and rename keep the file bytes', async () => {
  const project = makeProject();
  const text = '<svg id="mark"></svg>\n';
  await call('assets:writeText', { rel: 'public/mark.svg', text });
  expect(fs.readFileSync(path.join(project, 'public/mark.svg'), 'utf8')).toBe(text);

  await call('assets:move', { fromRel: 'public/mark.svg', toDirRel: 'public/icons' });
  expect(fs.existsSync(path.join(project, 'public/mark.svg'))).toBe(false);
  expect(fs.readFileSync(path.join(project, 'public/icons/mark.svg'), 'utf8')).toBe(text);

  await call('assets:rename', { rel: 'public/icons/mark.svg', newName: 'logo.svg' });
  expect(fs.existsSync(path.join(project, 'public/icons/mark.svg'))).toBe(false);
  expect(fs.readFileSync(path.join(project, 'public/icons/logo.svg'), 'utf8')).toBe(text);
});

test('writeText refuses a path outside public and src', async () => {
  const project = makeProject();
  const name = `escape-${path.basename(project)}.svg`;
  const outside = path.join(path.dirname(project), name);
  dirs.push(outside);
  await expect(call('assets:writeText', { rel: `../${name}`, text: 'no' })).rejects.toThrow(/invalid asset path/i);
  expect(fs.existsSync(outside)).toBe(false);
});
