// @vitest-environment node
// Styles as a capability: register, no-op cleanup, no siblings. The seam is
// the two exports plus a plain Host bag — ipcMain is stubbed so register
// does not throw, and is not the thing under test.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';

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
  const m = require('../../electron/style/styles.ts');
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
const electronStub = {
  ipcMain: {
    handle() {},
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
  cleanupStyles();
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
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'main.ts'), 'utf8');
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'style', 'styles.ts'), 'utf8');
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
      /from '\.\.\/project\/assertInProject\.ts'/.test(stylesSrc),
      'Styles requires host assertInProject'
    ).toBe(true);
    expect(!/openProjectRoot\s*=/.test(stylesSrc), 'Styles never writes identity').toBe(true);
    expect(!/BrowserWindow/.test(stylesSrc), 'Styles does not construct a window').toBe(true);
    expect(!/fs\.watch/.test(stylesSrc), 'watchers stay off Styles').toBe(true);
  });

  test('every handle ignores renderer projectPath', () => {
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'style', 'styles.ts'), 'utf8');
    expect(!/\{\s*projectPath/.test(stylesSrc), ['no handle destructures renderer projectPath', 'a handle still trusts the renderer path'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/requireRoot\(\)/.test(stylesSrc), 'handles read identity through requireRoot() instead').toBe(true);
  });

  test('a css write and style:writeFile both send css:changed; no style:changed channel exists', () => {
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'style', 'styles.ts'), 'utf8');
    expect(!/style:changed/.test(stylesSrc), 'no new style:changed channel').toBe(true);
    const writeFileHandle = stylesSrc.slice(stylesSrc.indexOf("'style:writeFile'"));
    expect(/send\('css:changed', \{\}\)/.test(writeFileHandle), 'style:writeFile notifies css:changed').toBe(true);
    expect(!/assets:changed|cms:changed/.test(stylesSrc), 'no fs/assets/cms sends').toBe(true);
  });
});
