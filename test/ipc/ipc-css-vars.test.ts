// @vitest-environment node
// Unit tests for the ipc.css.* typed seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import { ipcFake, makeCssFakes } from '../../electron-renderer/platform/ipcFake';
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

describe('ipc.css — invoke normalisation', () => {
  test('successful variables returns { ok: true, value }', async () => {
    const data = { files: [], values: { '--color-primary': '#fff' } };
    bridge().cssVariables = () => Promise.resolve(data);
    const result = await ipc.css.variables('/tmp/proj');
    expect(result).toEqual({ ok: true, value: data });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().cssVariables = () => Promise.reject(new Error('no css file'));
    const result = await ipc.css.variables('/tmp/proj');
    expect(result).toEqual({ ok: false, error: { code: 'css/unknown', message: 'no css file' } });
  });

  test('setVariable successful invoke returns { ok: true, value }', async () => {
    bridge().setCssVariable = () => Promise.resolve({ ok: true });
    const result = await ipc.css.setVariable({ file: 'vars.css', valueStart: 10, valueEnd: 15, value: '#000' });
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });

  test('addSection thrown error returns { ok: false, error }', async () => {
    bridge().addCssSection = () => Promise.reject(new Error('write failed'));
    const result = await ipc.css.addSection({ file: 'vars.css', selector: ':root', title: 'Typography' });
    expect(result).toEqual({ ok: false, error: { code: 'css/unknown', message: 'write failed' } });
  });
});

describe('ipc.css — onChanged subscription', () => {
  test('onChanged returns a callable unsubscribe function', () => {
    let subscribed = false;
    let unsubscribed = false;
    bridge().onCssChanged = (cb: () => void) => {
      subscribed = true;
      return () => { unsubscribed = true; };
    };
    const off = ipc.css.onChanged(() => {});
    expect(subscribed).toBe(true);
    expect(typeof off).toBe('function');
    off();
    expect(unsubscribed).toBe(true);
  });
});

describe('makeCssFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeCssFakes({
      cssVariables: () => Promise.resolve({ files: [], values: { '--spacing': '8px' } }),
    });
    expect(await stubs.cssVariables('/tmp/proj')).toEqual({ files: [], values: { '--spacing': '8px' } });
    expect(await stubs.setCssVariable({ file: 'a.css', valueStart: 0, valueEnd: 5, value: '1' })).toBeUndefined();
    expect(await stubs.addCssSection({ file: 'a.css', selector: ':root', title: 'T' })).toBeUndefined();
  });
});
