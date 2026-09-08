// @vitest-environment node
// Unit tests for the ipc.dev.* and ipc.terminal.* typed seam wrappers.

import { describe, test, expect, beforeEach } from 'vitest';
import { ipc } from '../src/ipc';
import { ipcFake, makeDevFakes, makeTerminalFakes } from '../src/ipcFake';

beforeEach(() => {
  (globalThis as any).window = { avb: { ...ipcFake } };
});

describe('ipc.dev — invoke normalisation', () => {
  test('startServer success returns { ok: true, value }', async () => {
    const data = { url: 'http://localhost:4321', external: false };
    (window as any).avb.startDevServer = () => Promise.resolve(data);
    const result = await ipc.dev.startServer('/path/to/project');
    expect(result).toEqual({ ok: true, value: data });
  });

  test('startServer thrown error returns { ok: false, error: { code, message } }', async () => {
    (window as any).avb.startDevServer = () => Promise.reject(new Error('port in use'));
    const result = await ipc.dev.startServer('/path/to/project');
    expect(result).toEqual({ ok: false, error: { code: 'dev/unknown', message: 'port in use' } });
  });

  test('diagnose success returns { ok: true, value }', async () => {
    const data = { nodeOk: true, depsOk: false };
    (window as any).avb.diagnoseDev = () => Promise.resolve(data);
    const result = await ipc.dev.diagnose('/path/to/project');
    expect(result).toEqual({ ok: true, value: data });
  });

  test('probePage success returns { ok: true, value }', async () => {
    const data = { ok: true };
    (window as any).avb.probeDevPage = () => Promise.resolve(data);
    const result = await ipc.dev.probePage('http://localhost:4321/');
    expect(result).toEqual({ ok: true, value: data });
  });

  test('probePage error returns { ok: false, error }', async () => {
    (window as any).avb.probeDevPage = () => Promise.reject(new Error('unreachable'));
    const result = await ipc.dev.probePage('http://localhost:4321/');
    expect(result).toEqual({ ok: false, error: { code: 'dev/unknown', message: 'unreachable' } });
  });
});

describe('ipc.dev — canProbe', () => {
  test('returns true when both bridge methods are functions', () => {
    (window as any).avb.probeDevPage = () => Promise.resolve({ ok: true });
    (window as any).avb.onPageMaybeChanged = (cb: () => void) => () => {};
    expect(ipc.dev.canProbe()).toBe(true);
  });

  test('returns false when probeDevPage is missing', () => {
    (window as any).avb.probeDevPage = undefined;
    (window as any).avb.onPageMaybeChanged = (cb: () => void) => () => {};
    expect(ipc.dev.canProbe()).toBe(false);
  });

  test('returns false when onPageMaybeChanged is missing', () => {
    (window as any).avb.probeDevPage = () => Promise.resolve({ ok: true });
    (window as any).avb.onPageMaybeChanged = undefined;
    expect(ipc.dev.canProbe()).toBe(false);
  });
});

describe('ipc.dev — subscriptions', () => {
  test('onLog returns a callable unsubscribe function', () => {
    let fired = false;
    (window as any).avb.onDevLog = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.dev.onLog(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });

  test('onExit returns a callable unsubscribe function', () => {
    let fired = false;
    (window as any).avb.onDevExit = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.dev.onExit(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });

  test('onProgress returns a callable unsubscribe function', () => {
    let fired = false;
    (window as any).avb.onProgress = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.dev.onProgress(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });

  test('onCreateLog returns a callable unsubscribe function', () => {
    let fired = false;
    (window as any).avb.onCreateLog = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.dev.onCreateLog(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });
});

describe('ipc.terminal — invoke normalisation', () => {
  test('start success returns { ok: true, value }', async () => {
    (window as any).avb.startTerminal = () => Promise.resolve({ ok: true });
    const result = await ipc.terminal.start({ id: 'term-1', cwd: '/path' });
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });

  test('start thrown error returns { ok: false, error: { code, message } }', async () => {
    (window as any).avb.startTerminal = () => Promise.reject(new Error('pty failed'));
    const result = await ipc.terminal.start({ id: 'term-1', cwd: '/path' });
    expect(result).toEqual({ ok: false, error: { code: 'terminal/unknown', message: 'pty failed' } });
  });

  test('clipboardImage success returns { ok: true, value }', async () => {
    const data = { ok: true, path: '/tmp/img.png' };
    (window as any).avb.terminalClipboardImage = () => Promise.resolve(data);
    const result = await ipc.terminal.clipboardImage(new Uint8Array([1]), 'image/png');
    expect(result).toEqual({ ok: true, value: data });
  });
});

describe('ipc.terminal — fire-and-forget', () => {
  test('input returns void and calls bridge', () => {
    let called = false;
    (window as any).avb.terminalInput = (_id: unknown, _data: unknown) => { called = true; };
    const result = ipc.terminal.input('term-1', 'hello');
    expect(result).toBeUndefined();
    expect(called).toBe(true);
  });

  test('ack returns void and calls bridge', () => {
    let called = false;
    (window as any).avb.terminalAck = (_id: unknown, _count: unknown) => { called = true; };
    const result = ipc.terminal.ack('term-1', 42);
    expect(result).toBeUndefined();
    expect(called).toBe(true);
  });
});

describe('ipc.terminal — subscriptions', () => {
  test('onData returns a callable unsubscribe function', () => {
    let fired = false;
    (window as any).avb.onTerminalData = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.terminal.onData(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });

  test('onExit returns a callable unsubscribe function', () => {
    let fired = false;
    (window as any).avb.onTerminalExit = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.terminal.onExit(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });

  test('onProcess returns a callable unsubscribe function', () => {
    let fired = false;
    (window as any).avb.onTerminalProcess = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.terminal.onProcess(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });
});

describe('makeDevFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeDevFakes({
      startDevServer: () => Promise.resolve({ url: 'http://localhost:4321' }),
    });
    expect(await stubs.startDevServer()).toEqual({ url: 'http://localhost:4321' });
    expect(await stubs.stopDevServer()).toBeUndefined();
    expect(stubs.onDevLog(() => {})).toBeInstanceOf(Function);
  });
});

describe('makeTerminalFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeTerminalFakes({
      startTerminal: () => Promise.resolve({ ok: true }),
    });
    expect(await stubs.startTerminal()).toEqual({ ok: true });
    expect(stubs.terminalInput('id', 'data')).toBeUndefined();
    expect(stubs.terminalAck('id', 1)).toBeUndefined();
    expect(stubs.onTerminalData(() => {})).toBeInstanceOf(Function);
  });
});
