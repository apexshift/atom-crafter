// @vitest-environment node
// Tests for electron/design-system/framework.ts — the IPC module that reads/writes
// .atomcrafter/design-system.json and framework.css, and auto-injects the @import on
// first write. ipcMain is stubbed; the real fs is exercised under os.tmpdir().

import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Digest } from '../../shared/domain/paths.ts';
import { writeAtomDesignSystemProject } from '../../electron-main/design-system/designSystemProject.ts';
import { isLayered } from '../../electron-renderer/features/style-panel/lib/css-layers.ts';
import { globalStyle } from '../helpers/layoutStyle.ts';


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

function requireFramework() {
  const _m = require('../../electron-main/design-system/framework.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    registerFramework: (bag: { send: () => void; projectRoot: () => string | null; getWindow: () => null }) => void;
    cleanupFramework: () => void;
  };
}
const { registerFramework, cleanupFramework } = requireFramework();

function isOwnWrite(value: unknown): value is {
  matchesOwnWrite: (absolute: string, current: Digest | null, isDirectory: boolean) => boolean;
} {
  return typeof value === 'object' && value !== null && 'matchesOwnWrite' in value;
}
function isDigestModule(value: unknown): value is { digestOf: (bytes: Uint8Array) => Digest } {
  return typeof value === 'object' && value !== null && 'digestOf' in value;
}
function requireOwnWrite() {
  const loaded: unknown = require('../../electron-main/documents/ownWrite.ts');
  if (!isOwnWrite(loaded)) throw new Error('expected ownWrite');
  return loaded;
}
function requireDigest() {
  const loaded: unknown = require('../../electron-main/documents/projectFs.ts');
  if (!isDigestModule(loaded)) throw new Error('expected digestOf');
  return loaded;
}
const { matchesOwnWrite } = requireOwnWrite();
const { digestOf } = requireDigest();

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

// --- setup / teardown ------------------------------------------------------

beforeEach(() => {
  projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-fw-test-'));
  registerFramework(bag());
});

afterEach(() => {
  cleanupFramework();
  fs.rmSync(projectDir, { recursive: true, force: true });
});

// --- design-system:read --------------------------------------------------------

describe('design-system:read', () => {
  test('returns null when .atomcrafter/design-system.json is absent', async () => {
    const result = await callHandle('design-system:read');
    expect(result).toBeNull();
  });

  test('returns parsed settings when the file exists', async () => {
    const settings = { colors: [{ slug: 'primary', value: '#ff0000' }] };
    fs.mkdirSync(path.join(projectDir, '.atomcrafter'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, '.atomcrafter/design-system.json'), JSON.stringify(settings), 'utf8');
    const result = await callHandle('design-system:read');
    expect(result).toEqual(settings);
  });

  test('returns an error object when the file is malformed JSON', async () => {
    fs.mkdirSync(path.join(projectDir, '.atomcrafter'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, '.atomcrafter/design-system.json'), '{bad json', 'utf8');
    const result = await callHandle('design-system:read');
    expect(result).toHaveProperty('error');
    if (typeof result === 'object' && result !== null && 'error' in result) {
      expect(typeof result.error).toBe('string');
    }
  });
});

// --- design-system:write -------------------------------------------------------

describe('design-system:write — file output', () => {
  test('writes .atomcrafter/design-system.json at the project root and framework.css under src/styles', async () => {
    const settings = { colors: [{ slug: 'brand', value: '#123456' }] };
    const css = ':root { --brand: #123456; }';

    // Create layout so the auto-import path doesn't return needsManualImport
    const layoutDir = path.join(projectDir, 'src', 'layouts');
    fs.mkdirSync(layoutDir, { recursive: true });
    fs.writeFileSync(path.join(layoutDir, 'Layout.astro'), '<style is:global>\n</style>\n', 'utf8');

    await callHandle('design-system:write', { settings, css });

    const written = JSON.parse(fs.readFileSync(path.join(projectDir, '.atomcrafter/design-system.json'), 'utf8'));
    expect(written).toEqual(settings);

    const writtenCss = fs.readFileSync(path.join(projectDir, 'src', 'styles', 'design-system.css'), 'utf8');
    expect(writtenCss).toBe(css);
    expect(fs.existsSync(path.join(projectDir, 'framework.css'))).toBe(false);
  });

  test('records the digest of the json and css just written', async () => {
    const layoutDir = path.join(projectDir, 'src', 'layouts');
    fs.mkdirSync(layoutDir, { recursive: true });
    fs.writeFileSync(path.join(layoutDir, 'Layout.astro'), '<style is:global></style>', 'utf8');

    await callHandle('design-system:write', { settings: { colors: [] }, css: '' });

    const jsonPath = path.join(projectDir, '.atomcrafter/design-system.json');
    const cssPath = path.join(projectDir, 'src', 'styles', 'design-system.css');
    expect(matchesOwnWrite(jsonPath, digestOf(fs.readFileSync(jsonPath)), false)).toBe(true);
    expect(matchesOwnWrite(cssPath, digestOf(fs.readFileSync(cssPath)), false)).toBe(true);
  });

  test('rejects a payload without a css string or a settings object', async () => {
    await expect(callHandle('design-system:write', { settings: { colors: [] } })).rejects.toThrow('design-system:write: css must be a string');
    await expect(callHandle('design-system:write', { settings: null, css: '' })).rejects.toThrow('design-system:write: settings must be an object');
    expect(fs.existsSync(path.join(projectDir, '.atomcrafter/design-system.json'))).toBe(false);
  });

  test('returns { ok: true } on success', async () => {
    const layoutDir = path.join(projectDir, 'src', 'layouts');
    fs.mkdirSync(layoutDir, { recursive: true });
    fs.writeFileSync(path.join(layoutDir, 'Layout.astro'), '<style is:global></style>', 'utf8');

    const result = await callHandle('design-system:write', { settings: { colors: [] }, css: '' });
    expect(result).toMatchObject({ ok: true });
  });
});

describe('design-system:write — first-write import injection', () => {
  function layoutPath() {
    return path.join(projectDir, 'src', 'layouts', 'Layout.astro');
  }
  function makeLayout(content: string) {
    const dir = path.join(projectDir, 'src', 'layouts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(layoutPath(), content, 'utf8');
  }

  test('injects @import into existing <style is:global> block on first write', async () => {
    makeLayout('---\n---\n<style is:global>\nbody { margin: 0; }\n</style>\n');

    await callHandle('design-system:write', { settings: { colors: [] }, css: '' });

    const layout = fs.readFileSync(layoutPath(), 'utf8');
    expect(layout).toContain("@import '../styles/design-system.css';");
  });

  test('creates a <style is:global> block if none exists', async () => {
    makeLayout('---\n---\n<html></html>\n');

    await callHandle('design-system:write', { settings: { colors: [] }, css: '' });

    const layout = fs.readFileSync(layoutPath(), 'utf8');
    expect(layout).toContain('<style is:global>');
    expect(layout).toContain("@import '../styles/design-system.css';");
  });

  test('does not inject a duplicate import on subsequent writes', async () => {
    makeLayout('<style is:global>\n</style>\n');

    await callHandle('design-system:write', { settings: { colors: [] }, css: '' });
    await callHandle('design-system:write', { settings: { colors: [] }, css: '/* updated */' });

    const layout = fs.readFileSync(layoutPath(), 'utf8');
    const occurrences = (layout.match(/@import '\.\.\/styles\/design-system\.css';/g) || []).length;
    expect(occurrences).toBe(1);
  });

  test('records the digest of the layout on first write', async () => {
    makeLayout('<style is:global></style>');

    await callHandle('design-system:write', { settings: { colors: [] }, css: '' });

    expect(matchesOwnWrite(layoutPath(), digestOf(fs.readFileSync(layoutPath())), false)).toBe(true);
  });

  test('a later save leaves the layout bytes alone', async () => {
    makeLayout('<style is:global></style>');
    await callHandle('design-system:write', { settings: { colors: [] }, css: '' });
    const layout = fs.readFileSync(layoutPath());

    await callHandle('design-system:write', { settings: { colors: [] }, css: '/* v2 */' });

    expect(fs.readFileSync(layoutPath())).toEqual(layout);
    const cssPath = path.join(projectDir, 'src', 'styles', 'design-system.css');
    expect(matchesOwnWrite(cssPath, digestOf(fs.readFileSync(cssPath)), false)).toBe(true);
  });

  test('rewrites a leftover root-path @import to src/styles on a later save', async () => {
    makeLayout("<style is:global>\n  @import '../framework.css';\n</style>\n");
    fs.mkdirSync(path.join(projectDir, '.atomcrafter'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, '.atomcrafter/design-system.json'), '{"colors":[]}', 'utf8');
    fs.writeFileSync(path.join(projectDir, 'framework.css'), '/* old */', 'utf8');

    await callHandle('design-system:write', { settings: { colors: [] }, css: '/* new */' });

    const layout = fs.readFileSync(layoutPath(), 'utf8');
    expect(layout).toContain("@import '../styles/design-system.css';");
    expect(layout).not.toContain("@import '../framework.css';");
    expect(fs.existsSync(path.join(projectDir, 'src', 'styles', 'design-system.css'))).toBe(true);
    expect(fs.existsSync(path.join(projectDir, 'framework.css'))).toBe(false);
  });
});

describe('design-system:write — needsManualImport', () => {
  test('returns needsManualImport: true when no src/layouts/ directory exists', async () => {
    const result = await callHandle('design-system:write', { settings: { colors: [] }, css: '' });
    expect(result).toMatchObject({ ok: true, needsManualImport: true });
  });

  test('returns needsManualImport: true when layouts dir is empty', async () => {
    fs.mkdirSync(path.join(projectDir, 'src', 'layouts'), { recursive: true });
    const result = await callHandle('design-system:write', { settings: { colors: [] }, css: '' });
    expect(result).toMatchObject({ ok: true, needsManualImport: true });
  });

  test('still writes the JSON and CSS even when needsManualImport is true', async () => {
    await callHandle('design-system:write', { settings: { colors: [] }, css: '/* css */' });
    expect(fs.existsSync(path.join(projectDir, '.atomcrafter/design-system.json'))).toBe(true);
    expect(fs.existsSync(path.join(projectDir, 'src', 'styles', 'design-system.css'))).toBe(true);
  });
});

describe('design-system:remove', () => {
  function makeLayout(contents: string) {
    const layoutDir = path.join(projectDir, 'src', 'layouts');
    fs.mkdirSync(layoutDir, { recursive: true });
    fs.writeFileSync(path.join(layoutDir, 'Layout.astro'), contents, 'utf8');
  }

  test('deletes the json, css, and layout import', async () => {
    makeLayout("<style is:global>\n  @import '../styles/design-system.css';\n</style>\n<html></html>\n");
    const jsonPath = path.join(projectDir, '.atomcrafter/design-system.json');
    const cssPath = path.join(projectDir, 'src', 'styles', 'design-system.css');
    fs.mkdirSync(path.dirname(cssPath), { recursive: true });
    fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
    fs.writeFileSync(jsonPath, '{"colors":[]}', 'utf8');
    fs.writeFileSync(cssPath, ':root {}', 'utf8');

    const result = await callHandle('design-system:remove');
    expect(result).toEqual({ ok: true });
    expect(fs.existsSync(jsonPath)).toBe(false);
    expect(fs.existsSync(cssPath)).toBe(false);
    const layout = fs.readFileSync(path.join(projectDir, 'src', 'layouts', 'Layout.astro'), 'utf8');
    expect(layout).not.toContain('framework.css');
    expect(layout).toContain('<html></html>');
  });

  test('writing tokens and removing the Design System leaves entitlement', async () => {
    const metaPath = path.join(projectDir, '.atomcrafter/project.json');
    const meta = `${JSON.stringify({ version: 1, starter: 'atom-design-system', designSystem: true }, null, 2)}\n`;
    fs.mkdirSync(path.dirname(metaPath), { recursive: true });
    fs.writeFileSync(metaPath, meta, 'utf8');
    makeLayout('<style is:global>\n</style>\n');

    await callHandle('design-system:write', { settings: { colors: [] }, css: ':root {}\n' });
    expect(fs.readFileSync(metaPath, 'utf8')).toBe(meta);
    expect(await callHandle('design-system:entitled')).toBe(true);

    await callHandle('design-system:remove');
    expect(fs.readFileSync(metaPath, 'utf8')).toBe(meta);
    expect(await callHandle('design-system:entitled')).toBe(true);
    expect(await callHandle('design-system:entitled', path.join(projectDir, 'missing'))).toBe(false);
    expect(await callHandle('design-system:entitled', ''), 'an empty path reads the open project').toBe(true);
  });

  test('a new project loses its layered import on remove and gets it back in ac.framework on the next write', async () => {
    writeAtomDesignSystemProject(projectDir, 'site', { settings: { colors: [] }, css: ':root {}\n' });
    const layoutPath = path.join(projectDir, 'src', 'layouts', 'BaseLayout.astro');
    const imports = () =>
      globalStyle(fs.readFileSync(layoutPath, 'utf8')).nodes.filter((node) => node.type === 'atrule' && node.name === 'import');

    await callHandle('design-system:remove');
    expect(imports()).toEqual([]);
    expect(isLayered(globalStyle(fs.readFileSync(layoutPath, 'utf8')))).toBe(true);

    await callHandle('design-system:write', { settings: { colors: [] }, css: ':root {}\n' });
    const style = globalStyle(fs.readFileSync(layoutPath, 'utf8'));
    expect(isLayered(style)).toBe(true);
    expect(style.nodes[1]).toMatchObject({
      type: 'atrule',
      name: 'import',
      params: "'../styles/design-system.css' layer(ac.framework)",
    });
    expect(imports()).toHaveLength(1);
  });

  test('succeeds when the files are already gone', async () => {
    const result = await callHandle('design-system:remove');
    expect(result).toEqual({ ok: true });
  });
});

// --- registration in main.ts -----------------------------------------------

describe('module registration', () => {
  test('main.ts registers and cleans up the framework module', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    expect(/registerFramework\(\{ send, projectRoot, getWindow \}\)/.test(main)).toBe(true);
    expect(/cleanupFramework\(\)/.test(main)).toBe(true);
  });
});

// --- ipc.ts wrappers -------------------------------------------------------

describe('ipc.designSystem wrappers', () => {
  test('design-system:read wrapper resolves value on success', async () => {
    const { ipc } = await import('../../electron-renderer/platform/ipc.ts');
    vi.stubGlobal('window', { bridge: { designSystemRead: () => Promise.resolve({ colors: [] }) } });
    const result = await ipc.designSystem.read();
    expect(result).toEqual({ ok: true, value: { colors: [] } });
  });

  test('design-system:read wrapper returns error on failure', async () => {
    const { ipc } = await import('../../electron-renderer/platform/ipc.ts');
    vi.stubGlobal('window', {
      bridge: { designSystemRead: () => Promise.reject(new Error('no project')) }
    });
    const result = await ipc.designSystem.read();
    expect(result).toEqual({ ok: false, error: { code: 'design-system/unknown', message: 'no project' } });
  });

  test('design-system:write wrapper resolves value on success', async () => {
    const { ipc } = await import('../../electron-renderer/platform/ipc.ts');
    vi.stubGlobal('window', { bridge: { designSystemWrite: () => Promise.resolve({ ok: true }) } });
    const result = await ipc.designSystem.write({ settings: { colors: [] }, css: '' });
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });
});
