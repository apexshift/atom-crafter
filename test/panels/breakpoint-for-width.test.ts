// breakpointForWidth (#210) — which of the project's breakpoints a canvas of a
// given width falls into. Same rule a `(max-width: …)` query uses: the
// narrowest breakpoint the width still fits under, falling back to the one
// with no max (fills). This is the read side of the fix — breakpointButtonsFor uses a
// breakpoint's own maxWidth as the pinned width a button sets, so this and
// the style panel's cascade math (native-styles.ts) always agree.

import { describe, expect, test } from 'vitest';
import { breakpointForWidth } from '../../electron-renderer/app/canvas/PreviewPane.jsx';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import { bp } from '../helpers/breakpoints';

describe('breakpointForWidth — Bricks-matched defaults', () => {
  test('a width above every pinned breakpoint is desktop (fills)', () => {
    expect(breakpointForWidth(1400, DEFAULT_BREAKPOINTS)).toBe('desktop');
  });

  test('exactly at a breakpoint\'s own maxWidth still resolves to it', () => {
    expect(breakpointForWidth(991, DEFAULT_BREAKPOINTS)).toBe('tablet');
    expect(breakpointForWidth(767, DEFAULT_BREAKPOINTS)).toBe('mobile-landscape');
    expect(breakpointForWidth(479, DEFAULT_BREAKPOINTS)).toBe('mobile-portrait');
  });

  test('one pixel over a breakpoint\'s maxWidth falls into the next one up', () => {
    expect(breakpointForWidth(992, DEFAULT_BREAKPOINTS)).toBe('desktop');
    expect(breakpointForWidth(768, DEFAULT_BREAKPOINTS)).toBe('tablet');
    expect(breakpointForWidth(480, DEFAULT_BREAKPOINTS)).toBe('mobile-landscape');
  });

  test('the narrowest breakpoint catches anything below it', () => {
    expect(breakpointForWidth(200, DEFAULT_BREAKPOINTS)).toBe('mobile-portrait');
  });

  test('non-finite or non-positive widths resolve to null', () => {
    expect(breakpointForWidth(0, DEFAULT_BREAKPOINTS)).toBeNull();
    expect(breakpointForWidth(NaN, DEFAULT_BREAKPOINTS)).toBeNull();
    expect(breakpointForWidth(-10, DEFAULT_BREAKPOINTS)).toBeNull();
  });

  test('works for a reordered or custom breakpoint list, not just the defaults', () => {
    const custom = [
      { id: bp('huge'), label: 'Huge', maxWidth: null, base: true },
      { id: bp('small'), label: 'Small', maxWidth: 500 },
    ];
    expect(breakpointForWidth(600, custom)).toBe('huge');
    expect(breakpointForWidth(400, custom)).toBe('small');
  });
});
