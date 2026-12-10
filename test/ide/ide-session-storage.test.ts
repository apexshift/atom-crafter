// @vitest-environment node
// IDE session localStorage adapter (#592) — paths only, never dirty text.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  localIdeSessionStore,
  sessionKeyForProject,
} from '../../electron-renderer/features/ide/ideSessionStorage.ts';

const memory = new Map<string, string>();

beforeEach(() => {
  memory.clear();
  const fake: Storage = {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => {
      memory.set(k, String(v));
    },
    removeItem: (k) => {
      memory.delete(k);
    },
    clear: () => memory.clear(),
    key: () => null,
    length: 0,
  };
  vi.stubGlobal('localStorage', fake);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('localIdeSessionStore', () => {
  test('round-trips tabs, active, and tree width per project', () => {
    const store = localIdeSessionStore('/proj');
    expect(store.readSession()).toBeNull();

    store.writeSession({
      tabs: ['/proj/a.ts', '/proj/b.ts'],
      active: '/proj/b.ts',
    });

    expect(store.readSession()).toEqual({
      tabs: ['/proj/a.ts', '/proj/b.ts'],
      active: '/proj/b.ts',
    });
    expect(memory.get(sessionKeyForProject('/proj'))).not.toContain('buffer text');
  });

  test('round-trips the show-all-files toggle', () => {
    const store = localIdeSessionStore('/proj');
    store.writeSession({ tabs: [], active: null, showAllFiles: true });
    expect(store.readSession()).toEqual({ tabs: [], active: null, showAllFiles: true });
  });

  test('rejects malformed JSON and keeps projects isolated', () => {
    memory.set(sessionKeyForProject('/proj'), '{not-json');
    expect(localIdeSessionStore('/proj').readSession()).toBeNull();

    localIdeSessionStore('/a').writeSession({ tabs: ['/a/x'], active: '/a/x' });
    expect(localIdeSessionStore('/b').readSession()).toBeNull();
    expect(localIdeSessionStore('/a').readSession()?.tabs).toEqual(['/a/x']);
  });

  test('round-trips panelOpen and panelHeight', () => {
    const store = localIdeSessionStore('/proj');
    store.writeSession({ tabs: [], active: null, panelOpen: true, panelHeight: 240 });
    expect(store.readSession()).toEqual({
      tabs: [],
      active: null,
      panelOpen: true,
      panelHeight: 240,
    });
  });

  test('omits panelOpen and panelHeight when not set', () => {
    const store = localIdeSessionStore('/proj');
    store.writeSession({ tabs: [], active: null });
    const result = store.readSession();
    expect(result).not.toHaveProperty('panelOpen');
    expect(result).not.toHaveProperty('panelHeight');
  });

  test('rejects panelOpen: "yes" as invalid', () => {
    memory.set(
      sessionKeyForProject('/proj'),
      JSON.stringify({ tabs: [], active: null, panelOpen: 'yes' }),
    );
    expect(localIdeSessionStore('/proj').readSession()).toBeNull();
  });

  test('rejects panelHeight: "240" as invalid', () => {
    memory.set(
      sessionKeyForProject('/proj'),
      JSON.stringify({ tabs: [], active: null, panelHeight: '240' }),
    );
    expect(localIdeSessionStore('/proj').readSession()).toBeNull();
  });

  test('accepts absent panelOpen and panelHeight fields', () => {
    memory.set(
      sessionKeyForProject('/proj'),
      JSON.stringify({ tabs: ['/proj/a.ts'], active: '/proj/a.ts' }),
    );
    expect(localIdeSessionStore('/proj').readSession()).not.toBeNull();
  });
});
