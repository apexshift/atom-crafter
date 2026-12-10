// @vitest-environment node
// Unit tests for the ipc.cms.* and ipc.content.* typed seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import { ipcFake, makeCmsFakes, makeContentFakes } from '../../electron-renderer/platform/ipcFake';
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

describe('ipc.cms — invoke normalisation', () => {
  test('successful list returns { ok: true, value }', async () => {
    bridge().listCms = () => Promise.resolve({ files: [{ rel: 'data/posts.json' }] });
    const result = await ipc.cms.list('/tmp/proj');
    expect(result).toEqual({ ok: true, value: { files: [{ rel: 'data/posts.json' }] } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().listCms = () => Promise.reject(new Error('no cms'));
    const result = await ipc.cms.list('/tmp/proj');
    expect(result).toEqual({ ok: false, error: { code: 'cms/unknown', message: 'no cms' } });
  });

  test('setMeta successful invoke returns { ok: true, value }', async () => {
    bridge().setCmsMeta = () => Promise.resolve({ ok: true });
    const result = await ipc.cms.setMeta({ projectPath: '/tmp/proj', rel: 'data/posts.json', fields: {} });
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });
});

describe('ipc.cms — onChanged subscription', () => {
  test('onChanged returns a callable unsubscribe function', () => {
    let subscribed = false;
    let unsubscribed = false;
    bridge().onCmsChanged = (cb: () => void) => {
      subscribed = true;
      return () => { unsubscribed = true; };
    };
    const off = ipc.cms.onChanged(() => {});
    expect(subscribed).toBe(true);
    expect(typeof off).toBe('function');
    off();
    expect(unsubscribed).toBe(true);
  });
});

describe('ipc.content — invoke normalisation', () => {
  test('successful collections returns { ok: true, value }', async () => {
    const data = { collections: [{ name: 'blog' }] };
    bridge().contentCollections = () => Promise.resolve(data);
    const result = await ipc.content.collections('/project');
    expect(result).toEqual({ ok: true, value: data });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().contentCollections = () => Promise.reject(new Error('not found'));
    const result = await ipc.content.collections('/project');
    expect(result).toEqual({ ok: false, error: { code: 'content/unknown', message: 'not found' } });
  });

  test('sampleEntry successful invoke returns { ok: true, value }', async () => {
    const entry = { title: 'Hello' };
    bridge().sampleEntry = () => Promise.resolve({ entry });
    const result = await ipc.content.sampleEntry({ devUrl: 'http://localhost:4321', name: 'blog' });
    expect(result).toEqual({ ok: true, value: { entry } });
  });

  test('sampleEntry thrown error returns { ok: false, error }', async () => {
    bridge().sampleEntry = () => Promise.reject(new Error('dev server offline'));
    const result = await ipc.content.sampleEntry({ devUrl: 'http://localhost:4321', name: 'blog' });
    expect(result).toEqual({ ok: false, error: { code: 'content/unknown', message: 'dev server offline' } });
  });
});

describe('makeCmsFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeCmsFakes({
      listCms: () => Promise.resolve({ files: [{ rel: 'data/articles.json' }] }),
    });
    expect(await stubs.listCms('/tmp/proj')).toEqual({ files: [{ rel: 'data/articles.json' }] });
    expect(await stubs.readCms({ projectPath: '/tmp/proj', rel: 'data/articles.json' })).toBeUndefined();
  });
});

describe('makeContentFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeContentFakes({
      contentCollections: () => Promise.resolve({ collections: [{ name: 'posts' }] }),
    });
    expect(await stubs.contentCollections('/tmp/proj')).toEqual({ collections: [{ name: 'posts' }] });
    expect(await stubs.sampleEntry()).toBeUndefined();
  });
});
