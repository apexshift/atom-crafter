// @vitest-environment node
// Unit tests for the ipc.css.* typed seam wrappers.

import { describe, test, expect, beforeEach } from 'vitest';
import { ipc } from '../src/ipc';
import { ipcFake, makeCssFakes } from '../src/ipcFake';

beforeEach(() => {
  (globalThis as any).window = { avb: { ...ipcFake } };
});

describe('ipc.css — invoke normalisation', () => {
  test('successful variables returns { ok: true, value }', async () => {
    const data = [{ name: '--color-primary', value: '#fff' }];
    (window as any).avb.cssVariables = () => Promise.resolve(data);
    const result = await ipc.css.variables(undefined);
    expect(result).toEqual({ ok: true, value: data });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    (window as any).avb.cssVariables = () => Promise.reject(new Error('no css file'));
    const result = await ipc.css.variables(undefined);
    expect(result).toEqual({ ok: false, error: { code: 'css/unknown', message: 'no css file' } });
  });

  test('setVariable successful invoke returns { ok: true, value }', async () => {
    (window as any).avb.setCssVariable = () => Promise.resolve({ written: true });
    const result = await ipc.css.setVariable({ name: '--color-primary', value: '#000' });
    expect(result).toEqual({ ok: true, value: { written: true } });
  });

  test('addSection thrown error returns { ok: false, error }', async () => {
    (window as any).avb.addCssSection = () => Promise.reject(new Error('write failed'));
    const result = await ipc.css.addSection({ title: 'Typography' });
    expect(result).toEqual({ ok: false, error: { code: 'css/unknown', message: 'write failed' } });
  });
});

describe('ipc.css — onChanged subscription', () => {
  test('onChanged returns a callable unsubscribe function', () => {
    let subscribed = false;
    let unsubscribed = false;
    (window as any).avb.onCssChanged = (cb: () => void) => {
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
      cssVariables: () => Promise.resolve([{ name: '--spacing', value: '8px' }]),
    });
    expect(await stubs.cssVariables()).toEqual([{ name: '--spacing', value: '8px' }]);
    expect(await stubs.setCssVariable()).toBeUndefined();
    expect(await stubs.addCssSection()).toBeUndefined();
  });
});
