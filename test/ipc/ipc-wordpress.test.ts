// @vitest-environment node
// Unit tests for the ipc.wordpress.* typed seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import { ipcFake, makeWordpressFakes } from '../../electron-renderer/platform/ipcFake';
import type { BridgeApi } from '../../shared/bridgeApi';

function bridge(): BridgeApi {
  const w: unknown = globalThis.window;
  if (typeof w !== 'object') throw new Error('no window');
  if (w === null) throw new Error('null window');
  const a: unknown = (w as Record<string, unknown>).bridge;
  if (typeof a !== 'object') throw new Error('no bridge');
  if (a === null) throw new Error('null bridge');
  return a as BridgeApi;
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
    bridge().wordpressTest = () => Promise.resolve(data);
    const result = await ipc.wordpress.test({ url: 'https://example.com' });
    expect(result).toEqual({ ok: true, value: data });
  });

  test('failed test (not-wordpress) returns { ok: true, value: { ok: false } }', async () => {
    const data = { ok: false as const, kind: 'not-wordpress' as const };
    bridge().wordpressTest = () => Promise.resolve(data);
    const result = await ipc.wordpress.test({ url: 'https://example.com' });
    expect(result).toEqual({ ok: true, value: data });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().wordpressTest = () => Promise.reject(new Error('network failure'));
    const result = await ipc.wordpress.test({ url: 'https://example.com' });
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'network failure' } });
  });
});

describe('ipc.wordpress.save — invoke normalisation', () => {
  test('successful save returns { ok: true, value }', async () => {
    bridge().wordpressSave = () => Promise.resolve({ ok: true });
    const result = await ipc.wordpress.save({
      url: 'https://example.com',
      contentTypes: [{ restBase: 'posts', label: 'Posts' }],
    });
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().wordpressSave = () => Promise.reject(new Error('no project open'));
    const result = await ipc.wordpress.save({
      url: 'https://example.com',
      contentTypes: [],
    });
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'no project open' } });
  });
});

describe('ipc.wordpress.collections — invoke normalisation', () => {
  test('returns entries wrapped in Result for a successful fetch', async () => {
    const data = { entries: [{ id: 1, title: 'Post One', slug: 'post-one' }], total: 1 };
    bridge().wordpressCollections = () => Promise.resolve(data);
    const result = await ipc.wordpress.collections({ sourceId: 'src-1', restBase: 'posts' });
    expect(result).toEqual({ ok: true, value: data });
  });

  test('flattened fields are preserved in the returned entries', async () => {
    const data = { entries: [{ id: 1, title: 'Post One', content: '<p>Hello</p>', excerpt: 'Hello', slug: 'post-one', date: '2024-01-01', link: 'https://example.com/post-one', status: 'publish' }], total: 1 };
    bridge().wordpressCollections = () => Promise.resolve(data);
    const result = await ipc.wordpress.collections({ sourceId: 'src-1', restBase: 'posts' });
    if (!result.ok) throw new Error('expected ok');
    expect(result.value.entries[0]!['title']).toBe('Post One');
    expect(result.value.entries[0]!['content']).toBe('<p>Hello</p>');
  });

  test('unreachable source returns { ok: false, error } with host-unreachable kind', async () => {
    bridge().wordpressCollections = () => Promise.reject(new Error('host-unreachable'));
    const result = await ipc.wordpress.collections({ sourceId: 'src-1', restBase: 'posts' });
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'host-unreachable' } });
  });

  test('thrown error returns { ok: false, error }', async () => {
    bridge().wordpressCollections = () => Promise.reject(new Error('fetch failed'));
    const result = await ipc.wordpress.collections({ sourceId: 'src-1', restBase: 'posts' });
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'fetch failed' } });
  });
});

describe('ipc.wordpress.inferSchema — invoke normalisation', () => {
  test('successful inference returns { ok: true, value: { ok: true, schema } }', async () => {
    const schema = { mappings: [], inferredAt: '2024-01-01T00:00:00.000Z' };
    bridge().wordpressInferSchema = () => Promise.resolve({ ok: true as const, schema });
    const result = await ipc.wordpress.inferSchema({ sourceId: 'src-1', restBase: 'posts' });
    expect(result).toEqual({ ok: true, value: { ok: true, schema } });
  });

  test('no-entries response normalises to { ok: true, value: { ok: false, kind: "no-entries" } }', async () => {
    bridge().wordpressInferSchema = () => Promise.resolve({ ok: false as const, kind: 'no-entries' as const });
    const result = await ipc.wordpress.inferSchema({ sourceId: 'src-1', restBase: 'posts' });
    expect(result).toEqual({ ok: true, value: { ok: false, kind: 'no-entries' } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().wordpressInferSchema = () => Promise.reject(new Error('source not found'));
    const result = await ipc.wordpress.inferSchema({ sourceId: 'src-1', restBase: 'posts' });
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'source not found' } });
  });
});

describe('ipc.wordpress.saveSchema — invoke normalisation', () => {
  const schema = { mappings: [], inferredAt: '2024-01-01T00:00:00.000Z' };

  test('successful save passes sourceId, restBase, and schema through', async () => {
    let captured: unknown;
    bridge().wordpressSaveSchema = (payload) => { captured = payload; return Promise.resolve({ ok: true }); };
    await ipc.wordpress.saveSchema({ sourceId: 'src-1', restBase: 'posts', schema });
    expect(captured).toEqual({ sourceId: 'src-1', restBase: 'posts', schema });
  });

  test('successful save returns { ok: true, value: { ok: true } }', async () => {
    bridge().wordpressSaveSchema = () => Promise.resolve({ ok: true });
    const result = await ipc.wordpress.saveSchema({ sourceId: 'src-1', restBase: 'posts', schema });
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().wordpressSaveSchema = () => Promise.reject(new Error('no project open'));
    const result = await ipc.wordpress.saveSchema({ sourceId: 'src-1', restBase: 'posts', schema });
    expect(result).toEqual({ ok: false, error: { code: 'wordpress/unknown', message: 'no project open' } });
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

  test('wordpressCollections default stub returns empty entries', async () => {
    const stubs = makeWordpressFakes();
    expect(await stubs.wordpressCollections({ sourceId: 'src-1', restBase: 'posts' })).toEqual({ entries: [], total: 0 });
  });

  test('wordpressInferSchema default stub resolves undefined', async () => {
    const stubs = makeWordpressFakes();
    expect(await stubs.wordpressInferSchema({ sourceId: 'src-1', restBase: 'posts' })).toBeUndefined();
  });

  test('wordpressSaveSchema default stub resolves undefined', async () => {
    const stubs = makeWordpressFakes();
    const schema = { mappings: [], inferredAt: '2024-01-01T00:00:00.000Z' };
    expect(await stubs.wordpressSaveSchema({ sourceId: 'src-1', restBase: 'posts', schema })).toBeUndefined();
  });
});
