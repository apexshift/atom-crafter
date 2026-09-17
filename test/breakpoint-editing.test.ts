// Pure list-editing helpers behind the breakpoint manager popover (#211).

import { describe, expect, test } from 'vitest';
import {
  addBreakpoint,
  reorderBreakpoints,
  uniqueBreakpointId,
  updateBreakpoint,
  type Breakpoint,
} from '../src/breakpointEditing.ts';
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.mjs';

const list: Breakpoint[] = DEFAULT_BREAKPOINTS as Breakpoint[];

describe('uniqueBreakpointId', () => {
  test('slugifies a label to kebab-case', () => {
    expect(uniqueBreakpointId('Small Desktop', [])).toBe('small-desktop');
  });

  test('dedupes against existing ids with a numeric suffix', () => {
    expect(uniqueBreakpointId('Tablet portrait', ['tablet'])).toBe('tablet-portrait');
    expect(uniqueBreakpointId('Tablet', ['tablet'])).toBe('tablet-2');
    expect(uniqueBreakpointId('Tablet', ['tablet', 'tablet-2'])).toBe('tablet-3');
  });

  test('falls back to "breakpoint" for an all-punctuation label', () => {
    expect(uniqueBreakpointId('!!!', [])).toBe('breakpoint');
  });
});

describe('addBreakpoint', () => {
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
    const next = updateBreakpoint(list, 'tablet', { label: 'iPad' });
    expect(next.find((bp) => bp.id === 'tablet')!.label).toBe('iPad');
    expect(next.filter((bp) => bp.id !== 'tablet')).toEqual(list.filter((bp) => bp.id !== 'tablet'));
  });

  test('changes width without touching id or base', () => {
    const next = updateBreakpoint(list, 'mobile-portrait', { maxWidth: 420 });
    const bp = next.find((bp) => bp.id === 'mobile-portrait')!;
    expect(bp.maxWidth).toBe(420);
    expect(bp.id).toBe('mobile-portrait');
  });

  test('changes icon', () => {
    const next = updateBreakpoint(list, 'desktop', { icon: 'layout' });
    expect(next.find((bp) => bp.id === 'desktop')!.icon).toBe('layout');
  });

  test('an unknown id is a no-op', () => {
    expect(updateBreakpoint(list, 'nope', { label: 'x' })).toEqual(list);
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
