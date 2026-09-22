// @vitest-environment node
// Content as a capability: register, cleanup, no siblings. The seam is the
// two exports plus a plain Host bag — ipcMain is stubbed so register does
// not throw, and is not the thing under test.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);
const Module = require('module') as typeof import('module');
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
const realRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  return id === 'electron' ? electronStub : realRequire.apply(this, arguments as any);
};
const {
  registerContent,
  cleanupContent,
} = require('../../electron/content/content.ts') as {
  registerContent: (bag: {
    send: (channel: string, payload?: unknown) => void;
    projectRoot: () => string | null;
    getWindow: () => null;
  }) => void;
  cleanupContent: () => void;
};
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
  cleanupContent();
});

describe('content — content:* handles, as a capability', () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerContent(bag());
    expect(() => cleanupContent(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupContent(), 'and a second call is still safe').not.toThrow();
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupContent(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('cleanup does not consult projectRoot() — a leftover config child for a closed project still dies', () => {
    registerContent(bag({ projectRoot: () => { throw new Error('projectRoot() must not be read by cleanup'); } }));
    expect(() => cleanupContent()).not.toThrow();
  });

  test('the host registers it, cleanup tears down config children, and cms:* stays off Content', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'main.ts'), 'utf8');
    const contentSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'content', 'content.ts'), 'utf8');
    expect(
      /registerContent\(\{ send, projectRoot, getWindow \}\)/.test(main),
      ['the host registers Content at ready with the full bag', 'Content is still inlined in the host'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /cleanupContent\(\)/.test(main) && !/stopAllServices\(\)/.test(main),
      ['cleanupAll calls cleanupContent, not stopAllServices directly', 'the host still tears content-config children down itself'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /function cleanupContent\(\)(?::\s*void)? \{\n  stopAllServices\(\);\n\}/.test(contentSrc),
      'cleanupContent kills leftover content-config children via stopAllServices'
    ).toBe(true);
    expect(
      !/ipcMain\.handle\('cms:/.test(contentSrc),
      'Content does not bind cms:* — JSON/JS CMS collections stay on Project on disk'
    ).toBe(true);
    expect(!/openProjectRoot\s*=/.test(contentSrc), 'Content never writes identity').toBe(true);
    expect(!/BrowserWindow/.test(contentSrc), 'Content does not construct a window').toBe(true);
  });

  test('every handle ignores renderer projectPath and reads identity through requireRoot()', () => {
    const contentSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'content', 'content.ts'), 'utf8');
    expect(
      !/\{\s*projectPath/.test(contentSrc),
      ['no handle destructures renderer projectPath', 'a handle still trusts the renderer path'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(/requireRoot\(\)/.test(contentSrc), 'handles read identity through requireRoot() instead').toBe(true);
    const sampleEntryHandle = contentSrc.slice(contentSrc.indexOf("'content:sampleEntry'"));
    expect(
      /requireRoot\(\)/.test(sampleEntryHandle.slice(0, sampleEntryHandle.indexOf('});'))),
      'content:sampleEntry still requires an open project even though it only reads devUrl'
    ).toBe(true);
  });

  test('content:writeEntry sends cms:changed only when the write actually changed the file; no content:changed channel exists', () => {
    const contentSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'content', 'content.ts'), 'utf8');
    expect(!/content:changed/.test(contentSrc), 'no new content:changed channel').toBe(true);
    const writeEntryHandle = contentSrc.slice(
      contentSrc.indexOf("'content:writeEntry'"),
      contentSrc.indexOf("'content:validate'")
    );
    expect(/if \(result\.changed\) send\('cms:changed', \{\}\)/.test(writeEntryHandle), 'content:writeEntry notifies cms:changed only on a real change').toBe(true);
  });
});
