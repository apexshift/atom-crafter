// The spacing overlays: an element's margin and padding, and where its gap
// bands actually fall between its children.
import { isElement } from './nodeBoxes.js';
import { elementsWithPath, runsOf } from './pageModel.js';

// The element's own spacing, in px, for the box the style panel draws over the
// canvas: hovering `padding-top` there lights the strip of this element that
// padding-top actually occupies. Read from the computed style rather than the
// authored value, because that is the question being asked — where is it on
// the page, not what was typed.
const SIDES = ['top', 'right', 'bottom', 'left'] as const;

export interface GapBand {
  axis: 'column' | 'row';
  x: number;
  y: number;
  w: number;
  h: number;
}

// Where an element's `gap` actually is, as rectangles.
//
// Padding and margin are four numbers on the element itself, so the panel can
// draw them from the box alone. A gap is not: it lives BETWEEN children, and
// where those children are is a question only the laid-out page can answer —
// flex wraps, grid places, and neither is reconstructable from the parent's
// rectangle. So the bands are measured here, in the same viewport coordinates
// as every other rect, and the app only has to draw them.
//
// Measured, but never larger than the gap: with `justify-content:
// space-between` the space between two children is the gap PLUS the free
// space shared out between them, and lighting all of that would say `gap` is
// bigger than it is. The band is capped at the computed gap and sits against
// the child before it, which is the part of that space the property is
// actually responsible for.
export const gapBandsFor = (el: Element, cs: CSSStyleDeclaration): GapBand[] => {
  const display = cs.display;
  if (!/(^|\s)(flex|grid|inline-flex|inline-grid)$/.test(display)) return [];
  const colGap = parseFloat(cs.columnGap) || 0;
  const rowGap = parseFloat(cs.rowGap) || 0;
  if (colGap <= 0 && rowGap <= 0) return [];

  const kids: DOMRect[] = [];
  for (const child of el.children) {
    if (child.tagName === 'TEMPLATE') continue;
    const r = child.getBoundingClientRect();
    // A child with no box is not somewhere a gap can be seen.
    if (r.width <= 0 && r.height <= 0) continue;
    const cd = window.getComputedStyle(child).display;
    if (cd === 'none' || cd === 'contents') continue;
    kids.push(r);
  }
  if (kids.length < 2) return [];

  // Children grouped into visual rows: two that overlap vertically are on
  // the same line, whether that line came from flex-wrap or from grid.
  const byTop = [...kids].sort((a, b) => a.top - b.top || a.left - b.left);
  const rows: { top: number; bottom: number; items: DOMRect[] }[] = [];
  for (const r of byTop) {
    const row = rows[rows.length - 1];
    const overlaps = row && r.top < row.bottom - 1 && r.bottom > row.top + 1;
    if (row && overlaps) {
      row.items.push(r);
      row.top = Math.min(row.top, r.top);
      row.bottom = Math.max(row.bottom, r.bottom);
    } else {
      rows.push({ top: r.top, bottom: r.bottom, items: [r] });
    }
  }

  const bands: GapBand[] = [];
  // Between columns, within each row.
  if (colGap > 0) {
    for (const row of rows) {
      const across = [...row.items].sort((a, b) => a.left - b.left);
      for (let i = 1; i < across.length; i++) {
        const prev = across[i - 1];
        const cur = across[i];
        if (!prev || !cur) continue;
        const space = cur.left - prev.right;
        const w = Math.min(space, colGap);
        if (w <= 0.5) continue;
        bands.push({
          axis: 'column',
          x: prev.right,
          y: row.top,
          w,
          h: row.bottom - row.top,
        });
      }
    }
  }
  // Between rows, across the width the children occupy.
  if (rowGap > 0) {
    for (let i = 1; i < rows.length; i++) {
      const prevRow = rows[i - 1];
      const row = rows[i];
      if (!prevRow || !row) continue;
      const space = row.top - prevRow.bottom;
      const h = Math.min(space, rowGap);
      if (h <= 0.5) continue;
      const span = [...prevRow.items, ...row.items];
      const left = Math.min(...span.map((r) => r.left));
      const right = Math.max(...span.map((r) => r.right));
      bands.push({
        axis: 'row',
        x: left,
        y: prevRow.bottom,
        w: right - left,
        h,
      });
    }
  }
  return bands;
};

export interface Spacing {
  padding: Record<(typeof SIDES)[number], number>;
  margin: Record<(typeof SIDES)[number], number>;
  gaps: GapBand[];
}

export const spacingForPath = (p: string): (Spacing | null)[] => {
  const out: Element[] = [];
  for (const run of runsOf(p) || []) {
    const el = run.find((n): n is Element => isElement(n) && n.tagName !== 'TEMPLATE');
    if (el) out.push(el);
  }
  if (!out.length) out.push(...elementsWithPath(p));
  return out.map((el) => {
    try {
      const cs = window.getComputedStyle(el);
      const box = (kind: 'padding' | 'margin'): Record<(typeof SIDES)[number], number> => {
        const result: Record<(typeof SIDES)[number], number> = { top: 0, right: 0, bottom: 0, left: 0 };
        for (const s of SIDES) result[s] = parseFloat(cs.getPropertyValue(`${kind}-${s}`)) || 0;
        return result;
      };
      return {
        padding: box('padding'),
        margin: box('margin'),
        gaps: gapBandsFor(el, cs),
      };
    } catch {
      // Whatever went wrong measuring one element, the boxes everything else
      // depends on still have to be reported.
      return null;
    }
  });
};
