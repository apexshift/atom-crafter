// How big the window opens.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { describe, test, expect } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const { openingBounds, MIN_WIDTH, MIN_HEIGHT } = require('../electron/windowBounds.js') as typeof import('../electron/windowBounds.js');

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

describe('window-bounds', () => {
  // A 16" laptop: the menu bar is off the top, the Dock off the bottom.
  const laptop = { x: 0, y: 38, width: 1728, height: 1079 };
  // An external display, second in the layout, so it starts past the first.
  const monitor = { x: 1728, y: 0, width: 2560, height: 1415 };

  test('fills the display it is given', () => {
    const b = openingBounds(laptop);
    check('the window fills the width it is given', b.width === 1728, `${b.width}`);
    check('and the height', b.height === 1079, `${b.height}`);
    check('starting where the work area starts', b.x === 0 && b.y === 38, `${b.x},${b.y}`);
    check('which is under the menu bar, not over it', b.y === laptop.y);
  });

  test('fills a second display where it sits', () => {
    const m = openingBounds(monitor);
    check('a second display is filled where it sits', m.x === 1728, `${m.x}`);
    check('at its own size', m.width === 2560 && m.height === 1415, `${m.width}×${m.height}`);
  });

  test('enforces a minimum size', () => {
    const small = openingBounds({ x: 0, y: 0, width: 800, height: 500 });
    check('a display below the minimum still gets the minimum', small.width === MIN_WIDTH && small.height === MIN_HEIGHT, `${small.width}×${small.height}`);
    const b = openingBounds(laptop);
    check('and the window keeps its minimum size', b.minWidth === MIN_WIDTH && b.minHeight === MIN_HEIGHT);
  });

  test('handles missing or empty work areas', () => {
    check('no work area at all still opens a window', openingBounds().width === MIN_WIDTH);
    check('and so does an empty one', openingBounds({}).height === MIN_HEIGHT);
  });

  test('rounds fractional bounds to whole pixels', () => {
    const frac = openingBounds({ x: 0.5, y: 37.5, width: 1727.6, height: 1078.2 });
    check(
      'fractional work areas are rounded to whole pixels',
      Number.isInteger(frac.width) && Number.isInteger(frac.height) && Number.isInteger(frac.y),
      JSON.stringify(frac)
    );
  });

  test('main.js uses these bounds', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
    check('the window is opened with these bounds', /\.\.\.bounds,/.test(main), 'the window still opens at its own size');
    check(
      'measured from the display the pointer is on',
      /screen\.getDisplayNearestPoint\(screen\.getCursorScreenPoint\(\)\)\.workArea/.test(main),
      'a second display would open the window on the first'
    );
    check(
      'and a display it cannot ask about still opens one',
      /catch \{[\s\S]{0,200}openingBounds\(\{ width: 1480, height: 940 \}\)/.test(main),
      'no screen means no window'
    );
    check('nothing is hard-coded to 1480×940 any more', !/width: 1480,\s*\n\s*height: 940,/.test(main));
  });
});
