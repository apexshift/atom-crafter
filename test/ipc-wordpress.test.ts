// @vitest-environment node
// Unit tests for the ipc.wordpress.* typed seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../src/ipc/ipc';
import { ipcFake, makeWordpressFakes } from '../src/ipc/ipcFake';
import type { AvbBridge } from '../shared/bridgeApi';

function avb(): AvbBridge {
  const w: unknown = globalThis.window;
  if (typeof w !== 'object') throw new Error('no window');
  if (w === null) throw new Error('null window');
  const a: unknown = (w as Record<string, unknown>).bridge;
  if (typeof a !== 'object') throw new Error('no bridge');
  if (a === null) throw new Error('null bridge');
  return a as AvbBridge;
}

beforeEach(() => {
  vi.stubGlobal('window', { bridge: { ...ipcFake } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ipc.wordpress.test — invoke normalisation', () => {
  test('successful test returns { ok: true, value }', async () => {
    const data = { ok: true as const, contentTypes: [{ restBase: 'posts', label: 'Posts' }] };
    avb().wordpressTest = () => Promise.resolve(data);
    const result = await ipc.wordpress.test({ url: 'https://example.com' });
    expect(result).toEqual({ ok: true, value: data });
  });

  test('failed test (not-wordpress) returns { ok: true, value: { ok: false } }', async () => {
    const data = { ok: false as const, kind: 'not-wordpress' as const };
    avb().wordpressTest = () => Promise.resolve(data);
    const result = await ipc.wordpress.test({ url: 'https://example.com' });
    expect(result).toEqual({ ok: true, value: data });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    avb().wordpressTest = () => Promise.reject(new Error('network failure'));
    const result = await ipc.wordpress.test({ url: 'https://example.com' });
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'network failure' } });
  });
});

describe('ipc.wordpress.save — invoke normalisation', () => {
  test('successful save returns { ok: true, value }', async () => {
    avb().wordpressSave = () => Promise.resolve({ ok: true });
    const result = await ipc.wordpress.save({
      url: 'https://example.com',
      contentTypes: [{ restBase: 'posts', label: 'Posts' }],
    });
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    avb().wordpressSave = () => Promise.reject(new Error('no project open'));
    const result = await ipc.wordpress.save({
      url: 'https://example.com',
      contentTypes: [],
    });
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'no project open' } });
  });
});

describe('ipc.wordpress.collections — invoke normalisation', () => {
  test('returns collections wrapped in Result', async () => {
    const data = { collections: [{ name: 'Posts', restBase: 'posts', items: [] }] };
    avb().wordpressCollections = () => Promise.resolve(data);
    const result = await ipc.wordpress.collections();
    expect(result).toEqual({ ok: true, value: data });
  });

  test('thrown error returns { ok: false, error }', async () => {
    avb().wordpressCollections = () => Promise.reject(new Error('fetch failed'));
    const result = await ipc.wordpress.collections();
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'fetch failed' } });
  });
});

describe('makeWordpressFakes', () => {
  test('override one stub without touching the others', async () => {
    const data = { ok: true as const, contentTypes: [{ restBase: 'posts', label: 'Posts' }] };
    const stubs = makeWordpressFakes({
      wordpressTest: () => Promise.resolve(data),
    });
    expect(await stubs.wordpressTest({ url: 'https://example.com' })).toEqual(data);
    expect(await stubs.wordpressSave({ url: 'https://example.com', contentTypes: [] })).toBeUndefined();
  });

  test('wordpressCollections default stub returns empty collections', async () => {
    const stubs = makeWordpressFakes();
    expect(await stubs.wordpressCollections()).toEqual({ collections: [] });
  });
});
