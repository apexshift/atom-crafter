// @vitest-environment node
// Ported from test/gap-bands.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom') as typeof import('jsdom');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

// Lift gapBandsFor out of preload.js without running the full script.
function loadGapBandsFor(window: Window & typeof globalThis) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'electron', 'preload.js'), 'utf8');
  const start = src.indexOf('  const gapBandsFor = (el, cs) => {');
  if (start === -1) throw new Error('gapBandsFor not found in preload.js — has it been renamed?');
  const end = src.indexOf('\n  };', start);
  const body = src.slice(start, end + '\n  };'.length);
  // eslint-disable-next-line no-new-func
  return new Function('window', `${body}\nreturn gapBandsFor;`)(window) as (el: Element, cs: Record<string, string>) => Array<{ axis: string; x: number; y: number; w: number; h: number }>;
}

describe('gap-bands — where an element\'s gap actually is on the page', () => {
  const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
  const { document, window } = dom.window as any;

  const place = (el: Element, box: { x: number; y: number; w: number; h: number }) => {
    (el as any).getBoundingClientRect = () => ({
      left: box.x,
      top: box.y,
      right: box.x + box.w,
      bottom: box.y + box.h,
      width: box.w,
      height: box.h,
    });
  };

  const parentWith = (styles: Record<string, string>, kids: Array<{ x: number; y: number; w: number; h: number; display?: string }>) => {
    const el = document.createElement('div');
    for (const k of kids) {
      const child = document.createElement('div');
      place(child, k);
      (child as any).__display = k.display || 'block';
      el.appendChild(child);
    }
    window.getComputedStyle = (node: any) => ({ display: node.__display || 'block' });
    return { el, cs: styles };
  };

  const gapBandsFor = loadGapBandsFor(window);

  test('a row of three has two column gaps', () => {
    const { el, cs } = parentWith(
      { display: 'flex', columnGap: '20px', rowGap: '0px' },
      [
        { x: 0, y: 0, w: 100, h: 50 },
        { x: 120, y: 0, w: 100, h: 50 },
        { x: 240, y: 0, w: 100, h: 50 },
      ]
    );
    const bands = gapBandsFor(el, cs);
    check('a row of three has two gaps', bands.length === 2, JSON.stringify(bands));
    check('both on the column axis', bands.every((b) => b.axis === 'column'), JSON.stringify(bands));
    check('the first sits between the first two', bands[0].x === 100 && bands[0].w === 20, JSON.stringify(bands[0]));
    check('the second between the next two', bands[1].x === 220 && bands[1].w === 20, JSON.stringify(bands[1]));
    check('and each spans the row', bands.every((b) => b.y === 0 && b.h === 50), JSON.stringify(bands));
  });

  test('wrapped flex: two rows produce gaps on both axes', () => {
    const { el, cs } = parentWith(
      { display: 'flex', columnGap: '20px', rowGap: '30px' },
      [
        { x: 0, y: 0, w: 100, h: 50 },
        { x: 120, y: 0, w: 100, h: 50 },
        { x: 0, y: 80, w: 100, h: 50 },
        { x: 120, y: 80, w: 100, h: 50 },
      ]
    );
    const bands = gapBandsFor(el, cs);
    const cols = bands.filter((b) => b.axis === 'column');
    const rows = bands.filter((b) => b.axis === 'row');
    check('each row gets its own column gap', cols.length === 2, JSON.stringify(cols));
    check('the second row\'s gap is on the second row', cols.some((b) => b.y === 80), JSON.stringify(cols));
    check('and there is one gap between the rows', rows.length === 1, JSON.stringify(rows));
    check('sitting between them', rows[0].y === 50 && rows[0].h === 30, JSON.stringify(rows[0]));
    check('spanning the children\'s width', rows[0].x === 0 && rows[0].w === 220, JSON.stringify(rows[0]));
  });

  test('space-between: band is capped at gap, not free space', () => {
    const { el, cs } = parentWith(
      { display: 'flex', columnGap: '20px', rowGap: '0px' },
      [
        { x: 0, y: 0, w: 100, h: 50 },
        { x: 300, y: 0, w: 100, h: 50 },
      ]
    );
    const bands = gapBandsFor(el, cs);
    check('the space is still marked', bands.length === 1, JSON.stringify(bands));
    check('but only gap-wide', bands[0].w === 20, JSON.stringify(bands[0]));
    check('starting at the child before it', bands[0].x === 100, JSON.stringify(bands[0]));
  });

  test('nothing to draw: block, zero gap, one child, no children', () => {
    const none = parentWith({ display: 'block', columnGap: '20px', rowGap: '20px' }, [
      { x: 0, y: 0, w: 100, h: 50 },
      { x: 120, y: 0, w: 100, h: 50 },
    ]);
    check('a block element has no gaps', gapBandsFor(none.el, none.cs).length === 0);

    const zero = parentWith({ display: 'flex', columnGap: '0px', rowGap: '0px' }, [
      { x: 0, y: 0, w: 100, h: 50 },
      { x: 100, y: 0, w: 100, h: 50 },
    ]);
    check('a zero gap draws nothing', gapBandsFor(zero.el, zero.cs).length === 0);

    const one = parentWith({ display: 'flex', columnGap: '20px', rowGap: '20px' }, [
      { x: 0, y: 0, w: 100, h: 50 },
    ]);
    check('one child has nothing to be between', gapBandsFor(one.el, one.cs).length === 0);

    const empty = parentWith({ display: 'grid', columnGap: '20px', rowGap: '20px' }, []);
    check('and no children at all is fine', gapBandsFor(empty.el, empty.cs).length === 0);
  });

  test('hidden child (display:none) is not a gap boundary', () => {
    const { el, cs } = parentWith(
      { display: 'grid', columnGap: '20px', rowGap: '0px' },
      [
        { x: 0, y: 0, w: 100, h: 50 },
        { x: 0, y: 0, w: 0, h: 0, display: 'none' },
        { x: 120, y: 0, w: 100, h: 50 },
      ]
    );
    const bands = gapBandsFor(el, cs);
    check('a hidden child is not a gap boundary', bands.length === 1, JSON.stringify(bands));
    check('and the gap spans the two real children', bands[0].x === 100 && bands[0].w === 20, JSON.stringify(bands[0]));
  });

  test('overlapping children have no gap to show', () => {
    const { el, cs } = parentWith(
      { display: 'flex', columnGap: '20px', rowGap: '0px' },
      [
        { x: 0, y: 0, w: 100, h: 50 },
        { x: 90, y: 0, w: 100, h: 50 },
      ]
    );
    check('overlapping children have no gap to show', gapBandsFor(el, cs).length === 0, JSON.stringify(gapBandsFor(el, cs)));
  });
});
