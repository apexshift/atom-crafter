// @vitest-environment node
// Unit tests for the ipc.project.* typed seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import { ipcFake, makeProjectFakes } from '../../electron-renderer/platform/ipcFake';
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

describe('ipc.project — invoke normalisation', () => {
  test('successful invoke returns { ok: true, value }', async () => {
    bridge().scanProject = () => Promise.resolve({ pages: [], components: [] });
    const result = await ipc.project.scan('/home/user/my-site');
    expect(result).toEqual({ ok: true, value: { pages: [], components: [] } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().scanProject = () => Promise.reject(new Error('not found'));
    const result = await ipc.project.scan('/home/user/missing');
    expect(result).toEqual({ ok: false, error: { code: 'project/unknown', message: 'not found' } });
  });

  test('hasNodeModules returns boolean value', async () => {
    bridge().hasNodeModules = () => Promise.resolve(true);
    const result = await ipc.project.hasNodeModules('/home/user/my-site');
    expect(result).toEqual({ ok: true, value: true });
  });

  test('installDeps error is normalised', async () => {
    bridge().installDeps = () => Promise.reject(new Error('npm not found'));
    const result = await ipc.project.installDeps('/home/user/my-site');
    expect(result).toEqual({ ok: false, error: { code: 'project/unknown', message: 'npm not found' } });
  });

  test('watch resolves without error', async () => {
    bridge().watchProject = () => Promise.resolve(undefined);
    const result = await ipc.project.watch('/home/user/my-site');
    expect(result).toEqual({ ok: true, value: undefined });
  });

  test('pending returns project path on success', async () => {
    bridge().pendingProject = () => Promise.resolve('/home/user/my-site');
    const result = await ipc.project.pending();
    expect(result).toEqual({ ok: true, value: '/home/user/my-site' });
  });

  test('close resolves without error', async () => {
    bridge().closeProject = () => Promise.resolve(undefined);
    const result = await ipc.project.close(null);
    expect(result).toEqual({ ok: true, value: undefined });
  });

  test('cssLayers returns the marker', async () => {
    bridge().cssLayers = () => Promise.resolve(null);
    const result = await ipc.project.cssLayers();
    expect(result).toEqual({ ok: true, value: null });
  });

  test('writeCssLayers returns the previous marker', async () => {
    bridge().cssLayersWrite = () => Promise.resolve({ previous: null });
    const result = await ipc.project.writeCssLayers({ cssLayers: 1 });
    expect(result).toEqual({ ok: true, value: { previous: null } });
  });
});

describe('makeProjectFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeProjectFakes({
      scanProject: () => Promise.resolve({ pages: [{ name: 'index.astro' }] }),
    });
    expect(await stubs.scanProject()).toEqual({ pages: [{ name: 'index.astro' }] });
    expect(await stubs.hasNodeModules()).toBeUndefined();
  });
});
