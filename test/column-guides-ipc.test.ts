// @vitest-environment node
// Column guides file: an absent .atomcrafter/column-guides.json stays absent.
// The first write creates a valid version 1 document.

import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_COLUMN_GUIDES } from '../shared/columnGuides.ts';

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
} = require('./loadElectronTs.cjs');

const handlers: Record<string, (e: null, payload?: unknown) => Promise<unknown>> = {};
const selfWritten: string[] = [];

const electronStub = {
  ipcMain: {
    handle(channel: string, fn: (e: null, payload?: unknown) => Promise<unknown>) {
      handlers[channel] = fn;
    },
  },
};

const watchStub = {
  markSelfWrite(p: string) { selfWritten.push(p); },
};

installTsLoader();
const realRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  if (id === 'electron') return electronStub;
  if (id === './watch' || id === './watch.js' || id === './watch.ts') return watchStub;
  return realRequire.call(this, id);
};

function requireColumnGuides() {
  const _m = require('../electron/columnGuides.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    registerColumnGuides: (bag: { projectRoot: () => string | null }) => void;
    cleanupColumnGuides: () => void;
    COLUMN_GUIDES_JSON: string;
  };
}
const { registerColumnGuides, cleanupColumnGuides, COLUMN_GUIDES_JSON } = requireColumnGuides();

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
  selfWritten.length = 0;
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
    expect(selfWritten).toEqual([]);
  });

  test('the first write creates a valid version 1 file', async () => {
    const next = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    const result = await callHandle('column-guides:write', next);
    expect(result).toEqual({ ok: true });
    expect(fs.readFileSync(jsonPath(), 'utf8')).toBe(JSON.stringify(next, null, 2) + '\n');
    expect(selfWritten.some((p) => p.endsWith('column-guides.json'))).toBe(true);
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

  test('an invalid write is refused and leaves the previous bytes', async () => {
    const next = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await callHandle('column-guides:write', next);
    const before = fs.readFileSync(jsonPath(), 'utf8');
    await expect(callHandle('column-guides:write', { visible: true })).rejects.toThrow(/column guides settings/);
    expect(fs.readFileSync(jsonPath(), 'utf8')).toBe(before);
  });

  test('main.ts registers and cleans up column guides', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.ts'), 'utf8');
    expect(/registerColumnGuides\(\{ send, projectRoot, getWindow \}\)/.test(main)).toBe(true);
    expect(/cleanupColumnGuides\(\)/.test(main)).toBe(true);
  });
});
