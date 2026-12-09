// @vitest-environment node
// Assets as a capability: register, no-op cleanup, no siblings. The seam is
// the two exports plus a plain Host bag — ipcMain is stubbed so register
// does not throw, and is not the thing under test.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';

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

// Strip types to CJS so `import { ipcMain } from 'electron'` becomes a require
// the stub below can intercept (the transpile hook in test/loadElectronTs.cjs).
installTsLoader();
const electronStub = {
  ipcMain: {
    handle() {},
    on() {},
  },
  dialog: {},
  shell: {},
};
const realRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};
function requireAssets() {
  const _m = require('../../electron-main/assets/assets.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    registerAssets: (bag: {
      send: (channel: string, payload?: unknown) => void;
      projectRoot: () => string | null;
      getWindow: () => null;
    }) => void;
    cleanupAssets: () => void;
  };
}
const {
  registerAssets,
  cleanupAssets,
} = requireAssets();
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

afterEach(() => {
  cleanupAssets();
});

describe('assets — public/ and src/ media, as a capability', () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerAssets(bag());
    expect(() => cleanupAssets(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupAssets(), 'and a second call is still safe').not.toThrow();
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupAssets(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('the host registers it, cleanup is a no-op, and containment is assetAbs not host assertInProject', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const assetsSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'assets', 'assets.ts'), 'utf8');
    expect(
      /registerAssets\(\{ send, projectRoot, getWindow \}\)/.test(main),
      ['the host registers Assets at ready with the full bag', 'Assets is still inlined in the host'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /cleanupAssets\(\)/.test(main),
      ['and includes cleanupAssets in cleanupAll', 'the host never tears Assets down'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /function cleanupAssets\(\)(?::\s*void)? \{\}/.test(assetsSrc),
      ['cleanupAssets is a no-op — Assets owns no watcher or child', 'cleanup grew a body'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      !/from ['"]\.\/assertInProject/.test(assetsSrc) && !/require\(['"]\.\/assertInProject/.test(assetsSrc),
      ['Assets does not require host assertInProject', 'host containment leaked into Assets'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(/function assetAbs\(root(?::\s*string)?, rel(?::\s*string)?\)/.test(assetsSrc), 'Assets scopes to public/ and src/ via its own assetAbs').toBe(true);
    expect(!/openProjectRoot\s*=/.test(assetsSrc), 'Assets never writes identity').toBe(true);
    expect(!/new BrowserWindow/.test(assetsSrc), 'Assets does not construct a window').toBe(true);
    expect(!/fs\.watch/.test(assetsSrc), 'watchers stay off Assets').toBe(true);
  });

  test('every handle ignores renderer projectPath', () => {
    const assetsSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'assets', 'assets.ts'), 'utf8');
    expect(!/\{\s*projectPath/.test(assetsSrc), ['no handle destructures renderer projectPath', 'a handle still trusts the renderer path'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/requireRoot\(\)/.test(assetsSrc), 'handles read identity through requireRoot() instead').toBe(true);
  });

  test('upload picker is parented on getWindow, not a bare mainWindow reference', () => {
    const assetsSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'assets', 'assets.ts'), 'utf8');
    expect(!/\bmainWindow\b/.test(assetsSrc), 'Assets does not reach for the host window global').toBe(true);
    expect(/getWindow\(\)/.test(assetsSrc), 'the picker asks the bag for the window').toBe(true);
  });
});
