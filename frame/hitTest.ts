// Hit-testing: which node, and which occurrence of it, a pointer is over.
import { isElement } from './nodeBoxes.js';
import { inFocus, inScope, PATH_ATTR, pathsOf, regions, runsOf, taggedPlaces } from './pageModel.js';

// Which rendered copy of a node the target sits in. A node inside a loop
// is recorded once per item, so the runs are the instances in order.
const occurrenceOf = (path: string, target: Node): number => {
  const runs = runsOf(path);
  if (runs && runs.length > 1) {
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i];
      if (!run) continue;
      for (const n of run) {
        if (!n.isConnected) continue;
        if (n === target || (isElement(n) && n.contains(target))) return i;
      }
    }
    return 0;
  }
  // A node addressed by its tag rather than by markers has no runs at all —
  // a link inside a list item is written as part of an inline run, and a
  // marker between the words would render as a space. Its copies are the
  // tagged elements, counted in the same order the boxes are measured in.
  const places = taggedPlaces(path);
  if (places.length > 1) {
    for (let i = 0; i < places.length; i++) {
      const el = places[i]?.el;
      if (el && (el === target || el.contains(target))) return i;
    }
  }
  return 0;
};

// Nodes that render as a line — an empty <div>, an <hr>, a wrapper whose
// children are all absolutely positioned. They have a box, and the app draws
// it, but nothing can be *inside* something zero pixels tall, so the hit test
// below always lands on the parent and they'd be reachable only from the
// structure. Hit-test those with a few pixels of slack instead, which is how
// wide the outline looks anyway.
const THIN = 3; // a box this flat can't be entered
const THIN_SLACK = 5; // …so accept the cursor this near it
interface ThinTarget {
  path: string;
  el: Element;
  box: DOMRect;
}
let thinCache: ThinTarget[] | null = null;
/** Boxes moved, or the scope changed: measure the thin targets again. */
export const forgetThinTargets = () => {
  thinCache = null;
};
const thinTargets = (): ThinTarget[] => {
  if (thinCache) return thinCache;
  thinCache = [];
  for (const el of document.querySelectorAll<Element>(`[${PATH_ATTR}]`)) {
    if (!inFocus(el)) continue;
    const p = pathsOf(el).find(inScope);
    if (!p) continue;
    const b = el.getBoundingClientRect();
    // Fully collapsed (0×0) is left alone: the app draws no outline for it,
    // so snapping to it would highlight nothing.
    if (b.width < 1 && b.height < 1) continue;
    if (b.height > THIN && b.width > THIN) continue;
    thinCache.push({ path: p, el, box: b });
  }
  return thinCache;
};

// The deepest line-thin node the cursor is within slack of. Constrained to
// descendants of what the normal hit test found, so this only ever refines
// the answer — it can't jump to something else on the page.
const thinAt = (x: number, y: number, best: string | null): ThinTarget | null => {
  let hit: ThinTarget | null = null;
  let hitDepth = best ? best.split('.').length : 0;
  for (const t of thinTargets()) {
    if (best && !t.path.startsWith(best + '.')) continue;
    const depth = t.path.split('.').length;
    if (depth <= hitDepth) continue;
    const b = t.box;
    if (x < b.left - THIN_SLACK || x > b.right + THIN_SLACK) continue;
    if (y < b.top - THIN_SLACK || y > b.bottom + THIN_SLACK) continue;
    hit = t;
    hitDepth = depth;
  }
  return hit;
};

export interface NodeHit {
  path: string | null;
  occurrence: number;
  outside: boolean;
}

// Deepest marked node whose rendered DOM contains the target, plus which
// instance of it was hit — the app outlines only that one.
const nodeAt = (target: Node, x: number | null = null, y: number | null = null): NodeHit => {
  // Clones the page's own scripts made aren't in any recorded run, so the
  // tag is the only way to reach them — without this, clicking a split
  // paragraph would select its parent instead.
  let tagged: Element | null = target instanceof Element ? target.closest(`[${PATH_ATTR}]`) : null;
  // What lights up has to contain the pointer.
  //
  // A page's own scripts are free to put a child's box outside its parent's,
  // and text animation does it as a matter of course: GSAP's SplitText gives
  // every word a line box taller than the line, so a word hangs thirteen
  // pixels above the component holding it — measured, on the page this came
  // from. The pointer in the space above a heading is over one of those
  // words; the browser says so, truthfully; and what got picked was a node
  // whose outline starts BELOW the pointer. Which reads, fairly, as the
  // margin above a thing being treated as part of the thing.
  //
  // So an element only answers for a point its own box holds. One that
  // doesn't hands the question to the element above it, which is what the
  // person was pointing at.
  const EDGE = 1; // the outline is drawn on the boundary; that pixel counts
  const holdsPoint = (el: Element): boolean => {
    const b = el.getBoundingClientRect();
    // No box at all — a <template>, something display:none — cannot answer.
    if (b.width === 0 && b.height === 0) return true;
    if (x === null || y === null) return true;
    return x >= b.left - EDGE && x <= b.right + EDGE && y >= b.top - EDGE && y <= b.bottom + EDGE;
  };
  while (x !== null && tagged && !holdsPoint(tagged)) {
    tagged = tagged.parentElement ? tagged.parentElement.closest(`[${PATH_ATTR}]`) : null;
  }
  // Walk out of any nested namespace until the tag belongs to the open file
  // — and, while an instance is focused, until it belongs to that instance:
  // a click on one of its siblings resolves to nothing, which is how the app
  // hears "done in here".
  while (tagged && !(inFocus(tagged) && pathsOf(tagged).some(inScope))) {
    tagged = tagged.parentElement ? tagged.parentElement.closest(`[${PATH_ATTR}]`) : null;
  }
  // Whether anything at all was under the pointer, focus aside. `null` means
  // the canvas could not place the click; `outside` means it could, somewhere
  // this file/instance doesn't own — and only the second is somebody looking
  // away from what they are editing. The app needs them apart: it backs out
  // of a component on one and must sit still for the other.
  const anyTag = target instanceof Element ? target.closest(`[${PATH_ATTR}]`) : null;
  let best: string | null = tagged ? (pathsOf(tagged).find(inScope) ?? null) : null;
  let bestDepth = best ? best.split('.').length : -1;
  for (const p of regions.keys()) {
    if (!inScope(p)) continue;
    const runs = runsOf(p) || [];
    const depth = p.split('.').length;
    if (depth <= bestDepth) continue;
    for (const run of runs) {
      let hit = false;
      for (const n of run) {
        if (n.isConnected && isElement(n) && (n === target || n.contains(target))) {
          hit = true;
          break;
        }
      }
      if (hit) {
        // Same rule for a node addressed by markers rather than by a tag:
        // its run has to be where the pointer is.
        if (x !== null && !run.some((n) => isElement(n) && holdsPoint(n))) break;
        best = p;
        bestDepth = depth;
        break;
      }
    }
  }
  // Nothing containing the cursor can be flat, so this runs last, over the
  // node that did win: a zero-height child of it takes precedence.
  if (x !== null && y !== null) {
    const thin = thinAt(x, y, best);
    if (thin) {
      return {
        path: thin.path,
        occurrence: occurrenceOf(thin.path, thin.el),
        outside: false,
      };
    }
  }
  // Resolved separately from the search above: when the winning path came
  // from the tag, its own runs were never scanned.
  return {
    path: best,
    occurrence: best ? occurrenceOf(best, target) : 0,
    outside: !best && !!anyTag,
  };
};

// What the pointer is actually over. A page script that calls
// setPointerCapture — drag carousels, sliders, anything with a grab
// cursor — makes every later pointer event, INCLUDING the click, report
// the capturing element as its target. Trusting e.target there selects the
// whole carousel however deep you click. Hit-test the cursor instead; a
// synthesised event with no coordinates keeps e.target.
export const targetAt = (e: MouseEvent): EventTarget | null =>
  (e.clientX || e.clientY ? document.elementFromPoint(e.clientX, e.clientY) : null) || e.target;

// Same resolution for hover, click and dblclick, so what lights up under the
// cursor is exactly what a click selects.
export const nodeAtEvent = (e: MouseEvent): NodeHit => {
  const t = targetAt(e);
  const target: Node = t instanceof Node ? t : document;
  return e.clientX || e.clientY ? nodeAt(target, e.clientX, e.clientY) : nodeAt(target);
};
