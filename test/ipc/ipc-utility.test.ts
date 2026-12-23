// @vitest-environment node
// Unit tests for the ipc.recents/shell/native/settings/selection/menu/fs utility seam wrappers.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import {
  ipcFake,
  makeRecentsFakes,
  makeShellFakes,
  makeNativeFakes,
  makeSettingsFakes,
  makeSelectionFakes,
  makeMenuFakes,
  makeFsFakes,
} from '../../electron-renderer/platform/ipcFake';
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

describe('ipc.recents — invoke normalisation', () => {
  test('list success returns { ok: true, value }', async () => {
    const data = [{ path: '/projects/site', name: 'site' }];
    bridge().listRecents = () => Promise.resolve(data);
    const result = await ipc.recents.list();
    expect(result).toEqual({ ok: true, value: data });
  });

  test('list thrown error returns { ok: false, error: { code, message } }', async () => {
    bridge().listRecents = () => Promise.reject(new Error('disk error'));
    const result = await ipc.recents.list();
    expect(result).toEqual({ ok: false, error: { code: 'recents/unknown', message: 'disk error' } });
  });

  test('add success returns { ok: true, value }', async () => {
    bridge().addRecent = () => Promise.resolve(undefined);
    const result = await ipc.recents.add('/projects/site');
    expect(result).toEqual({ ok: true, value: undefined });
  });

  test('remove thrown error returns { ok: false, error }', async () => {
    bridge().removeRecent = () => Promise.reject(new Error('not found'));
    const result = await ipc.recents.remove('/projects/site');
    expect(result).toEqual({ ok: false, error: { code: 'recents/unknown', message: 'not found' } });
  });

  test('refreshThumb success returns { ok: true, value }', async () => {
    bridge().refreshThumb = () => Promise.resolve({ ok: true });
    const result = await ipc.recents.refreshThumb('/projects/site');
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });
});

describe('ipc.recents — subscriptions', () => {
  test('onThumbUpdated returns a callable unsubscribe function', () => {
    let fired = false;
    bridge().onThumbUpdated = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.recents.onThumbUpdated(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });
});

describe('ipc.shell — invoke normalisation', () => {
  test('openExternal success returns { ok: true, value }', async () => {
    bridge().openExternal = () => Promise.resolve({ ok: true });
    const result = await ipc.shell.openExternal('https://example.com');
    expect(result).toEqual({ ok: true, value: { ok: true } });
  });

  test('openExternal thrown error returns { ok: false, error }', async () => {
    bridge().openExternal = () => Promise.reject(new Error('blocked'));
    const result = await ipc.shell.openExternal('https://example.com');
    expect(result).toEqual({ ok: false, error: { code: 'shell/unknown', message: 'blocked' } });
  });
});

describe('ipc.native — invoke normalisation', () => {
  test('copy success returns { ok: true, value }', async () => {
    bridge().nativeCopy = () => Promise.resolve(undefined);
    const result = await ipc.native.copy();
    expect(result).toEqual({ ok: true, value: undefined });
  });

  test('copy thrown error returns { ok: false, error }', async () => {
    bridge().nativeCopy = () => Promise.reject(new Error('clipboard denied'));
    const result = await ipc.native.copy();
    expect(result).toEqual({ ok: false, error: { code: 'native/unknown', message: 'clipboard denied' } });
  });

  test('cut success returns { ok: true, value }', async () => {
    bridge().nativeCut = () => Promise.resolve(undefined);
    const result = await ipc.native.cut();
    expect(result).toEqual({ ok: true, value: undefined });
  });

  test('paste success returns { ok: true, value }', async () => {
    bridge().nativePaste = () => Promise.resolve(undefined);
    const result = await ipc.native.paste();
    expect(result).toEqual({ ok: true, value: undefined });
  });

  test('undo success returns { ok: true, value }', async () => {
    bridge().nativeUndo = () => Promise.resolve(undefined);
    const result = await ipc.native.undo();
    expect(result).toEqual({ ok: true, value: undefined });
  });

  test('redo success returns { ok: true, value }', async () => {
    bridge().nativeRedo = () => Promise.resolve(undefined);
    const result = await ipc.native.redo();
    expect(result).toEqual({ ok: true, value: undefined });
  });
});

describe('ipc.settings — invoke normalisation', () => {
  test('get success returns { ok: true, value }', async () => {
    const data = { sound: true, theme: 'dark' };
    bridge().settings = () => Promise.resolve(data);
    const result = await ipc.settings.get();
    expect(result).toEqual({ ok: true, value: data });
  });

  test('get thrown error returns { ok: false, error }', async () => {
    bridge().settings = () => Promise.reject(new Error('prefs unavailable'));
    const result = await ipc.settings.get();
    expect(result).toEqual({ ok: false, error: { code: 'settings/unknown', message: 'prefs unavailable' } });
  });
});

describe('ipc.selection — invoke normalisation', () => {
  test('copy success returns { ok: true, value }', async () => {
    const data = { ok: true, text: 'src/pages/index.astro:10' };
    bridge().copySelection = () => Promise.resolve(data);
    const result = await ipc.selection.copy({ projectPath: '/p', keys: [] });
    expect(result).toEqual({ ok: true, value: data });
  });

  test('copy thrown error returns { ok: false, error }', async () => {
    bridge().copySelection = () => Promise.reject(new Error('no selection'));
    const result = await ipc.selection.copy({});
    expect(result).toEqual({ ok: false, error: { code: 'selection/unknown', message: 'no selection' } });
  });
});

describe('ipc.menu — subscriptions', () => {
  test('on returns a callable unsubscribe function', () => {
    let fired = false;
    bridge().onMenu = (_ch: string, _cb: () => void) => () => { fired = true; };
    const off = ipc.menu.on('undo', () => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });

  test('on forwards callback invocations', () => {
    let received: unknown;
    // eslint-disable-next-line local/no-unvalidated-assertion
    bridge().onMenu = ((_ch: string, cb: (d: unknown) => void) => {
      cb('payload');
      return () => {};
    }) as unknown as BridgeApi['onMenu'];
    ipc.menu.on('sound', (data) => { received = data; });
    expect(received).toBe('payload');
  });
});

describe('ipc.fs — subscriptions', () => {
  test('onChanged returns a callable unsubscribe function', () => {
    let fired = false;
    bridge().onFsChanged = (cb: (d: unknown) => void) => () => { fired = true; };
    const off = ipc.fs.onChanged(() => {});
    expect(typeof off).toBe('function');
    off();
    expect(fired).toBe(true);
  });
});

describe('ipc.platform — typed constant', () => {
  test('reads window.bridge.platform as a typed string', () => {
    bridge().platform = 'darwin';
    expect(ipc.platform).toBe('darwin');
  });

  test('reflects the current bridge value', () => {
    bridge().platform = 'win32';
    expect(ipc.platform).toBe('win32');
  });
});

describe('makeRecentsFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeRecentsFakes({
      listRecents: () => Promise.resolve([{ path: '/p', name: 'p' }]),
    });
    expect(await stubs.listRecents()).toEqual([{ path: '/p', name: 'p' }]);
    expect(await stubs.addRecent()).toBeUndefined();
    expect(stubs.onThumbUpdated(() => {})).toBeInstanceOf(Function);
  });
});

describe('makeShellFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeShellFakes({
      openExternal: () => Promise.resolve({ ok: true }),
    });
    expect(await stubs.openExternal('https://example.com')).toEqual({ ok: true });
  });
});

describe('makeNativeFakes', () => {
  test('all stubs resolve to undefined by default', async () => {
    const stubs = makeNativeFakes();
    expect(await stubs.nativeCopy()).toBeUndefined();
    expect(await stubs.nativeCut()).toBeUndefined();
    expect(await stubs.nativePaste()).toBeUndefined();
    expect(await stubs.nativeUndo()).toBeUndefined();
    expect(await stubs.nativeRedo()).toBeUndefined();
  });
});

describe('makeSettingsFakes', () => {
  test('override resolves with provided value', async () => {
    const stubs = makeSettingsFakes({
      settings: () => Promise.resolve({ sound: false }),
    });
    expect(await stubs.settings()).toEqual({ sound: false });
  });
});

describe('makeSelectionFakes', () => {
  test('default stub resolves to undefined', async () => {
    const stubs = makeSelectionFakes();
    expect(await stubs.copySelection()).toBeUndefined();
  });
});

describe('makeMenuFakes', () => {
  test('default onMenu returns a noop unsubscribe', () => {
    const stubs = makeMenuFakes();
    const off = stubs.onMenu('undo', () => {});
    expect(typeof off).toBe('function');
    expect(() => off()).not.toThrow();
  });
});

describe('makeFsFakes', () => {
  test('default onFsChanged returns a noop unsubscribe', () => {
    const stubs = makeFsFakes();
    const off = stubs.onFsChanged(() => {});
    expect(typeof off).toBe('function');
    expect(() => off()).not.toThrow();
  });
});
