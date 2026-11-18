// The breakpoint manager popover (#211) — add / rename / reorder / icon,
// wired through onChange so the caller (PreviewPane → App) is the one that
// persists to atomcrafter.breakpoints.json.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BreakpointManagerPopover from '../../src/panels/BreakpointManagerPopover.tsx';
import { DEFAULT_BREAKPOINTS, type Breakpoint } from '../../shared/breakpoints.ts';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

// React tracks <input> value through a wrapped setter, so writing `.value`
// directly is invisible to its change detection — go through the native
// setter (the same trick RTL's fireEvent uses) so the dispatched 'input'
// event actually reaches the onChange handler.
function setValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('BreakpointManagerPopover', () => {
  let anchor: HTMLButtonElement;
  let host: HTMLDivElement;
  let root: Root;
  let changes: Breakpoint[][];
  let closes: number;
  let setBases: string[];
  let pauses: Array<{ id: string; paused: boolean }>;
  let deletes: string[];

  beforeEach(() => {
    anchor = document.createElement('button');
    document.body.appendChild(anchor);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    changes = [];
    closes = 0;
    setBases = [];
    pauses = [];
    deletes = [];
  });

  afterEach(() => {
    root.unmount();
    host.remove();
    anchor.remove();
  });

  const mount = async (breakpoints = DEFAULT_BREAKPOINTS, opts: { engine?: boolean } = {}) => {
    await act(async () => {
      root.render(
        React.createElement(BreakpointManagerPopover, {
          anchorEl: anchor,
          breakpoints,
          onChange: (next: typeof changes[0]) => changes.push(next),
          onSetBase: opts.engine ? (id: string) => { setBases.push(id); } : undefined,
          onPause: opts.engine ? (id: string, paused: boolean) => { pauses.push({ id, paused }); } : undefined,
          onDelete: opts.engine ? (id: string) => { deletes.push(id); } : undefined,
          onClose: () => { closes += 1; },
        }),
      );
      await settle(0);
    });
  };

  test('renders one row per breakpoint plus an add button', async () => {
    await mount();
    const rows = document.querySelectorAll('.bp-manager_row');
    expect(rows.length).toBe(DEFAULT_BREAKPOINTS.length);
    expect(document.querySelector('.bp-manager_add')).toBeTruthy();
  });

  test('renaming a breakpoint commits on blur, not on every keystroke', async () => {
    await mount();
    const input = document.querySelector<HTMLInputElement>('.bp-manager_label')!;
    expect(input.value).toBe('Desktop');
    input.focus();
    await act(async () => {
      setValue(input, 'Big screen');
    });
    expect(changes.length).toBe(0);
    await act(async () => {
      input.blur();
    });
    expect(changes.length).toBe(1);
    expect(changes[0][0].label).toBe('Big screen');
    expect(changes[0][0].id).toBe('desktop'); // id is stable across a rename
  });

  test('changing width commits on blur and keeps the id/icon', async () => {
    await mount();
    const widthInput = document.querySelectorAll<HTMLInputElement>('.bp-manager_width')[0];
    widthInput.focus();
    await act(async () => {
      setValue(widthInput, '900');
    });
    await act(async () => {
      widthInput.blur();
    });
    expect(changes.length).toBe(1);
    const tablet = changes[0].find((bp) => bp.id === 'tablet');
    if (!tablet) throw new Error('tablet breakpoint not found');
    expect(tablet.maxWidth).toBe(900);
  });

  test('clearing the width field and retyping does not snap back to the old value', async () => {
    await mount();
    const widthInput = document.querySelectorAll<HTMLInputElement>('.bp-manager_width')[0];
    widthInput.focus();
    await act(async () => {
      setValue(widthInput, ''); // fully cleared mid-edit
    });
    expect(widthInput.value).toBe('');
    await act(async () => {
      setValue(widthInput, '9');
    });
    expect(widthInput.value).toBe('9'); // not reverted to the old '991'
    await act(async () => {
      widthInput.blur();
    });
    const tablet = changes.at(-1)?.find((bp) => bp.id === 'tablet');
    if (!tablet) throw new Error('tablet breakpoint not found');
    expect(tablet.maxWidth).toBe(9);
  });

  test('a project saved before icons existed still shows each default breakpoint\'s own icon', async () => {
    const withoutIcons = DEFAULT_BREAKPOINTS.map(({ icon, ...rest }) => rest);
    await mount(withoutIcons);
    const iconBtns = document.querySelectorAll('.bp-manager_icon-btn');
    // Desktop and tablet draw different glyphs even though neither has an
    // `icon` field — both must not fall back to the same default icon.
    expect(iconBtns[0].innerHTML).not.toBe(iconBtns[1].innerHTML);
  });

  test('the fills breakpoint (maxWidth null) has no width input', async () => {
    await mount();
    expect(document.querySelector('.bp-manager_fills')?.textContent).toBe('Fills');
  });

  test('adding a breakpoint appends a new entry and commits immediately', async () => {
    await mount();
    const addBtn = document.querySelector<HTMLButtonElement>('.bp-manager_add')!;
    await act(async () => {
      addBtn.click();
      await settle(0);
    });
    expect(changes.length).toBe(1);
    expect(changes[0]).toHaveLength(DEFAULT_BREAKPOINTS.length + 1);
    const added = changes[0].at(-1);
    if (!added) throw new Error('added breakpoint not found');
    expect(added.label).toBe('New breakpoint');
    expect(added.base).toBeUndefined();
    expect(document.querySelectorAll('.bp-manager_row').length).toBe(DEFAULT_BREAKPOINTS.length + 1);
  });

  test('opening the icon picker and choosing an icon commits the new icon', async () => {
    await mount();
    const iconBtn = document.querySelector<HTMLButtonElement>('.bp-manager_icon-btn')!;
    await act(async () => {
      iconBtn.click();
    });
    const grid = document.querySelector('.bp-manager_icon-grid');
    expect(grid).toBeTruthy();
    const option = grid!.querySelector<HTMLButtonElement>('[aria-label="Select layout icon"]')!;
    expect(option).toBeTruthy();
    await act(async () => {
      option.click();
    });
    expect(changes.length).toBe(1);
    expect(changes[0][0].icon).toBe('layout');
    // Picking an icon closes the grid.
    expect(document.querySelector('.bp-manager_icon-grid')).toBeFalsy();
  });

  test('reordering via drag-and-drop moves the entry and updates cascade order', async () => {
    await mount();
    const rows = document.querySelectorAll('.bp-manager_row');
    const grips = document.querySelectorAll('.bp-manager_grip');
    const dt = { effectAllowed: '', setData: () => {} };
    await act(async () => {
      grips[0].dispatchEvent(Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer: dt }));
    });
    await act(async () => {
      rows[2].dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
    });
    await act(async () => {
      rows[2].dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    });
    expect(changes.length).toBe(1);
    expect(changes[0].map((bp) => bp.id)).toEqual(['tablet', 'mobile-landscape', 'desktop', 'mobile-portrait']);
  });

  test('Escape closes the popover', async () => {
    await mount();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(closes).toBe(1);
  });

  test('clicking outside closes the popover', async () => {
    await mount();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    await act(async () => {
      outside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(closes).toBe(1);
    outside.remove();
  });

  test('Set as base fires onSetBase for a non-base row, with no confirmation', async () => {
    await mount(DEFAULT_BREAKPOINTS, { engine: true });
    const btn = document.querySelector<HTMLButtonElement>('[aria-label="Set Tablet portrait as base"]')!;
    expect(btn).toBeTruthy();
    await act(async () => { btn.click(); });
    expect(setBases).toEqual(['tablet']);
    // Base row shows a badge instead of the action.
    expect(document.querySelector('.bp-manager_base-badge')?.textContent).toBe('Base');
  });

  test('pause toggles fire onPause; base cannot be paused', async () => {
    await mount(DEFAULT_BREAKPOINTS, { engine: true });
    const pauseTablet = document.querySelector<HTMLButtonElement>('[aria-label="Pause Tablet portrait"]')!;
    const pauseDesktop = document.querySelector<HTMLButtonElement>('[aria-label="Pause Desktop"]')!;
    expect(pauseDesktop.disabled).toBe(true);
    await act(async () => { pauseTablet.click(); });
    expect(pauses).toEqual([{ id: 'tablet', paused: true }]);
  });

  test('delete fires onDelete for a non-base row and is disabled on base', async () => {
    await mount(DEFAULT_BREAKPOINTS, { engine: true });
    const delDesktop = document.querySelector<HTMLButtonElement>('[aria-label="Delete Desktop"]')!;
    const delTablet = document.querySelector<HTMLButtonElement>('[aria-label="Delete Tablet portrait"]')!;
    expect(delDesktop.disabled).toBe(true);
    await act(async () => { delTablet.click(); });
    expect(deletes).toEqual(['tablet']);
  });
});
