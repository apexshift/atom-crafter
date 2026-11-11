// What a node IS on the page, per occurrence: its boxes, its classes, its
// elements. Read from the page model; writes nothing.
import { ATOMCRAFTER_CLASSES } from '../../shared/inlineEditTags.js';
import { addNode, isElement, toRect, withoutHollow, type Box, type Rect } from './nodeBoxes.js';
import { elementsWithPath, PATH_ATTR, pathsOf, regions, runsOf, taggedPlaces } from './pageModel.js';

// The box of the nearest descendants that DO have regions, unioned. Used for
// a node whose own markers could not survive the HTML parser: a layout wraps
// <html>, so its start marker is hoisted into <head> and its end into <body>
// — never siblings, so the pair is never found. Its children are inside the
// body and marked normally, and their union is exactly the layout's box.
const rectsFromDescendants = (p: string): Rect[] | null => {
  const prefix = p + '.';
  let best = Infinity;
  const paths: string[] = [];
  for (const key of regions.keys()) {
    if (!key.startsWith(prefix)) continue;
    const depth = key.split('.').length;
    if (depth < best) {
      best = depth;
      paths.length = 0;
    }
    if (depth === best) paths.push(key);
  }
  let acc: Box | null = null;
  for (const key of paths) {
    for (const run of runsOf(key) || []) {
      for (const n of run) acc = addNode(acc, n);
    }
  }
  return acc ? [toRect(acc)] : null;
};

// One rect per marker-pair occurrence (a loop child renders once per
// item — each instance gets its own box), unioned across the nodes
// inside each occurrence.
export const rectsForPath = (p: string): Rect[] | null => {
  const runs = runsOf(p);
  if (!runs) {
    const places = taggedPlaces(p);
    return places.length ? places.map((e) => e.rect) : rectsFromDescendants(p);
  }
  const out: Rect[] = [];
  for (const run of runs) {
    let acc: Box | null = null;
    for (const n of run) acc = addNode(acc, n);
    if (acc) out.push(toRect(acc));
  }
  // A single node can still be many elements on the page — see PATH_ATTR:
  // a split paragraph's original element covers only its last line, and
  // the rest of it lives in clones. Union every tagged piece back into one
  // box. Repeated occurrences (a loop child, once per item) are meant to
  // stay separate boxes, so they keep the per-run rects above.
  if (runs.length === 1) {
    let acc: Box | null = (runs[0] || []).reduce(addNode, null);
    for (const el of elementsWithPath(p)) acc = addNode(acc, el);
    // Nothing measurable: fall through to the children (see below).
    if (acc) return [toRect(acc)];
  }
  if (out.length) return out;
  // Every run measured nothing, yet the node may well be on screen: a page
  // script can replace the recorded nodes outright (a marquee that clones its
  // track, a slider that rebuilds slides). The tag survives on the clones, so
  // re-resolve from the live DOM — one box per tagged element, in document
  // order, which is the order occurrences are counted in. Without this a
  // looped node under such a script draws no outline at all, even though
  // clicking it still selects (nodeAt reads the same tag).
  const tagged = elementsWithPath(p);
  if (tagged.length) {
    for (const el of tagged) {
      const acc = addNode(null, el);
      if (acc) out.push(toRect(acc));
    }
    const real = withoutHollow(out);
    if (real.length) return real;
  }
  // A region that exists but contains nothing with a box — the layout case:
  // its start marker is orphaned in <head>, so the walk collected the head's
  // scripts and links rather than the page. Its children still measure.
  return rectsFromDescendants(p);
};

// The classes this file puts on the page itself, which the app must never see
// among the element's own: they would show up in the class picker, in the
// selector well, and in the navigator's labels as if the project had written
// them.
export const ownClasses = (el: Element): string[] => [...el.classList].filter((c) => !ATOMCRAFTER_CLASSES.has(c));

// The classes actually on the page for a node, one entry per occurrence (a
// node inside a loop renders once per item). The model can't answer this:
// `class:list={[...]}` and `class={expr}` are expressions, so the authored
// source has no class text to read — only the rendered element knows what
// the expression evaluated to for THIS instance.
export const classesForPath = (p: string): string[][] => {
  const out: string[][] = [];
  for (const run of runsOf(p) || []) {
    const el = run.find((n): n is Element => isElement(n) && n.tagName !== 'TEMPLATE');
    if (el) out.push(ownClasses(el));
  }
  if (!out.length) {
    for (const el of elementsWithPath(p)) {
      out.push(ownClasses(el));
    }
  }
  return out;
};

// The elements a node is on the page — what the style panel's questions and
// inline editing ask about.
//
// The style panel used to answer "does this selector target this element?"
// by walking the app's source tree, which stops at a component's edge: a
// rule hinging on a class the component renders (`.section > *`) looked like
// no match, and a class added by a script was invisible. The rendered page
// is right here, so ask it — Chromium's own selector engine, over the real
// DOM, knows every element and every class however it got there.
export const elementsForPath = (p: string): Element[] => {
  const out: Element[] = [];
  for (const run of runsOf(p) || []) {
    for (const n of run) {
      if (!isElement(n)) continue;
      // A run holds everything between the marker pair, which includes the
      // markers of anything nested — a component instance starts with its
      // own <template data-atom-s="…">. Those are detached once collected,
      // and they never describe the element: reporting one as the node's
      // identity tells the style panel the tag is `template` and there are
      // no classes. Same rule the rect measuring uses.
      if (!n.isConnected || n.tagName === 'TEMPLATE') continue;
      out.push(n);
    }
  }
  for (const el of elementsWithPath(p)) {
    if (!out.includes(el)) out.push(el);
  }
  // A node that renders nothing of its own (a component wrapping a fragment,
  // `display: contents`) still has descendants that do — the first of those
  // stands in for it, the same fallback the rect measuring uses.
  if (!out.length) {
    const first = [...document.querySelectorAll<Element>(`[${PATH_ATTR}]`)].find((el) =>
      pathsOf(el).some((x) => x.startsWith(p + '.')),
    );
    if (first) out.push(first);
  }
  return out;
};

// The first element a node put on the page, for the reads that need just one.
export const firstElementFor = (p: string): Element | null => {
  for (const run of runsOf(p) || []) {
    const el = run.find((n): n is Element => isElement(n) && n.tagName !== 'TEMPLATE');
    if (el && el.isConnected) return el;
  }
  return elementsWithPath(p)[0] || null;
};
