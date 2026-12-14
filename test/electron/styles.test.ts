// @vitest-environment node
// Styles as a capability: register, no-op cleanup, no siblings. The seam is
// the two exports plus a plain Host bag — ipcMain is stubbed so register
// does not throw, and is not the thing under test.

import fs from 'fs';
import os from 'os';
import path from 'path';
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

type StylesBag = {
  send: (channel: string, payload?: unknown) => void;
  projectRoot: () => string | null;
  getWindow: () => null;
};
type StylesModule = {
  registerStyles: (bag: StylesBag) => void;
  cleanupStyles: () => void;
};

function requireStyles(): StylesModule {
  const m = require('../../electron-main/style/styles.ts');
  if (typeof m !== 'object') throw new Error('styles module must be an object');
  if (m === null) throw new Error('styles module must be non-null');
  return m as StylesModule;
}

const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

// Strip types to CJS so `import { ipcMain } from 'electron'` becomes a require
// the stub below can intercept (the transpile hook in test/loadElectronTs.cjs).
installTsLoader();
const invokeHandlers: Record<string, (event: unknown, payload: unknown) => unknown> = {};
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: (event: unknown, payload: unknown) => unknown) {
      invokeHandlers[channel] = fn;
    },
    on() {},
  },
};
const Module = requireModule();
const realRequire = Module.prototype.require;
Module.prototype.require = function (this: NodeRequire, id: string) {
  if (id === 'electron') return electronStub;
  return realRequire.call(this, id);
};
const { registerStyles, cleanupStyles } = requireStyles();
Module.prototype.require = realRequire;
restoreTsLoader();

type ProjectFsModule = {
  projectFs: { write: (root: string, rel: string, bytes: Uint8Array, options?: unknown) => unknown };
};

function isProjectFsModule(value: unknown): value is ProjectFsModule {
  if (typeof value !== 'object' || value === null || !('projectFs' in value)) return false;
  const writer: unknown = value.projectFs;
  return typeof writer === 'object' && writer !== null && 'write' in writer && typeof writer.write === 'function';
}

function requireProjectFs(): ProjectFsModule {
  const loaded: unknown = require('../../electron-main/documents/projectFs.ts');
  if (!isProjectFsModule(loaded)) throw new Error('expected projectFs');
  return loaded;
}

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

function project(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-styles-cap-'));
  dirs.push(dir);
  return dir;
}

function stylesheet(dir: string, css: string): string {
  const file = path.join(dir, 'src', 'styles', 'site.css');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, css);
  return file;
}

afterEach(() => {
  cleanupStyles();
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('styles — css:* and style:* handles, as a capability', () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerStyles(bag());
    expect(() => cleanupStyles(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupStyles(), 'and a second call is still safe').not.toThrow();
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupStyles(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('the host registers it, cleanup is a no-op, and containment is host assertInProject', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'style', 'styles.ts'), 'utf8');
    expect(
      /registerStyles\(\{ send, projectRoot, getWindow \}\)/.test(main),
      ['the host registers Styles at ready with the full bag', 'Styles is still inlined in the host'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /cleanupStyles\(\)/.test(main),
      ['and includes cleanupStyles in cleanupAll', 'the host never tears Styles down'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /function cleanupStyles\(\)(?::\s*void)? \{\}/.test(stylesSrc),
      ['cleanupStyles is a no-op — Styles owns no watcher or child', 'cleanup grew a body'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /from '\.\.\/documents\/inProject\.ts'/.test(stylesSrc),
      'Styles requires host assertInProject'
    ).toBe(true);
    expect(!/openProjectRoot\s*=/.test(stylesSrc), 'Styles never writes identity').toBe(true);
    expect(!/BrowserWindow/.test(stylesSrc), 'Styles does not construct a window').toBe(true);
    expect(!/fs\.watch/.test(stylesSrc), 'watchers stay off Styles').toBe(true);
  });

  test('every handle ignores renderer projectPath', () => {
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'style', 'styles.ts'), 'utf8');
    expect(!/\{\s*projectPath/.test(stylesSrc), ['no handle destructures renderer projectPath', 'a handle still trusts the renderer path'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/requireRoot\(\)/.test(stylesSrc), 'handles read identity through requireRoot() instead').toBe(true);
  });

  test('a css write and style:writeFile both send css:changed; no style:changed channel exists', () => {
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'style', 'styles.ts'), 'utf8');
    expect(!/style:changed/.test(stylesSrc), 'no new style:changed channel').toBe(true);
    const writeFileHandle = stylesSrc.slice(stylesSrc.indexOf("'style:writeFile'"));
    expect(/send\('css:changed', \{\}\)/.test(writeFileHandle), 'style:writeFile notifies css:changed').toBe(true);
    expect(!/assets:changed|cms:changed/.test(stylesSrc), 'no fs/assets/cms sends').toBe(true);
  });

  test('style:writeFile replaces the stylesheet bytes and sends css:changed', async () => {
    const dir = project();
    const sent: string[] = [];
    registerStyles(bag({
      projectRoot: () => dir,
      send: (channel) => sent.push(channel),
    }));
    const file = stylesheet(dir, 'a {}\n');
    const read = invokeHandlers['style:readFile'];
    const write = invokeHandlers['style:writeFile'];
    if (read === undefined || write === undefined) throw new Error('style file handles are not registered');
    const opened: unknown = await read(null, file);
    if (typeof opened !== 'object' || opened === null || !('digest' in opened) || typeof opened.digest !== 'string') {
      throw new Error('expected a style read with a digest');
    }
    const saved: unknown = await write(null, { filePath: file, css: 'b {}\n', baseDigest: opened.digest });
    expect(saved).toMatchObject({ ok: true });
    expect(fs.readFileSync(file, 'utf8')).toBe('b {}\n');
    expect(sent).toContain('css:changed');
  });

  test('style:writeFile returns a conflict and keeps the external edit until overwrite', async () => {
    const dir = project();
    registerStyles(bag({ projectRoot: () => dir }));
    const file = stylesheet(dir, 'a {}\n');
    const read = invokeHandlers['style:readFile'];
    const write = invokeHandlers['style:writeFile'];
    if (read === undefined || write === undefined) throw new Error('style file handles are not registered');
    const opened: unknown = await read(null, file);
    if (typeof opened !== 'object' || opened === null || !('digest' in opened) || typeof opened.digest !== 'string') {
      throw new Error('expected a style read with a digest');
    }
    const external = 'external {}\n';
    fs.writeFileSync(file, external);
    const writes = vi.spyOn(requireProjectFs().projectFs, 'write');
    const conflict: unknown = await write(null, { filePath: file, css: 'b {}\n', baseDigest: opened.digest });
    expect(writes).not.toHaveBeenCalled();
    expect(conflict).toMatchObject({
      ok: false,
      code: 'conflict',
      localText: 'b {}\n',
      diskText: external,
    });
    expect(fs.readFileSync(file, 'utf8')).toBe(external);
    writes.mockRestore();
    if (typeof conflict !== 'object' || conflict === null || !('diskDigest' in conflict) || typeof conflict.diskDigest !== 'string') {
      throw new Error('expected the disk digest');
    }
    const overwritten: unknown = await write(null, { filePath: file, css: 'b {}\n', baseDigest: conflict.diskDigest });
    expect(overwritten).toMatchObject({ ok: true });
    expect(fs.readFileSync(file, 'utf8')).toBe('b {}\n');
  });

  test('style:writeFile creates a stylesheet in a project with no styles folder', async () => {
    const dir = project();
    registerStyles(bag({ projectRoot: () => dir }));
    const file = path.join(dir, 'src', 'styles', 'elements.css');
    const write = invokeHandlers['style:writeFile'];
    if (write === undefined) throw new Error('style:writeFile is not registered');
    const saved: unknown = await write(null, { filePath: file, css: '', baseDigest: null });
    expect(saved).toMatchObject({ ok: true });
    expect(fs.readFileSync(file, 'utf8')).toBe('');
  });

  test('style:writeFile rejects a payload without css text before touching disk', async () => {
    const dir = project();
    registerStyles(bag({ projectRoot: () => dir }));
    const file = stylesheet(dir, 'keep {}\n');
    const write = invokeHandlers['style:writeFile'];
    if (write === undefined) throw new Error('style:writeFile is not registered');
    await expect(write(null, { filePath: file, css: 42, baseDigest: null })).rejects.toThrow('style:writeFile: css must be a string');
    expect(fs.readFileSync(file, 'utf8')).toBe('keep {}\n');
  });

  test('style:listFiles lists the open project stylesheets whatever projectPath the renderer sends', async () => {
    const dir = project();
    registerStyles(bag({ projectRoot: () => dir }));
    stylesheet(dir, 'a {}\n');
    const list = invokeHandlers['style:listFiles'];
    if (list === undefined) throw new Error('style:listFiles is not registered');
    expect(await list(null, '/somewhere/else')).toMatchObject({ files: [{ rel: 'src/styles/site.css' }] });
    expect(await list(null, undefined)).toMatchObject({ files: [{ rel: 'src/styles/site.css' }] });
  });

  test('style:writeFile leaves a stylesheet outside the project untouched', async () => {
    const dir = project();
    const other = project();
    registerStyles(bag({ projectRoot: () => dir }));
    const outside = stylesheet(other, 'keep {}\n');
    const write = invokeHandlers['style:writeFile'];
    if (write === undefined) throw new Error('style:writeFile is not registered');
    await expect(write(null, { filePath: outside, css: 'nope {}\n', baseDigest: null })).rejects.toThrow();
    expect(fs.readFileSync(outside, 'utf8')).toBe('keep {}\n');
  });
});
