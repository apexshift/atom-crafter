// @vitest-environment jsdom
// CommandPalette (#519): open, filter, invoke, escape — keyboard-first.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import CommandPalette from '../../electron-renderer/app/shortcuts/CommandPalette.tsx';
import * as registry from '../../electron-renderer/app/shortcuts/commandRegistry.ts';
import type { Shortcut } from '../../shared/shortcuts/registry.ts';
import { queryAs } from '../helpers/dom.ts';

// Bridge stub — CommandPalette reads ipc.platform for accelerator display.
const FAKE_BRIDGE = { platform: 'darwin' };

// ---------------------------------------------------------------------------
// Minimal command fixtures — decoupled from the live registry.
// ---------------------------------------------------------------------------
const CMDS: Shortcut[] = [
  {
    id: 'insert',
    label: 'Insert Element…',
    description: 'Open the insert palette.',
    keys: ['CmdOrCtrl+E', 'CmdOrCtrl+F'],
    category: 'structure',
  },
  {
    id: 'undo',
    label: 'Undo',
    description: 'Undo the last change.',
    keys: ['CmdOrCtrl+Z'],
    category: 'editing',
  },
  {
    id: 'showShortcuts',
    label: 'Keyboard Shortcuts',
    description: 'Show or hide the keyboard shortcuts panel.',
    keys: ['CmdOrCtrl+/'],
    category: 'help',
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function items(host: HTMLElement) {
  return [...host.querySelectorAll('.insert-item')];
}

function input(host: HTMLElement) {
  return queryAs(host, 'input', HTMLInputElement);
}

function keydown(el: Element, key: string) {
  return act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------
describe('CommandPalette', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const onClose = vi.fn();
  const invokeSpy = vi.spyOn(registry, 'invoke').mockImplementation(() => {});

  beforeEach(() => {
    vi.stubGlobal('bridge', FAKE_BRIDGE);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    onClose.mockReset();
    invokeSpy.mockClear();
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    vi.unstubAllGlobals();
  });

  const render = (node: React.ReactNode) => act(async () => { root.render(node); });

  // ── renders the dialog with all commands ──────────────────────────────────

  test('renders the dialog with all commands listed', async () => {
    await render(<CommandPalette commands={CMDS} onClose={onClose} />);

    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-label')).toBe('Command Palette');

    expect(items(host).length).toBe(CMDS.length);
    expect(items(host)[0].textContent).toContain('Insert Element');
  });

  // ── filtering narrows the list ────────────────────────────────────────────

  test('typing filters results to matching commands', async () => {
    await render(<CommandPalette commands={CMDS} onClose={onClose} />);
    const inp = input(host);

    await act(async () => {
      // Simulate React onChange by firing a synthetic event via the input.
      Object.defineProperty(inp, 'value', { configurable: true, writable: true, value: 'undo' });
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // After the state update, re-read items.
    await act(async () => {});

    const labels = items(host).map((el) => el.textContent);
    expect(labels.some((t) => t?.includes('Undo'))).toBe(true);
    // Insert and Shortcuts should not appear for query "undo".
    expect(labels.some((t) => t?.includes('Insert'))).toBe(false);
  });

  // ── Escape calls onClose ──────────────────────────────────────────────────

  test('Escape closes the palette', async () => {
    await render(<CommandPalette commands={CMDS} onClose={onClose} />);

    const dialog = host.querySelector('[role="dialog"]')!;
    await keydown(dialog, 'Escape');

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Enter invokes the highlighted command ─────────────────────────────────

  test('Enter invokes the highlighted command and closes the palette', async () => {
    await render(<CommandPalette commands={CMDS} onClose={onClose} />);

    // First item (insert) is highlighted by default.
    const dialog = host.querySelector('[role="dialog"]')!;
    await keydown(dialog, 'Enter');

    expect(invokeSpy).toHaveBeenCalledWith('insert');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── arrow navigation ──────────────────────────────────────────────────────

  test('ArrowDown moves highlight, Enter invokes the new selection', async () => {
    await render(<CommandPalette commands={CMDS} onClose={onClose} />);

    const dialog = host.querySelector('[role="dialog"]')!;
    await keydown(dialog, 'ArrowDown');
    await keydown(dialog, 'Enter');

    // Second item is 'undo'.
    expect(invokeSpy).toHaveBeenCalledWith('undo');
  });

  // ── backdrop click calls onClose ──────────────────────────────────────────

  test('clicking the backdrop closes the palette', async () => {
    await render(<CommandPalette commands={CMDS} onClose={onClose} />);

    const overlay = queryAs(host, '.insert-overlay', HTMLElement);
    await act(async () => {
      // dispatchEvent makes `overlay` the target; MouseEventInit has no `target`.
      overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── clicking inside the dialog does NOT close ─────────────────────────────

  test('clicking inside the dialog does not close the palette', async () => {
    await render(<CommandPalette commands={CMDS} onClose={onClose} />);

    const dialog = queryAs(host, '[role="dialog"]', HTMLElement);
    await act(async () => {
      dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });

    expect(onClose).not.toHaveBeenCalled();
  });
});
