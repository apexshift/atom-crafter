// The shapes every canvas module shares, and the box arithmetic that has no
// need of the page model: one node's box, grown into a running union.

// --- Small shared shapes -----------------------------------------------------

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Run = Node[];

export const isElement = (n: Node): n is Element => n.nodeType === 1;
export const isText = (n: Node): n is Text => n.nodeType === 3;
export const isComment = (n: Node): n is Comment => n.nodeType === 8;

// Grows `acc` (a left/top/right/bottom box, or null) by one node's box.
export const addNode = (acc: Box | null, n: Node): Box | null => {
  if (!n.isConnected) return acc;
  let b: { width: number; height: number; left: number; top: number; right: number; bottom: number } | null = null;
  if (isElement(n)) {
    if (n.tagName === 'TEMPLATE') return acc;
    b = n.getBoundingClientRect();
    // `display: contents` generates no box of its own, so the element
    // measures zero however big its content is. Astro sets it on
    // <astro-island>/<astro-slot>, which is every client: component — they
    // selected fine (hover walks the DOM) but drew no outline. Fall back to
    // the children, which do generate boxes.
    if (b.width === 0 && b.height === 0) {
      for (const c of n.childNodes) acc = addNode(acc, c);
      return acc;
    }
  } else if (isComment(n)) {
    return acc; // a marker still sitting in a recorded run — no box to add
  } else if (isText(n) && n.textContent?.trim()) {
    const range = document.createRange();
    range.selectNode(n);
    b = range.getBoundingClientRect();
  }
  if (!b || (b.width === 0 && b.height === 0)) return acc;
  if (!acc) return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
  return {
    left: Math.min(acc.left, b.left),
    top: Math.min(acc.top, b.top),
    right: Math.max(acc.right, b.right),
    bottom: Math.max(acc.bottom, b.bottom),
  };
};

export const toRect = (a: Box): Rect => ({
  x: a.left,
  y: a.top,
  w: a.right - a.left,
  h: a.bottom - a.top,
});

// A box with no width or no height, sitting beside boxes that have both.
//
// A line-splitter (GSAP's SplitText, Splitting.js) rebuilds a heading into
// one element per line and leaves the original inline elements behind, empty.
// Emptied, they still carry the path tag and still have a box — zero wide and
// a line tall — so the node that WAS a word now reported two places: a hollow
// one and the real one. The hollow one is first in the document, so it is the
// one an outline drew: a 1px bar against the left edge of the line.
//
// Kept when it is all there is: an element that genuinely renders nothing wide
// should still show where it sits.
export const withoutHollow = (list: Rect[]): Rect[] => {
  const real = list.filter((r) => r.w > 0 && r.h > 0);
  return real.length ? real : list;
};
