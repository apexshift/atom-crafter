// @vitest-environment node
// Project watch as a capability: register, stamp, cleanup. The seam is the
// three exports plus a plain Host bag -- ipcMain is stubbed so register does
// not throw, and is not the thing under test.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test, vi } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);
type NodeModule = typeof import('module') & { prototype: { require: (id: string) => unknown } };
function requireNodeModule(): NodeModule {
  const _m = require('module');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as NodeModule;
}
const Module = requireNodeModule();
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

installTsLoader();
const electronStub = {
  ipcMain: {
    handle() {},
    on() {},
  },
};
const realRequire = Module.prototype.require;
Module.prototype.require = function (this: unknown, id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};
type WatchModule = {
  registerWatch: (bag: {
    send: (channel: string, payload?: unknown) => void;
    projectRoot: () => string | null;
    getWindow: () => null;
  }) => void;
  cleanupWatch: () => void;
  markSelfWrite: (p: string) => void;
};
function requireWatch(): WatchModule {
  const _m = require('../../electron/project/watch.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as WatchModule;
}
const { registerWatch, cleanupWatch, markSelfWrite } = requireWatch();
Module.prototype.require = realRequire;
restoreTsLoader();

type Send = { channel: string; payload: unknown };
const sent: Send[] = [];

function bag(overrides: Partial<{
  send: (channel: string, payload?: unknown) => void;
  projectRoot: () => string | null;
  getWindow: () => null;
}> = {}) {
  return {
    send: overrides.send || ((channel: string, payload?: unknown) => {
      sent.push({ channel, payload });
    }),
    projectRoot: overrides.projectRoot || (() => null),
    getWindow: overrides.getWindow || (() => null),
  };
}

afterEach(() => {
  cleanupWatch();
  vi.useRealTimers();
  sent.length = 0;
});

describe("watch -- the project's files, as a capability", () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerWatch(bag());
    expect(() => cleanupWatch(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupWatch(), 'and a second call is still safe').not.toThrow();
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupWatch(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('a stamp coalesces page:maybe-changed as an in-app write', () => {
    vi.useFakeTimers();
    registerWatch(bag());
    markSelfWrite('/tmp/missing-page.astro');
    markSelfWrite('/tmp/missing-page.astro');
    expect(sent.length === 0, ['two stamps in a burst do not send yet', JSON.stringify(sent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(sent.length === 1, ['the burst becomes one send', JSON.stringify(sent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sent[0].channel === 'page:maybe-changed', ['on the page channel', JSON.stringify(sent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const payload0 = sent[0].payload;
    const external0 = (typeof payload0 === "object" && payload0 !== null && "external" in payload0) ? (payload0 as { external: boolean }).external : undefined;
    expect(payload0 != null && external0 === false, ["marked as the app's own write", JSON.stringify(sent[0].payload)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!sent.some((s) => s.channel === 'cms:changed' || s.channel === 'assets:changed' || s.channel === 'css:changed' || s.channel === 'fs:changed'), ['and no other *:changed rides along', JSON.stringify(sent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('cleanup cancels a pending send', () => {
    vi.useFakeTimers();
    registerWatch(bag());
    markSelfWrite('/tmp/page.astro');
    cleanupWatch();
    vi.advanceTimersByTime(1000);
    expect(sent.length === 0, ['a closed project does not emit after teardown', JSON.stringify(sent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('start uses the open project, not the renderer path', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'project', 'watch.ts'), 'utf8');
    const at = src.indexOf('function registerWatch');
    const handler = src.slice(at, src.indexOf('function cleanupWatch'));
    expect(at !== -1, 'start is bound inside Watch').toBe(true);
    expect(/_projectPath/.test(handler) && /const root = projectRoot\(\);/.test(handler), ['start reads identity, not the payload', handler.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/if \(!root\) return \{ ok: false \};/.test(handler), 'nothing open is not ok').toBe(true);
    expect(/if \(!fs\.existsSync\(srcDir\)\) return \{ ok: false \};/.test(handler), 'and neither is a project with no src/').toBe(true);
    expect(/if \(fs\.existsSync\(publicDir\)\)/.test(handler), 'missing public/ is still ok').toBe(true);
    expect(/stopWatchers\(\)/.test(handler), 'restart is close-then-open').toBe(true);
  });

  test('the host registers it, and Watch does not photograph', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'main.ts'), 'utf8');
    const watch = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'project', 'watch.ts'), 'utf8');
    expect(/registerWatch\(\{ send, projectRoot, getWindow \}\)/.test(main), ['the host registers Watch at ready with the full bag', 'Watch is still inlined in the host'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/cleanupWatch\(\)/.test(main), ['and tears it down through cleanupAll', 'the host still closes watchers itself'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Every writer has since moved off the host into its own capability --
    // main.ts no longer writes files directly, so the sibling is called from
    // Project on disk (the last one folded in) rather than from here.
    const project = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'project', 'project.ts'), 'utf8');
    expect(!/markSelfWrite/.test(main), 'the host has no writers of its own left to stamp').toBe(true);
    expect(
      /markSelfWrite/.test(project) && /from '\.\/watch\.ts'/.test(project),
      ['remaining writers call the sibling', 'writers still stamp a local function'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(!/scheduleThumb/.test(watch), ['Watch does not schedule recents thumbs', 'photographing leaked into Watch'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/openProjectRoot\s*=/.test(watch), 'Watch never writes identity').toBe(true);
  });
});
