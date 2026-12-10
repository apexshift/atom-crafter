// @vitest-environment node
// Unit tests for the ipc.assets.*, ipc.src.*, and ipc.style.* typed seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import { ipcFake, makeAssetsFakes, makeSrcFakes, makeStyleFakes } from '../../electron-renderer/platform/ipcFake';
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

describe('ipc.assets — invoke normalisation', () => {
  test('successful invoke returns { ok: true, value }', async () => {
    bridge().listAssets = () =>
      Promise.resolve({ entries: [{ rel: 'public/logo.png', name: 'logo.png', parent: 'public', isDir: false, size: 1024 }], missing: false });
    const result = await ipc.assets.list('/tmp/proj');
    expect(result).toEqual({
      ok: true,
      value: { entries: [{ rel: 'public/logo.png', name: 'logo.png', parent: 'public', isDir: false, size: 1024 }], missing: false },
    });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().listAssets = () => Promise.reject(new Error('disk read failed'));
    const result = await ipc.assets.list('/tmp/proj');
    expect(result).toEqual({ ok: false, error: { code: 'assets/unknown', message: 'disk read failed' } });
  });
});

describe('ipc.assets — sync wrapper', () => {
  test('getFilePath returns the path directly (no Result)', () => {
    const mockFile = new File([], 'upload.png');
    bridge().getFilePath = () => '/tmp/upload.png';
    const path = ipc.assets.getFilePath(mockFile);
    expect(path).toBe('/tmp/upload.png');
  });

  test('getFilePath returns null when bridge returns null', () => {
    const mockFile = new File([], 'upload.png');
    bridge().getFilePath = () => null;
    const path = ipc.assets.getFilePath(mockFile);
    expect(path).toBeNull();
  });
});

describe('ipc.assets — subscription', () => {
  test('onChanged returns a callable unsubscribe function', () => {
    let unsubCalled = false;
    bridge().onAssetsChanged = () => () => { unsubCalled = true; };
    const off = ipc.assets.onChanged(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(unsubCalled).toBe(true);
  });
});

describe('ipc.src — invoke normalisation', () => {
  test('successful invoke returns { ok: true, value }', async () => {
    bridge().readSourceText = () => Promise.resolve('const x = 1;');
    const result = await ipc.src.readText(undefined);
    expect(result).toEqual({ ok: true, value: 'const x = 1;' });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().readSourceText = () => Promise.reject(new Error('file missing'));
    const result = await ipc.src.readText(undefined);
    expect(result).toEqual({ ok: false, error: { code: 'src/unknown', message: 'file missing' } });
  });
});

describe('ipc.style — invoke normalisation', () => {
  test('successful invoke returns { ok: true, value }', async () => {
    bridge().readStyleFile = () => Promise.resolve({ css: 'body { color: red; }' });
    const result = await ipc.style.readFile('/tmp/proj/styles.css');
    expect(result).toEqual({ ok: true, value: { css: 'body { color: red; }' } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().readStyleFile = () => Promise.reject(new Error('style not found'));
    const result = await ipc.style.readFile('/tmp/proj/styles.css');
    expect(result).toEqual({ ok: false, error: { code: 'style/unknown', message: 'style not found' } });
  });
});

describe('makeAssetsFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeAssetsFakes({
      listAssets: () =>
        Promise.resolve({
          entries: [{ rel: 'public/bg.jpg', name: 'bg.jpg', parent: 'public', isDir: false }],
          missing: false,
        }),
    });
    expect(await stubs.listAssets('/tmp/proj')).toEqual({
      entries: [{ rel: 'public/bg.jpg', name: 'bg.jpg', parent: 'public', isDir: false }],
      missing: false,
    });
    expect(await stubs.readAssetText({ rel: 'public/a.txt' })).toBeUndefined();
  });
});

describe('makeSrcFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeSrcFakes({
      readSourceText: () => Promise.resolve('export const X = 1;'),
    });
    expect(await stubs.readSourceText()).toBe('export const X = 1;');
    expect(await stubs.writeSourceText()).toBeUndefined();
  });
});

describe('makeStyleFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeStyleFakes({
      readStyleFile: () => Promise.resolve({ css: 'h1 { font-size: 2rem; }' }),
    });
    expect(await stubs.readStyleFile('/tmp/proj/a.css')).toEqual({ css: 'h1 { font-size: 2rem; }' });
    expect(await stubs.writeStyleFile({ filePath: '/tmp/proj/a.css', css: 'x', baseDigest: null })).toBeUndefined();
  });
});
