// @vitest-environment node
// Tests for electron/style/breakpoints.ts (#210) — the IPC module that reads,
// writes, and removes atomcrafter.breakpoints.json, seeding Bricks-matched
// defaults the first time a project is read. ipcMain is stubbed; the real fs
// is exercised under os.tmpdir().

import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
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

// --- stubs -----------------------------------------------------------------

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

function requireBreakpoints() {
  const _m = require('../../electron/style/breakpoints.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    registerBreakpoints: (bag: { send: () => void; projectRoot: () => string | null; getWindow: () => null }) => void;
    cleanupBreakpoints: () => void;
    BREAKPOINTS_JSON: string;
  };
}
const {
  registerBreakpoints,
  cleanupBreakpoints,
  BREAKPOINTS_JSON,
} = requireBreakpoints();

function isOwnWrite(value: unknown): value is {
  matchesOwnWrite: (absolute: string, current: Digest | null, isDirectory: boolean) => boolean;
} {
  return typeof value === 'object' && value !== null && 'matchesOwnWrite' in value;
}
function isDigestModule(value: unknown): value is { digestOf: (bytes: Uint8Array) => Digest } {
  return typeof value === 'object' && value !== null && 'digestOf' in value;
}
const ownLoaded: unknown = require('../../electron/fs/ownWrite.ts');
if (!isOwnWrite(ownLoaded)) throw new Error('expected ownWrite');
const digestLoaded: unknown = require('../../electron/fs/projectFs.ts');
if (!isDigestModule(digestLoaded)) throw new Error('expected digestOf');
const { matchesOwnWrite } = ownLoaded;
const { digestOf } = digestLoaded;

Module.prototype.require = realRequire;
restoreTsLoader();

// --- helpers ---------------------------------------------------------------

let projectDir: string;

function bag(overrides: Partial<{ projectRoot: () => string | null }> = {}) {
  return {
    send: () => {},
    projectRoot: overrides.projectRoot ?? (() => projectDir),
    getWindow: () => null,
  };
}

async function callHandle(channel: string, payload?: unknown) {
  const fn = handlers[channel];
  if (!fn) throw new Error(`No handler registered for ${channel}`);
  return fn(null, payload);
}

function jsonPath() {
  return path.join(projectDir, BREAKPOINTS_JSON);
}

// --- setup / teardown --------------------------------------------------------

beforeEach(() => {
  projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-bp-test-'));
  registerBreakpoints(bag());
});

afterEach(() => {
  cleanupBreakpoints();
  fs.rmSync(projectDir, { recursive: true, force: true });
});

// --- breakpoints:read --------------------------------------------------------

describe('breakpoints:read', () => {
  test('seeds and returns the Bricks-matched defaults when the file is absent', async () => {
    const result = await callHandle('breakpoints:read');
    expect(result).toEqual(DEFAULT_BREAKPOINTS);
  });

  test('writes atomcrafter.breakpoints.json on first read (independent of Framework)', async () => {
    expect(fs.existsSync(jsonPath())).toBe(false);
    await callHandle('breakpoints:read');
    expect(fs.existsSync(jsonPath())).toBe(true);
    expect(JSON.parse(fs.readFileSync(jsonPath(), 'utf8'))).toEqual(DEFAULT_BREAKPOINTS);
  });

  test('records the digest of the seeded defaults', async () => {
    await callHandle('breakpoints:read');
    expect(matchesOwnWrite(jsonPath(), digestOf(fs.readFileSync(jsonPath())), false)).toBe(true);
  });

  test('exactly one seeded breakpoint is flagged base', () => {
    expect(DEFAULT_BREAKPOINTS.filter((bp) => bp.base).length).toBe(1);
  });

  test('returns parsed breakpoints when the file already exists', async () => {
    const custom = [{ id: 'desktop', label: 'Desktop', maxWidth: null, base: true }];
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), JSON.stringify(custom), 'utf8');
    const result = await callHandle('breakpoints:read');
    expect(result).toEqual(custom);
  });

  test('does not overwrite an existing file with defaults', async () => {
    const custom = [{ id: 'desktop', label: 'Desktop', maxWidth: null, base: true }];
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), JSON.stringify(custom), 'utf8');
    await callHandle('breakpoints:read');
    expect(JSON.parse(fs.readFileSync(jsonPath(), 'utf8'))).toEqual(custom);
  });

  test('returns an error object when the file is malformed JSON', async () => {
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), '{bad json', 'utf8');
    const result = await callHandle('breakpoints:read');
    expect(result).toMatchObject({ error: expect.any(String) });
  });

  test('returns an error object for valid JSON with no entry flagged base', async () => {
    const noBase = [{ id: 'desktop', label: 'Desktop', maxWidth: null }];
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), JSON.stringify(noBase), 'utf8');
    const result = await callHandle('breakpoints:read');
    expect(result).toHaveProperty('error');
  });

  test('returns an error object for an empty array', async () => {
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), '[]', 'utf8');
    const result = await callHandle('breakpoints:read');
    expect(result).toHaveProperty('error');
  });

  test.each(['canvas', 'custom'])('returns an error object when an id is the reserved view-mode spelling %s', async (id) => {
    const reserved = [
      { id: 'desktop', label: 'Desktop', maxWidth: null, base: true },
      { id, label: 'Clash', maxWidth: 500 },
    ];
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), JSON.stringify(reserved), 'utf8');
    const result = await callHandle('breakpoints:read');
    expect(result).toMatchObject({ error: expect.stringContaining(id) });
  });

  test('returns an error object when more than one entry is flagged base', async () => {
    const twoBase = [
      { id: 'a', label: 'A', maxWidth: null, base: true },
      { id: 'b', label: 'B', maxWidth: 500, base: true },
    ];
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), JSON.stringify(twoBase), 'utf8');
    const result = await callHandle('breakpoints:read');
    expect(result).toHaveProperty('error');
  });
});

// --- breakpoints:write -------------------------------------------------------

describe('breakpoints:write', () => {
  test('writes the given list to atomcrafter.breakpoints.json', async () => {
    const breakpoints = [{ id: 'desktop', label: 'Desktop', maxWidth: null, base: true }];
    const result = await callHandle('breakpoints:write', { breakpoints });
    expect(result).toEqual({ ok: true });
    expect(JSON.parse(fs.readFileSync(jsonPath(), 'utf8'))).toEqual(breakpoints);
  });

  test('records the digest of the written list', async () => {
    await callHandle('breakpoints:write', { breakpoints: DEFAULT_BREAKPOINTS });
    expect(matchesOwnWrite(jsonPath(), digestOf(fs.readFileSync(jsonPath())), false)).toBe(true);
  });

  test('overwrites a previously seeded file', async () => {
    await callHandle('breakpoints:read'); // seeds defaults
    const custom = [{ id: 'desktop', label: 'Desktop', maxWidth: null, base: true }];
    await callHandle('breakpoints:write', { breakpoints: custom });
    expect(JSON.parse(fs.readFileSync(jsonPath(), 'utf8'))).toEqual(custom);
  });

  test('rejects a list with no base flag', async () => {
    await expect(
      callHandle('breakpoints:write', {
        breakpoints: [{ id: 'desktop', label: 'Desktop', maxWidth: null }],
      }),
    ).rejects.toThrow(/base/i);
    expect(fs.existsSync(jsonPath())).toBe(false);
  });

  test('rejects a reserved view-mode id', async () => {
    await expect(
      callHandle('breakpoints:write', {
        breakpoints: [
          { id: 'desktop', label: 'Desktop', maxWidth: null, base: true },
          { id: 'canvas', label: 'All', maxWidth: 1200 },
        ],
      }),
    ).rejects.toThrow(/reserved|canvas|view-mode/i);
  });

  test('rejects duplicate maxWidth values', async () => {
    await expect(
      callHandle('breakpoints:write', {
        breakpoints: [
          { id: 'desktop', label: 'Desktop', maxWidth: null, base: true },
          { id: 'a', label: 'A', maxWidth: 600 },
          { id: 'b', label: 'B', maxWidth: 600 },
        ],
      }),
    ).rejects.toThrow(/maxWidth|width|duplicate/i);
  });

  test('rejects a payload that is not an object, naming the channel', async () => {
    await expect(callHandle('breakpoints:write', null)).rejects.toThrow('breakpoints:write: payload must be an object');
    await expect(callHandle('breakpoints:write', {})).rejects.toThrow('breakpoints:write: breakpoints must be a non-empty array');
    expect(fs.existsSync(jsonPath())).toBe(false);
  });
});

// --- breakpoints:remove ------------------------------------------------------

describe('breakpoints:remove', () => {
  test('deletes atomcrafter.breakpoints.json', async () => {
    fs.mkdirSync(path.dirname(jsonPath()), { recursive: true });
    fs.writeFileSync(jsonPath(), JSON.stringify(DEFAULT_BREAKPOINTS), 'utf8');
    const result = await callHandle('breakpoints:remove');
    expect(result).toEqual({ ok: true });
    expect(fs.existsSync(jsonPath())).toBe(false);
  });

  test('succeeds when the file is already gone', async () => {
    const result = await callHandle('breakpoints:remove');
    expect(result).toEqual({ ok: true });
  });
});

// --- breakpoints:listModelFiles (#214) ---------------------------------------

describe('breakpoints:listModelFiles', () => {
  test('returns css and astro files that contain a atomcrafter:model marker', async () => {
    fs.mkdirSync(path.join(projectDir, 'src', 'components'), { recursive: true });
    fs.writeFileSync(
      path.join(projectDir, 'src', 'with-model.css'),
      '/* atomcrafter:model */\n.x{color:red}\n/* /atomcrafter:model */\n',
      'utf8',
    );
    fs.writeFileSync(path.join(projectDir, 'src', 'plain.css'), '.x{color:blue}\n', 'utf8');
    fs.writeFileSync(
      path.join(projectDir, 'src', 'components', 'Card.astro'),
      '<div/>\n<style>\n/* atomcrafter:model */\n.y{}\n/* /atomcrafter:model */\n</style>\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(projectDir, 'src', 'components', 'Empty.astro'),
      '<div/>\n<style>.z{color:green}</style>\n',
      'utf8',
    );

    const resultRaw = await callHandle('breakpoints:listModelFiles');
    if (typeof resultRaw !== 'object') throw new Error('expected object');
    if (resultRaw === null) throw new Error('expected non-null');
    const result = resultRaw as { files: Array<{ rel: string; kind: string }> };
    expect(result.files.map((f) => f.rel).sort()).toEqual([
      'src/components/Card.astro',
      'src/with-model.css',
    ]);
    expect(result.files.find((f) => f.rel.endsWith('.astro'))!.kind).toBe('astro');
    expect(result.files.find((f) => f.rel.endsWith('.css'))!.kind).toBe('css');
  });
});

// --- registration in main.ts -------------------------------------------------

describe('module registration', () => {
  test('main.ts registers and cleans up the breakpoints module', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'app', 'main.ts'), 'utf8');
    expect(/registerBreakpoints\(\{ send, projectRoot, getWindow \}\)/.test(main)).toBe(true);
    expect(/cleanupBreakpoints\(\)/.test(main)).toBe(true);
  });
});

// --- ipc.ts wrappers ----------------------------------------------------------

describe('ipc.breakpoints wrappers', () => {
  test('breakpoints:read wrapper resolves value on success', async () => {
    const { ipc } = await import('../../src/ipc/ipc.ts');
    vi.stubGlobal('window', {
      bridge: { breakpointsRead: () => Promise.resolve(DEFAULT_BREAKPOINTS) },
    });
    const result = await ipc.breakpoints.read();
    expect(result).toEqual({ ok: true, value: DEFAULT_BREAKPOINTS });
  });

  test('breakpoints:read wrapper returns error on failure', async () => {
    const { ipc } = await import('../../src/ipc/ipc.ts');
    vi.stubGlobal('window', {
      bridge: { breakpointsRead: () => Promise.reject(new Error('no project')) },
    });
    const result = await ipc.breakpoints.read();
    expect(result).toEqual({ ok: false, error: { code: 'breakpoints/unknown', message: 'no project' } });
  });

  test('breakpoints:write wrapper resolves value on success', async () => {
    const { ipc } = await import('../../src/ipc/ipc.ts');
    vi.stubGlobal('window', {
      bridge: { breakpointsWrite: () => Promise.resolve({ ok: true }) },
    });
    const result = await ipc.breakpoints.write({ breakpoints: DEFAULT_BREAKPOINTS });
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });
});
