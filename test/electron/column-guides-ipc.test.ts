// @vitest-environment node
// Column guides file: an absent .atomcrafter/column-guides.json stays absent.
// A damaged file stays byte for byte; the next valid write replaces it.

import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_COLUMN_GUIDES } from '../../shared/columnGuides.ts';
import type { Digest } from '../../shared/domain/paths.ts';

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

const handlers: Record<string, (e: null, payload?: unknown) => Promise<unknown>> = {};

const electronStub = {
  ipcMain: {
    handle(channel: string, fn: (e: null, payload?: unknown) => Promise<unknown>) {
      handlers[channel] = fn;
    },
  },
};

installTsLoader();
const realRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  if (id === 'electron') return electronStub;
  return realRequire.call(this, id);
};

function requireColumnGuides() {
  const _m = require('../../electron-main/style/columnGuides.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    registerColumnGuides: (bag: { projectRoot: () => string | null }) => void;
    cleanupColumnGuides: () => void;
    COLUMN_GUIDES_JSON: string;
  };
}
const { registerColumnGuides, cleanupColumnGuides, COLUMN_GUIDES_JSON } = requireColumnGuides();

function isOwnWrite(value: unknown): value is {
  matchesOwnWrite: (absolute: string, current: Digest | null, isDirectory: boolean) => boolean;
} {
  return typeof value === 'object' && value !== null && 'matchesOwnWrite' in value;
}
function isDigestModule(value: unknown): value is { digestOf: (bytes: Uint8Array) => Digest } {
  return typeof value === 'object' && value !== null && 'digestOf' in value;
}
const ownLoaded: unknown = require('../../electron-main/documents/ownWrite.ts');
if (!isOwnWrite(ownLoaded)) throw new Error('expected ownWrite');
const digestLoaded: unknown = require('../../electron-main/documents/projectFs.ts');
if (!isDigestModule(digestLoaded)) throw new Error('expected digestOf');
const { matchesOwnWrite } = ownLoaded;
const { digestOf } = digestLoaded;

Module.prototype.require = realRequire;
restoreTsLoader();

let projectDir: string;

function bag(projectRoot: () => string | null = () => projectDir) {
  return { send: () => {}, projectRoot, getWindow: () => null };
}

async function callHandle(channel: string, payload?: unknown) {
  const fn = handlers[channel];
  if (!fn) throw new Error(`No handler registered for ${channel}`);
  return fn(null, payload);
}

function jsonPath() {
  return path.join(projectDir, COLUMN_GUIDES_JSON);
}

beforeEach(() => {
  projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-guides-'));
  registerColumnGuides(bag());
});

afterEach(() => {
  cleanupColumnGuides();
  fs.rmSync(projectDir, { recursive: true, force: true });
});

describe('column-guides file', () => {
  test('an absent file returns the defaults and is not created', async () => {
    expect(fs.existsSync(jsonPath())).toBe(false);
    const result = await callHandle('column-guides:read');
    expect(result).toEqual(DEFAULT_COLUMN_GUIDES);
    expect(fs.existsSync(jsonPath())).toBe(false);
    expect(matchesOwnWrite(jsonPath(), null, false)).toBe(false);
  });

  test('the first write creates a valid version 1 file', async () => {
    const next = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    const result = await callHandle('column-guides:write', next);
    expect(result).toEqual({ ok: true });
    expect(fs.readFileSync(jsonPath(), 'utf8')).toBe(JSON.stringify(next, null, 2) + '\n');
    expect(matchesOwnWrite(jsonPath(), digestOf(fs.readFileSync(jsonPath())), false)).toBe(true);
    expect(await callHandle('column-guides:read')).toEqual(next);
  });

  test('a project file is what the next read returns', async () => {
    const stored = { ...DEFAULT_COLUMN_GUIDES, visible: true, columns: 8 };
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), JSON.stringify(stored) + '\n', 'utf8');
    expect(await callHandle('column-guides:read')).toEqual(stored);
  });

  test('a file from before numbers, margin, and max width still loads', async () => {
    const stored = {
      version: 1,
      visible: true,
      followSiteColumns: true,
      columns: 8,
      gutter: '24px',
      colour: '#22d3ee',
      opacity: 0.35,
    };
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), JSON.stringify(stored) + '\n', 'utf8');
    expect(await callHandle('column-guides:read')).toEqual({
      ...stored,
      numbers: DEFAULT_COLUMN_GUIDES.numbers,
      margin: DEFAULT_COLUMN_GUIDES.margin,
      maxWidth: DEFAULT_COLUMN_GUIDES.maxWidth,
    });
  });

  test('an unreadable file is left byte for byte and the read is the defaults', async () => {
    const bytes = '{ "visible": true,';
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), bytes, 'utf8');
    expect(await callHandle('column-guides:read')).toEqual(DEFAULT_COLUMN_GUIDES);
    expect(fs.readFileSync(jsonPath(), 'utf8')).toBe(bytes);
  });

  test('one invalid field falls back to its default and the file bytes stay', async () => {
    const stored = {
      version: 1,
      visible: true,
      followSiteColumns: false,
      columns: 8,
      gutter: '1.5rem',
      colour: '#ff00aa',
      opacity: 'loud',
      numbers: false,
      margin: '16px',
      maxWidth: '960px',
    };
    const bytes = JSON.stringify(stored, null, 2) + '\n';
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), bytes, 'utf8');
    expect(await callHandle('column-guides:read')).toEqual({
      ...stored,
      opacity: 0.35,
    });
    expect(fs.readFileSync(jsonPath(), 'utf8')).toBe(bytes);
  });

  test('the next successful edit writes a valid file over the damaged one', async () => {
    const bytes = '{"visible":false,"followSiteColumns":false,"columns":8,"gutter":"1.5rem","colour":"#ff00aa","opacity":"loud","note":"hand edit"}\n';
    const kept = {
      version: 1,
      visible: false,
      followSiteColumns: false,
      columns: 8,
      gutter: '1.5rem',
      colour: '#ff00aa',
      opacity: 0.35,
      numbers: DEFAULT_COLUMN_GUIDES.numbers,
      margin: DEFAULT_COLUMN_GUIDES.margin,
      maxWidth: DEFAULT_COLUMN_GUIDES.maxWidth,
    };
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), bytes, 'utf8');
    expect(await callHandle('column-guides:read')).toEqual(kept);
    expect(fs.readFileSync(jsonPath(), 'utf8')).toBe(bytes);
    const written = { ...kept, visible: true };
    await callHandle('column-guides:write', written);
    expect(fs.readFileSync(jsonPath(), 'utf8')).toBe(JSON.stringify(written, null, 2) + '\n');
  });

  test('an invalid write is refused and leaves the previous bytes', async () => {
    const next = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await callHandle('column-guides:write', next);
    const before = fs.readFileSync(jsonPath(), 'utf8');
    await expect(callHandle('column-guides:write', { visible: true })).rejects.toThrow(/column guides settings/);
    expect(fs.readFileSync(jsonPath(), 'utf8')).toBe(before);
  });

  test('a write payload that is not settings rejects naming the channel', async () => {
    await expect(callHandle('column-guides:write', 'visible')).rejects.toThrow(
      'column-guides:write: payload must be column guides settings',
    );
    expect(fs.existsSync(jsonPath())).toBe(false);
  });

  test('a read ignores whatever payload arrives', async () => {
    expect(await callHandle('column-guides:read', { stray: true })).toEqual(DEFAULT_COLUMN_GUIDES);
  });

  test('main.ts registers and cleans up column guides', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    expect(/registerColumnGuides\(\{ send, projectRoot, getWindow \}\)/.test(main)).toBe(true);
    expect(/cleanupColumnGuides\(\)/.test(main)).toBe(true);
  });
});
