// deviceForWidth (#210) — which of the project's breakpoints a canvas of a
// given width falls into. Same rule a `(max-width: …)` query uses: the
// narrowest breakpoint the width still fits under, falling back to the one
// with no max (fills). This is the read side of the fix — devicesFor uses a
// breakpoint's own maxWidth as the pinned width a button sets, so this and
// the style panel's cascade math (native-styles.ts) always agree.

import { describe, expect, test } from 'vitest';
import { deviceForWidth } from '../src/panels/PreviewPane.jsx';
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.mjs';

describe('deviceForWidth — Bricks-matched defaults', () => {
  test('a width above every pinned breakpoint is desktop (fills)', () => {
    expect(deviceForWidth(1400, DEFAULT_BREAKPOINTS)).toBe('desktop');
  });

  test('exactly at a breakpoint\'s own maxWidth still resolves to it', () => {
    expect(deviceForWidth(991, DEFAULT_BREAKPOINTS)).toBe('tablet');
    expect(deviceForWidth(767, DEFAULT_BREAKPOINTS)).toBe('mobile-landscape');
    expect(deviceForWidth(479, DEFAULT_BREAKPOINTS)).toBe('mobile-portrait');
  });

  test('one pixel over a breakpoint\'s maxWidth falls into the next one up', () => {
    expect(deviceForWidth(992, DEFAULT_BREAKPOINTS)).toBe('desktop');
    expect(deviceForWidth(768, DEFAULT_BREAKPOINTS)).toBe('tablet');
    expect(deviceForWidth(480, DEFAULT_BREAKPOINTS)).toBe('mobile-landscape');
  });

  test('the narrowest breakpoint catches anything below it', () => {
    expect(deviceForWidth(200, DEFAULT_BREAKPOINTS)).toBe('mobile-portrait');
  });

  test('non-finite or non-positive widths resolve to null', () => {
    expect(deviceForWidth(0, DEFAULT_BREAKPOINTS)).toBeNull();
    expect(deviceForWidth(NaN, DEFAULT_BREAKPOINTS)).toBeNull();
    expect(deviceForWidth(-10, DEFAULT_BREAKPOINTS)).toBeNull();
  });

  test('works for a reordered or custom breakpoint list, not just the defaults', () => {
    const custom = [
      { id: 'huge', label: 'Huge', maxWidth: null, base: true },
      { id: 'small', label: 'Small', maxWidth: 500 },
    ];
    expect(deviceForWidth(600, custom)).toBe('huge');
    expect(deviceForWidth(400, custom)).toBe('small');
  });
});
