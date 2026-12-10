// @vitest-environment node
// Unit tests for the ipc.page.* and ipc.component.* typed seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import { ipcFake, makePageFakes } from '../../electron-renderer/platform/ipcFake';

beforeEach(() => {
  vi.stubGlobal('window', { bridge: { ...ipcFake } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ipc.page — invoke normalisation', () => {
  test('successful invoke returns { ok: true, value }', async () => {
    window!.bridge.readPage = () => Promise.resolve({ editable: true, model: { nodes: [] } });
    const result = await ipc.page.read('src/pages/index.astro');
    expect(result).toEqual({ ok: true, value: { editable: true, model: { nodes: [] } } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    window!.bridge.readPage = () => Promise.reject(new Error('file not found'));
    const result = await ipc.page.read('src/pages/missing.astro');
    expect(result).toEqual({ ok: false, error: { code: 'page/unknown', message: 'file not found' } });
  });
});

describe('ipc.page — subscription', () => {
  test('onMaybeChanged returns a callable unsubscribe function', () => {
    let unsubCalled = false;
    window!.bridge.onPageMaybeChanged = () => () => { unsubCalled = true; };
    const off = ipc.page.onMaybeChanged(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(unsubCalled).toBe(true);
  });
});

describe('makePageFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makePageFakes({
      readPage: () => Promise.resolve({ editable: false }),
    });
    expect(await stubs.readPage('/test.astro')).toEqual({ editable: false });
    expect(await stubs.writePage({ pagePath: '/test.astro', intents: [{ kind: 'set-page', model: { imports: [], nodes: [] } }], baseDigest: null })).toBeUndefined();
  });
});
