// @vitest-environment jsdom
// Undo/redo off the keyboard (#761): the command palette and the title bar.

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { useUndoShortcuts, type UndoShortcutsDeps } from '../../electron-renderer/features/pages/useUndoShortcuts.ts';
import { UndoRedoGroup } from '../../electron-renderer/app/UndoRedoGroup.tsx';
import { invoke, isRegistered, _reset } from '../../electron-renderer/app/shortcuts/commandRegistry.ts';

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
    removeNodes: vi.fn(),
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
    list: host.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')!,
  });

  async function render(props: Partial<React.ComponentProps<typeof UndoRedoGroup>>) {
    const full = {
      steps: { past: [], future: [] },
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      onGoTo: vi.fn(),
      ...props,
    };
    await act(async () => root.render(<UndoRedoGroup {...full} />));
    return full;
  }

  test('all three are disabled with nothing on either stack', async () => {
    await render({});
    expect(buttons().undo.disabled).toBe(true);
    expect(buttons().redo.disabled).toBe(true);
    expect(buttons().list.disabled).toBe(true);
  });

  test('each is enabled by its own stack only; the list by either', async () => {
    await render({ steps: { past: ['a'], future: [] } });
    expect(buttons().undo.disabled).toBe(false);
    expect(buttons().redo.disabled).toBe(true);
    expect(buttons().list.disabled).toBe(false);
    await render({ steps: { past: [], future: ['a'] } });
    expect(buttons().undo.disabled).toBe(true);
    expect(buttons().redo.disabled).toBe(false);
    expect(buttons().list.disabled).toBe(false);
  });

  test('a click runs the app history', async () => {
    const p = await render({ steps: { past: ['a'], future: ['b'] } });
    await act(async () => buttons().undo.click());
    expect(p.onUndo).toHaveBeenCalledTimes(1);
    await act(async () => buttons().redo.click());
    expect(p.onRedo).toHaveBeenCalledTimes(1);
  });
});

describe('title bar — Undo history list (#762)', () => {
  const STEPS = { past: ['Insert div', 'Paste h2'], future: ['Add breakpoint Tablet', 'Apply code (index.astro)'] };
  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const menu = () => document.querySelector('[role="menu"][aria-label="Undo history"]');

  async function open(steps = STEPS) {
    const onGoTo = vi.fn();
    await act(async () =>
      root.render(<UndoRedoGroup steps={steps} onUndo={vi.fn()} onRedo={vi.fn()} onGoTo={onGoTo} />)
    );
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')!.click());
    return onGoTo;
  }

  test('lists newest first: undone steps above the current point, then the past, then the start', async () => {
    await open();
    expect(rows().map((r) => r.textContent)).toEqual([
      'Apply code (index.astro)',
      'Add breakpoint Tablet',
      'Paste h2',
      'Insert div',
      'Start',
    ]);
    expect(rows().map((r) => r.dataset.state)).toEqual(['future', 'future', 'current', 'past', 'past']);
  });

  test('the current point is the start row when everything is undone', async () => {
    await open({ past: [], future: ['a'] });
    expect(rows().map((r) => r.dataset.state)).toEqual(['future', 'current']);
  });

  test('clicking a row moves to the point after that step, and closes the list', async () => {
    const onGoTo = await open();
    await act(async () => rows()[0].click());
    expect(onGoTo).toHaveBeenLastCalledWith(4);
    expect(menu()).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')!.click());
    await act(async () => rows()[3].click());
    expect(onGoTo).toHaveBeenLastCalledWith(1);
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')!.click());
    await act(async () => rows()[4].click());
    expect(onGoTo).toHaveBeenLastCalledWith(0);
  });

  test('Escape closes it', async () => {
    await open();
    expect(menu()).not.toBeNull();
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(menu()).toBeNull();
  });

  test('the button toggles it shut again', async () => {
    await open();
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')!.click());
    expect(menu()).toBeNull();
  });

  test('opens downward from the caret, even when the caret sits near the bottom of the window', async () => {
    await act(async () =>
      root.render(<UndoRedoGroup steps={STEPS} onUndo={vi.fn()} onRedo={vi.fn()} onGoTo={vi.fn()} />)
    );
    const caret = host.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')!;
    caret.getBoundingClientRect = () => ({
      top: 700,
      bottom: 728,
      left: 40,
      right: 58,
      width: 18,
      height: 28,
      x: 40,
      y: 700,
      toJSON() { return {}; },
    });
    const previousHeight = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 760 });
    await act(async () => caret.click());
    const list = menu();
    if (!(list instanceof HTMLElement)) throw new Error('undo history did not open');
    expect(Number.parseFloat(list.style.top)).toBeGreaterThan(728);
    expect(list.style.bottom).toBe('');
    expect(Number.parseFloat(list.style.left)).toBe(40);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: previousHeight });
  });
});
