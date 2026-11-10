// @vitest-environment jsdom
// Undo/redo off the keyboard (#761): the command palette and the title bar.

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { useUndoShortcuts, type UndoShortcutsDeps } from '../src/page/useUndoShortcuts.ts';
import { UndoRedoGroup } from '../src/shell/UndoRedoGroup.tsx';
import { invoke, isRegistered, _reset } from '../src/shortcuts/commandRegistry.ts';

const nativeUndo = vi.fn();
const nativeRedo = vi.fn();
const FAKE_BRIDGE = {
  platform: 'darwin',
  onMenu: () => () => {},
  nativeUndo,
  nativeRedo,
};

const ref = <T,>(current: T) => ({ current });

function deps(over: Partial<UndoShortcutsDeps> = {}): UndoShortcutsDeps {
  return {
    undo: vi.fn(),
    redo: vi.fn(),
    removeNode: vi.fn(),
    duplicateNode: vi.fn(),
    copyNode: vi.fn(),
    pasteNode: vi.fn(),
    flushSave: vi.fn(async () => {}),
    showToast: vi.fn(),
    pageStateRef: ref({ pageState: null, currentPage: null }),
    selectedIdRef: ref(null),
    appModeRef: ref({ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false }),
    nodeClipboardRef: ref(null),
    cmsOpenRef: ref(false),
    selectionKeysRef: ref([]),
    projectRef: ref(null),
    setInsertOpen: vi.fn(),
    requestConvertRef: ref(() => {}),
    canUnlinkNodeRef: ref(() => false),
    unlinkNodeRef: ref(async () => {}),
    openCodeDockRef: ref(null),
    setClassFocus: vi.fn(),
    ...over,
  };
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  _reset();
  vi.stubGlobal('bridge', FAKE_BRIDGE);
  nativeUndo.mockClear();
  nativeRedo.mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('command palette — Undo / Redo', () => {
  function mountShortcuts(d: UndoShortcutsDeps) {
    function Harness() {
      useUndoShortcuts(d);
      return null;
    }
    return act(async () => root.render(<Harness />));
  }

  test('undo and redo are registered once the shortcuts mount', async () => {
    expect(isRegistered('undo')).toBe(false);
    await mountShortcuts(deps());
    expect(isRegistered('undo')).toBe(true);
    expect(isRegistered('redo')).toBe(true);
  });

  test('invoking them runs the app history the menu runs', async () => {
    const d = deps();
    await mountShortcuts(d);
    invoke('undo');
    expect(d.undo).toHaveBeenCalledTimes(1);
    expect(d.redo).not.toHaveBeenCalled();
    invoke('redo');
    expect(d.redo).toHaveBeenCalledTimes(1);
  });

  test("the palette's own input is not a text field to hand the undo back to", async () => {
    const d = deps();
    await mountShortcuts(d);
    const field = document.createElement('input');
    document.body.appendChild(field);
    field.focus();
    invoke('undo');
    expect(d.undo).toHaveBeenCalledTimes(1);
    expect(nativeUndo).not.toHaveBeenCalled();
    field.remove();
  });
});

describe('title bar — UndoRedoGroup', () => {
  const buttons = () => ({
    undo: host.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')!,
    redo: host.querySelector<HTMLButtonElement>('button[aria-label="Redo"]')!,
  });

  async function render(props: Partial<React.ComponentProps<typeof UndoRedoGroup>>) {
    const full = { canUndo: false, canRedo: false, onUndo: vi.fn(), onRedo: vi.fn(), ...props };
    await act(async () => root.render(<UndoRedoGroup {...full} />));
    return full;
  }

  test('both are disabled with nothing on either stack', async () => {
    await render({});
    expect(buttons().undo.disabled).toBe(true);
    expect(buttons().redo.disabled).toBe(true);
  });

  test('each is enabled by its own stack only', async () => {
    await render({ canUndo: true });
    expect(buttons().undo.disabled).toBe(false);
    expect(buttons().redo.disabled).toBe(true);
    await render({ canRedo: true });
    expect(buttons().undo.disabled).toBe(true);
    expect(buttons().redo.disabled).toBe(false);
  });

  test('a click runs the app history', async () => {
    const p = await render({ canUndo: true, canRedo: true });
    await act(async () => buttons().undo.click());
    expect(p.onUndo).toHaveBeenCalledTimes(1);
    await act(async () => buttons().redo.click());
    expect(p.onRedo).toHaveBeenCalledTimes(1);
  });
});
