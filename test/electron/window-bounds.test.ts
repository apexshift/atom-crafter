// @vitest-environment node
// How big the window opens.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { describe, test, expect } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function requireWindowBounds() {
  const _m = require('../../electron-main/app/windowBounds.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as typeof import('../../electron-main/app/windowBounds.ts');
}
const { openingBounds, MIN_WIDTH, MIN_HEIGHT } = requireWindowBounds();
describe('window-bounds', () => {
  // A 16" laptop: the menu bar is off the top, the Dock off the bottom.
  const laptop = { x: 0, y: 38, width: 1728, height: 1079 };
  // An external display, second in the layout, so it starts past the first.
  const monitor = { x: 1728, y: 0, width: 2560, height: 1415 };

  test('fills the display it is given', () => {
    const b = openingBounds(laptop);
    expect(b.width === 1728, ['the window fills the width it is given', `${b.width}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(b.height === 1079, ['and the height', `${b.height}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(b.x === 0 && b.y === 38, ['starting where the work area starts', `${b.x},${b.y}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(b.y === laptop.y, 'which is under the menu bar, not over it').toBe(true);
  });

  test('fills a second display where it sits', () => {
    const m = openingBounds(monitor);
    expect(m.x === 1728, ['a second display is filled where it sits', `${m.x}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.width === 2560 && m.height === 1415, ['at its own size', `${m.width}×${m.height}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('enforces a minimum size', () => {
    const small = openingBounds({ x: 0, y: 0, width: 800, height: 500 });
    expect(small.width === MIN_WIDTH && small.height === MIN_HEIGHT, ['a display below the minimum still gets the minimum', `${small.width}×${small.height}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const b = openingBounds(laptop);
    expect(b.minWidth === MIN_WIDTH && b.minHeight === MIN_HEIGHT, 'and the window keeps its minimum size').toBe(true);
  });

  test('handles missing or empty work areas', () => {
    expect(openingBounds().width === MIN_WIDTH, 'no work area at all still opens a window').toBe(true);
    expect(openingBounds({}).height === MIN_HEIGHT, 'and so does an empty one').toBe(true);
  });

  test('rounds fractional bounds to whole pixels', () => {
    const frac = openingBounds({ x: 0.5, y: 37.5, width: 1727.6, height: 1078.2 });
    expect(Number.isInteger(frac.width) && Number.isInteger(frac.height) && Number.isInteger(frac.y), ['fractional work areas are rounded to whole pixels', JSON.stringify(frac)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('main.ts uses these bounds', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    expect(/\.\.\.bounds,/.test(main), ['the window is opened with these bounds', 'the window still opens at its own size'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/screen\.getDisplayNearestPoint\(screen\.getCursorScreenPoint\(\)\)\.workArea/.test(main), ['measured from the display the pointer is on', 'a second display would open the window on the first'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/catch \{[\s\S]{0,200}openingBounds\(\{ width: 1480, height: 940 \}\)/.test(main), ['and a display it cannot ask about still opens one', 'no screen means no window'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/width: 1480,\s*\n\s*height: 940,/.test(main), 'nothing is hard-coded to 1480×940 any more').toBe(true);
  });
});
