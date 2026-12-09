// @vitest-environment node
// Content as a capability: register, cleanup, no siblings. The seam is the
// two exports plus a plain Host bag — ipcMain is stubbed so register does
// not throw, and is not the thing under test.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import Module from 'module';
import { afterEach, describe, expect, test } from 'vitest';
import type { RegisterContentBag } from '../../electron-main/content/content.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);
// content.ts imports 'electron' at module scope; loading it as source (via
// the same CJS transpile hook test/loadPreload.ts uses) is what lets the
// require-hook below intercept that import before Node resolves the real
// (unavailable outside Electron) package.
const tsLoader: { install(): void; restore(): void } = require('../loadElectronTs.cjs');

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;
const ipcHandlers = new Map<string, Handler>();

tsLoader.install();
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: Handler) {
      ipcHandlers.set(channel, fn);
    },
    on() {},
  },
};
const realRequire = Module.prototype.require;
Module.prototype.require = function (this: Module, id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};
const { registerContent, cleanupContent }: {
  registerContent: (bag: RegisterContentBag) => void;
  cleanupContent: () => void;
} = require('../../electron-main/content/content.ts');
Module.prototype.require = realRequire;
tsLoader.restore();

function bag(overrides: Partial<RegisterContentBag> = {}): RegisterContentBag {
  return {
    send: overrides.send || (() => {}),
    projectRoot: overrides.projectRoot || (() => null),
    getWindow: overrides.getWindow ?? (() => null),
  };
}

afterEach(() => {
  cleanupContent();
});

function handler(channel: string): Handler {
  const fn = ipcHandlers.get(channel);
  if (!fn) throw new Error(`${channel} was not registered`);
  return fn;
}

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
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const contentSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'content', 'content.ts'), 'utf8');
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
    const contentSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'content', 'content.ts'), 'utf8');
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

  test('a malformed payload is rejected before the handler runs, naming the channel and the field', async () => {
    registerContent(bag());
    await expect(handler('content:entries')(null, { name: 42 })).rejects.toThrow('content:entries: name must be a string');
    await expect(handler('content:entries')(null, undefined)).rejects.toThrow('content:entries: payload must be an object');
    await expect(
      handler('content:writeEntry')(null, { entry: { file: 'a.md', locator: 'id' }, edits: [] })
    ).rejects.toThrow('content:writeEntry: entry.locator must be an array');
    await expect(
      handler('content:writeEntry')(null, { entry: { file: 'a.md' }, edits: [{ path: [null] }] })
    ).rejects.toThrow('content:writeEntry: edits[0].path[0] must be a string or a number');
    await expect(
      handler('content:createEntry')(null, { name: 'posts', format: 5 })
    ).rejects.toThrow('content:createEntry: format must be a string');
    await expect(handler('content:validate')(null, { projectPath: 7, collection: 'posts' })).rejects.toThrow(
      'content:validate: projectPath must be a string'
    );
  });

  test('a well-formed payload reaches the handler, which still needs an open project', async () => {
    registerContent(bag());
    await expect(handler('content:entries')(null, { projectPath: '/elsewhere', name: 'posts' })).rejects.toThrow('No project is open.');
    await expect(handler('content:collections')(null, '/elsewhere')).rejects.toThrow('No project is open.');
    await expect(handler('content:config')(null, undefined)).rejects.toThrow('No project is open.');
    await expect(
      handler('content:writeEntry')(null, { entry: { file: 'a.md', locator: null }, edits: null, body: undefined })
    ).rejects.toThrow('No project is open.');
    await expect(handler('content:sampleEntry')(null, { devUrl: '', name: 0 })).rejects.toThrow('No project is open.');
  });

  test('content:sampleEntry answers no sample without a dev server or a collection name', async () => {
    registerContent(bag({ projectRoot: () => '/project' }));
    expect(await handler('content:sampleEntry')(null, { name: 'posts' })).toEqual({ entry: null });
    expect(await handler('content:sampleEntry')(null, { devUrl: 'http://localhost:4321', name: '' })).toEqual({ entry: null });
  });

  test('content:writeEntry sends cms:changed only when the write actually changed the file; no content:changed channel exists', () => {
    const contentSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'content', 'content.ts'), 'utf8');
    expect(!/content:changed/.test(contentSrc), 'no new content:changed channel').toBe(true);
    const writeEntryHandle = contentSrc.slice(
      contentSrc.indexOf("'content:writeEntry'"),
      contentSrc.indexOf("'content:validate'")
    );
    expect(/if \(result\.changed\) send\('cms:changed', \{\}\)/.test(writeEntryHandle), 'content:writeEntry notifies cms:changed only on a real change').toBe(true);
  });
});
