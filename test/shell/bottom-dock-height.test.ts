// @vitest-environment node
// Shared bottom-dock height for terminal + code dock (#101).

import { describe, expect, test } from 'vitest';
import {
  DEFAULT_DOCK_HEIGHT,
  MIN_DOCK_HEIGHT,
  MIN_TOP_GAP,
  clampDockHeight,
  readDockHeight,
  writeDockHeight,
  type DockHeightStore,
} from '../../electron-renderer/shell/bottomDockHeight';

function memoryStore(initial: string | null = null): DockHeightStore & { value: string | null } {
  const store = {
    value: initial,
    read: () => store.value,
    write: (value: string) => {
      store.value = value;
    },
  };
  return store;
}

describe('bottom dock height', () => {
  test('defaults when nothing is stored', () => {
    expect(readDockHeight(memoryStore())).toBe(DEFAULT_DOCK_HEIGHT);
  });

  test('reads a previously written height', () => {
    const store = memoryStore();
    writeDockHeight(store, 320);
    expect(readDockHeight(store)).toBe(320);
  });

  test('ignores corrupt or too-small stored values', () => {
    expect(readDockHeight(memoryStore('nope'))).toBe(DEFAULT_DOCK_HEIGHT);
    expect(readDockHeight(memoryStore('40'))).toBe(DEFAULT_DOCK_HEIGHT);
  });

  test('clamp keeps the canvas usable', () => {
    expect(clampDockHeight(50, 900)).toBe(MIN_DOCK_HEIGHT);
    expect(clampDockHeight(800, 900)).toBe(900 - MIN_TOP_GAP);
    expect(clampDockHeight(280, 900)).toBe(280);
  });

  test('write persists the clamped value', () => {
    const store = memoryStore();
    writeDockHeight(store, 50);
    expect(readDockHeight(store)).toBe(MIN_DOCK_HEIGHT);
  });
});
