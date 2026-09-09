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
const Module = require('module') as typeof import('module');

const electronStub = {
  ipcMain: {
    handle() {},
    on() {},
  },
};
const realRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  return id === 'electron' ? electronStub : realRequire.apply(this, arguments as any);
};
const {
  registerStyles,
  cleanupStyles,
} = require('../electron/styles.js') as {
  registerStyles: (bag: {
    send: (channel: string, payload?: unknown) => void;
    projectRoot: () => string | null;
    getWindow: () => null;
  }) => void;
  cleanupStyles: () => void;
};
Module.prototype.require = realRequire;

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
    const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'styles.js'), 'utf8');
    expect(
      /registerStyles\(\{ send, projectRoot, getWindow \}\)/.test(main),
      ['the host registers Styles at ready with the full bag', 'Styles is still inlined in the host'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /cleanupStyles\(\)/.test(main),
      ['and includes cleanupStyles in cleanupAll', 'the host never tears Styles down'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /function cleanupStyles\(\) \{\}/.test(stylesSrc),
      ['cleanupStyles is a no-op — Styles owns no watcher or child', 'cleanup grew a body'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(/require\('\.\/assertInProject'\)/.test(stylesSrc), 'Styles requires host assertInProject').toBe(true);
    expect(!/openProjectRoot\s*=/.test(stylesSrc), 'Styles never writes identity').toBe(true);
    expect(!/BrowserWindow/.test(stylesSrc), 'Styles does not construct a window').toBe(true);
    expect(!/fs\.watch/.test(stylesSrc), 'watchers stay off Styles').toBe(true);
  });

  test('every handle ignores renderer projectPath', () => {
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'styles.js'), 'utf8');
    expect(!/\{\s*projectPath/.test(stylesSrc), ['no handle destructures renderer projectPath', 'a handle still trusts the renderer path'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/requireRoot\(\)/.test(stylesSrc), 'handles read identity through requireRoot() instead').toBe(true);
  });

  test('a css write and style:writeFile both send css:changed; no style:changed channel exists', () => {
    const stylesSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'styles.js'), 'utf8');
    expect(!/style:changed/.test(stylesSrc), 'no new style:changed channel').toBe(true);
    const writeFileHandle = stylesSrc.slice(stylesSrc.indexOf("'style:writeFile'"));
    expect(/send\('css:changed', \{\}\)/.test(writeFileHandle), 'style:writeFile notifies css:changed').toBe(true);
    expect(!/assets:changed|cms:changed/.test(stylesSrc), 'no fs/assets/cms sends').toBe(true);
  });
});
