// Pure list-editing helpers behind the breakpoint manager popover (#211).

import { describe, expect, test } from 'vitest';
import {
  addBreakpoint,
  deleteBreakpoint,
  describeBreakpointChange,
  pauseBreakpoint,
  reorderBreakpoints,
  setBaseBreakpoint,
  uniqueBreakpointId,
  updateBreakpoint,
  type Breakpoint,
} from '../../electron-renderer/features/style-panel/breakpoints/breakpointEditing.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import { isViewMode } from '../../electron-renderer/app/canvas/activeBreakpoint.ts';
import { bp } from '../helpers/breakpoints'

const list: Breakpoint[] = DEFAULT_BREAKPOINTS;

describe('uniqueBreakpointId', () => {
  test('slugifies a label to kebab-case', () => {
    expect(uniqueBreakpointId('Small Desktop', [])).toBe('small-desktop');
  });

  test('dedupes against existing ids with a numeric suffix', () => {
    expect(uniqueBreakpointId('Tablet portrait', ['tablet'])).toBe('tablet-portrait');
    expect(uniqueBreakpointId('Tablet', ['tablet'])).toBe('tablet-2');
    expect(uniqueBreakpointId('Tablet', ['tablet', 'tablet-2'])).toBe('tablet-3');
  });

  test('never mints a view-mode spelling: "Canvas" and "Custom" are suffixed like a clash', () => {
    expect(uniqueBreakpointId('Canvas', [])).toBe('canvas-2');
    expect(uniqueBreakpointId('Custom', [])).toBe('custom-2');
    expect(uniqueBreakpointId('Custom', ['custom-2'])).toBe('custom-3');
  });

  test('falls back to "breakpoint" for an all-punctuation label', () => {
    expect(uniqueBreakpointId('!!!', [])).toBe('breakpoint');
  });
});

describe('addBreakpoint', () => {
  test('a breakpoint labelled "Canvas" or "Custom" is not read as a view-mode', () => {
    const next = addBreakpoint(addBreakpoint(list, { label: 'Canvas', maxWidth: 360, icon: 'phone' }), {
      label: 'Custom',
      maxWidth: 320,
      icon: 'phone',
    });
    for (const entry of next.slice(-2)) expect(isViewMode(entry.id)).toBe(false);
  });

  test('appends a new entry at the end, deriving its id from the label', () => {
    const next = addBreakpoint(list, { label: 'Small phone', maxWidth: 360, icon: 'phone' });
    expect(next).toHaveLength(list.length + 1);
    expect(next.at(-1)).toEqual({ id: 'small-phone', label: 'Small phone', maxWidth: 360, icon: 'phone' });
    // Existing entries are untouched.
    expect(next.slice(0, list.length)).toEqual(list);
  });

  test('never marks the new entry base', () => {
    const next = addBreakpoint(list, { label: 'Foo', maxWidth: 100, icon: 'phone' });
    expect(next.at(-1)!.base).toBeUndefined();
  });

  test('dedupes ids against the current list', () => {
    const next = addBreakpoint(list, { label: 'Tablet portrait', maxWidth: 900, icon: 'tablet' });
    expect(next.at(-1)!.id).not.toBe('tablet');
    expect(next.map((bp) => bp.id).filter((id) => id === next.at(-1)!.id)).toHaveLength(1);
  });
});

describe('updateBreakpoint', () => {
  test('renames a breakpoint by id, leaving others untouched', () => {
    const next = updateBreakpoint(list, bp('tablet'), { label: 'iPad' });
    expect(next.find((bp) => bp.id === 'tablet')!.label).toBe('iPad');
    expect(next.filter((bp) => bp.id !== 'tablet')).toEqual(list.filter((bp) => bp.id !== 'tablet'));
  });

  test('changes width without touching id or base', () => {
    const next = updateBreakpoint(list, bp('mobile-portrait'), { maxWidth: 420 });
    const updated = next.find((entry) => entry.id === 'mobile-portrait')!;
    expect(updated.maxWidth).toBe(420);
    expect(updated.id).toBe('mobile-portrait');
  });

  test('changes icon', () => {
    const next = updateBreakpoint(list, bp('desktop'), { icon: 'layout' });
    expect(next.find((bp) => bp.id === 'desktop')!.icon).toBe('layout');
  });

  test('an unknown id is a no-op', () => {
    expect(updateBreakpoint(list, bp('nope'), { label: 'x' })).toEqual(list);
  });
});

describe('reorderBreakpoints', () => {
  test('moves an entry from one index to another', () => {
    const next = reorderBreakpoints(list, 0, 2);
    expect(next.map((bp) => bp.id)).toEqual(['tablet', 'mobile-landscape', 'desktop', 'mobile-portrait']);
  });

  test('moving to an earlier index shifts the rest down', () => {
    const next = reorderBreakpoints(list, 3, 0);
    expect(next.map((bp) => bp.id)).toEqual(['mobile-portrait', 'desktop', 'tablet', 'mobile-landscape']);
  });

  test('is a no-op for equal or out-of-range indices', () => {
    expect(reorderBreakpoints(list, 1, 1)).toEqual(list);
    expect(reorderBreakpoints(list, -1, 2)).toEqual(list);
    expect(reorderBreakpoints(list, 0, 99)).toEqual(list);
  });
});

describe('setBaseBreakpoint', () => {
  test('flags the target as base and clears base from every other entry', () => {
    const next = setBaseBreakpoint(list, bp('mobile-portrait'));
    expect(next.find((bp) => bp.id === 'mobile-portrait')!.base).toBe(true);
    expect(next.filter((bp) => bp.base).map((bp) => bp.id)).toEqual(['mobile-portrait']);
    // Identity and order are preserved — only the base flag moves.
    expect(next.map((bp) => bp.id)).toEqual(list.map((bp) => bp.id));
    expect(next.find((bp) => bp.id === 'desktop')!.base).toBeUndefined();
  });

  test('flagging the current base is a no-op (same list reference)', () => {
    expect(setBaseBreakpoint(list, bp('desktop'))).toBe(list);
  });

  test('an unknown id is a no-op', () => {
    expect(setBaseBreakpoint(list, bp('nope'))).toBe(list);
  });

  test('clearing pause on the new base — pause is meaningless for base', () => {
    const paused = pauseBreakpoint(list, bp('tablet'), true);
    const next = setBaseBreakpoint(paused, bp('tablet'));
    expect(next.find((bp) => bp.id === 'tablet')).toMatchObject({ base: true });
    expect(next.find((bp) => bp.id === 'tablet')!.paused).toBeUndefined();
  });
});

describe('deleteBreakpoint', () => {
  test('removes the entry by id without merging values into a neighbor', () => {
    const next = deleteBreakpoint(list, bp('tablet'));
    expect(next.map((bp) => bp.id)).toEqual(['desktop', 'mobile-landscape', 'mobile-portrait']);
    expect(next.find((bp) => bp.base)!.id).toBe('desktop');
  });

  test('refuses to delete the current base — set another base first', () => {
    expect(deleteBreakpoint(list, bp('desktop'))).toBe(list);
  });

  test('refuses to delete the last remaining breakpoint', () => {
    const solo: Breakpoint[] = [{ id: bp('only'), label: 'Only', maxWidth: null, base: true }];
    // Even if somehow base were clearable, a one-entry list must stay.
    expect(deleteBreakpoint(solo, bp('only'))).toBe(solo);
  });

  test('an unknown id is a no-op', () => {
    expect(deleteBreakpoint(list, bp('nope'))).toBe(list);
  });
});

describe('pauseBreakpoint', () => {
  test('marks a non-base breakpoint paused', () => {
    const next = pauseBreakpoint(list, bp('tablet'), true);
    expect(next.find((bp) => bp.id === 'tablet')!.paused).toBe(true);
    expect(next.find((bp) => bp.id === 'desktop')!.paused).toBeUndefined();
  });

  test('unpausing clears the flag', () => {
    const paused = pauseBreakpoint(list, bp('tablet'), true);
    const next = pauseBreakpoint(paused, bp('tablet'), false);
    expect(next.find((bp) => bp.id === 'tablet')!.paused).toBeUndefined();
  });

  test('refuses to pause the base breakpoint', () => {
    expect(pauseBreakpoint(list, bp('desktop'), true)).toBe(list);
  });

  test('an unknown id is a no-op', () => {
    expect(pauseBreakpoint(list, bp('nope'), true)).toBe(list);
  });
});

describe('describeBreakpointChange — the undo history row (#762)', () => {
  test('names an added breakpoint', () => {
    const next = addBreakpoint(list, { label: 'Phablet', maxWidth: 500, icon: 'phone' });
    expect(describeBreakpointChange(list, next)).toBe('Add breakpoint Phablet');
  });

  test('names a deleted breakpoint', () => {
    expect(describeBreakpointChange(list, deleteBreakpoint(list, bp('tablet')))).toBe('Delete breakpoint Tablet portrait');
  });

  test('names a rename', () => {
    const next = updateBreakpoint(list, bp('tablet'), { label: 'iPad' });
    expect(describeBreakpointChange(list, next)).toBe('Rename breakpoint Tablet portrait to iPad');
  });

  test('names a pause and a resume', () => {
    const paused = pauseBreakpoint(list, bp('tablet'), true);
    expect(describeBreakpointChange(list, paused)).toBe('Pause breakpoint Tablet portrait');
    expect(describeBreakpointChange(paused, list)).toBe('Resume breakpoint Tablet portrait');
  });

  test('names a new base', () => {
    const next = setBaseBreakpoint(list, bp('tablet'));
    expect(describeBreakpointChange(list, next)).toBe('Set base breakpoint Tablet portrait');
  });

  test('names a width change on one breakpoint', () => {
    const next = updateBreakpoint(list, bp('tablet'), { maxWidth: 900 });
    expect(describeBreakpointChange(list, next)).toBe('Edit breakpoint Tablet portrait');
  });

  test('falls back for anything else', () => {
    expect(describeBreakpointChange(list, reorderBreakpoints(list, 0, 1))).toBe('Edit breakpoints');
  });
});
