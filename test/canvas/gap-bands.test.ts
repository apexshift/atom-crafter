// @vitest-environment jsdom
// Ported from test/gap-bands.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Lift gapBandsFor out of the canvas engine without running the full script.
function loadGapBandsFor(window: Window & typeof globalThis) {
  const src = fs.readFileSync(
    path.join(__dirname, '..', '..', 'electron', 'canvas', 'spacing.ts'),
    'utf8',
  );
  const start = src.indexOf('const gapBandsFor = (el: Element, cs: CSSStyleDeclaration): GapBand[] => {');
  if (start === -1) throw new Error('gapBandsFor not found in electron/canvas/spacing.ts — has it been renamed?');
  const end = src.indexOf('\n};', start);
  const body = src.slice(start, end + '\n};'.length);
  // The lifted snippet is real TypeScript (typed params, a GapBand[] return),
  // so it has to be stripped before `new Function` — that only ever runs JS.
  const { outputText } = ts.transpileModule(body, {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
  });
  type GapBandFn = (el: Element, cs: Record<string, string>) => Array<{ axis: string; x: number; y: number; w: number; h: number }>;
  const raw: unknown = new Function('window', `${outputText}\nreturn gapBandsFor;`)(window);
  if (typeof raw !== 'function') throw new Error('gapBandsFor is not a function');
  return raw as GapBandFn;
}

describe('gap-bands — where an element\'s gap actually is on the page', () => {

  const place = (el: Element, box: { x: number; y: number; w: number; h: number }) => {
    Object.defineProperty(el, 'getBoundingClientRect', { configurable: true, value: () => ({
      left: box.x,
      top: box.y,
      right: box.x + box.w,
      bottom: box.y + box.h,
      width: box.w,
      height: box.h,
    }) });
  };

  const parentWith = (styles: Record<string, string>, kids: Array<{ x: number; y: number; w: number; h: number; display?: string }>) => {
    const el = document.createElement('div');
    for (const k of kids) {
      const child = document.createElement('div');
      place(child, k);
      Object.defineProperty(child, '__display', { configurable: true, value: k.display || 'block' });
      el.appendChild(child);
    }
    Object.defineProperty(window, 'getComputedStyle', { configurable: true, value: (node: Element) => {
      const d = Object.getOwnPropertyDescriptor(node, '__display');
      const disp = typeof d?.value === 'string' ? d.value : 'block';
      return { display: disp };
    } });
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
    expect(bands.length === 2, ['a row of three has two gaps', JSON.stringify(bands)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(bands.every((b) => b.axis === 'column'), ['both on the column axis', JSON.stringify(bands)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(bands[0].x === 100 && bands[0].w === 20, ['the first sits between the first two', JSON.stringify(bands[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(bands[1].x === 220 && bands[1].w === 20, ['the second between the next two', JSON.stringify(bands[1])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(bands.every((b) => b.y === 0 && b.h === 50), ['and each spans the row', JSON.stringify(bands)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
    expect(cols.length === 2, ['each row gets its own column gap', JSON.stringify(cols)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(cols.some((b) => b.y === 80), ['the second row\'s gap is on the second row', JSON.stringify(cols)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows.length === 1, ['and there is one gap between the rows', JSON.stringify(rows)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows[0].y === 50 && rows[0].h === 30, ['sitting between them', JSON.stringify(rows[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows[0].x === 0 && rows[0].w === 220, ['spanning the children\'s width', JSON.stringify(rows[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
    expect(bands.length === 1, ['the space is still marked', JSON.stringify(bands)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(bands[0].w === 20, ['but only gap-wide', JSON.stringify(bands[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(bands[0].x === 100, ['starting at the child before it', JSON.stringify(bands[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('nothing to draw: block, zero gap, one child, no children', () => {
    const none = parentWith({ display: 'block', columnGap: '20px', rowGap: '20px' }, [
      { x: 0, y: 0, w: 100, h: 50 },
      { x: 120, y: 0, w: 100, h: 50 },
    ]);
    expect(gapBandsFor(none.el, none.cs).length === 0, 'a block element has no gaps').toBe(true);

    const zero = parentWith({ display: 'flex', columnGap: '0px', rowGap: '0px' }, [
      { x: 0, y: 0, w: 100, h: 50 },
      { x: 100, y: 0, w: 100, h: 50 },
    ]);
    expect(gapBandsFor(zero.el, zero.cs).length === 0, 'a zero gap draws nothing').toBe(true);

    const one = parentWith({ display: 'flex', columnGap: '20px', rowGap: '20px' }, [
      { x: 0, y: 0, w: 100, h: 50 },
    ]);
    expect(gapBandsFor(one.el, one.cs).length === 0, 'one child has nothing to be between').toBe(true);

    const empty = parentWith({ display: 'grid', columnGap: '20px', rowGap: '20px' }, []);
    expect(gapBandsFor(empty.el, empty.cs).length === 0, 'and no children at all is fine').toBe(true);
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
    expect(bands.length === 1, ['a hidden child is not a gap boundary', JSON.stringify(bands)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(bands[0].x === 100 && bands[0].w === 20, ['and the gap spans the two real children', JSON.stringify(bands[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('overlapping children have no gap to show', () => {
    const { el, cs } = parentWith(
      { display: 'flex', columnGap: '20px', rowGap: '0px' },
      [
        { x: 0, y: 0, w: 100, h: 50 },
        { x: 90, y: 0, w: 100, h: 50 },
      ]
    );
    expect(gapBandsFor(el, cs).length === 0, ['overlapping children have no gap to show', JSON.stringify(gapBandsFor(el, cs))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
