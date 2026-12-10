// @vitest-environment node
// Unit tests for the ipc.git.* and ipc.preview.* typed seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import { ipcFake, makeGitFakes, makePreviewFakes } from '../../electron-renderer/platform/ipcFake';
import type { BridgeApi } from '../../shared/bridgeApi';

function bridge(): BridgeApi {
  const w: unknown = globalThis.window;
  if (typeof w !== 'object') throw new Error('no window');
  if (w === null) throw new Error('null window');
  const a: unknown = (w as Record<string, unknown>).bridge;
  if (typeof a !== 'object') throw new Error("no bridge");
  if (a === null) throw new Error("null bridge");
  return a as BridgeApi;
}

beforeEach(() => {
  vi.stubGlobal('window', { bridge: { ...ipcFake } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ipc.git — invoke normalisation', () => {
  test('successful invoke returns { ok: true, value }', async () => {
    bridge().gitInfo = () => Promise.resolve({ isRepo: true, branch: 'main', ahead: 0 });
    const result = await ipc.git.info('/tmp/proj');
    expect(result).toEqual({ ok: true, value: { isRepo: true, branch: 'main', ahead: 0 } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().gitInfo = () => Promise.reject(new Error('not a git repo'));
    const result = await ipc.git.info('/tmp/proj');
    expect(result).toEqual({ ok: false, error: { code: 'git/unknown', message: 'not a git repo' } });
  });
});

describe('ipc.git — checkout error normalisation', () => {
  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().gitCheckout = () => Promise.reject(new Error('checkout failed'));
    const result = await ipc.git.checkout({ projectPath: '/tmp/proj', branch: 'main' });
    expect(result).toEqual({ ok: false, error: { code: 'git/unknown', message: 'checkout failed' } });
  });
});

describe('ipc.preview — invoke normalisation', () => {
  test('successful invoke returns { ok: true, value }', async () => {
    bridge().previewAtCommit = () => Promise.resolve({ url: 'http://localhost:4322' });
    const result = await ipc.preview.atCommit(undefined);
    expect(result).toEqual({ ok: true, value: { url: 'http://localhost:4322' } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().previewAtCommit = () => Promise.reject(new Error('worktree failed'));
    const result = await ipc.preview.atCommit(undefined);
    expect(result).toEqual({ ok: false, error: { code: 'preview/unknown', message: 'worktree failed' } });
  });
});

describe('makeGitFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeGitFakes({
      gitInfo: () => Promise.resolve({ isRepo: true, branch: 'feature/x', ahead: 1 }),
    });
    expect(await stubs.gitInfo()).toEqual({ isRepo: true, branch: 'feature/x', ahead: 1 });
    expect(await stubs.gitStatus({ projectPath: '/tmp/proj' })).toBeUndefined();
  });
});

describe('makePreviewFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makePreviewFakes({
      previewAtCommit: () => Promise.resolve({ url: 'http://localhost:4323' }),
    });
    expect(await stubs.previewAtCommit()).toEqual({ url: 'http://localhost:4323' });
    expect(await stubs.previewStop()).toBeUndefined();
  });
});
