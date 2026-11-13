// The page model: which DOM nodes stand for which model node, and which of
// them the app is addressing right now. Every other canvas module reads it;
// only this one writes it. The state is module-private, so a reader can't
// keep a copy that drifts — it asks.
import { ATTR, COMMENT, MSG } from '../../shared/canvasProtocol.js';
import { addNode, isComment, isElement, toRect, type Rect, type Run } from './nodeBoxes.js';

// Pages served through the app's marker plugin wrap every model node in
// <!--atom-s:path--> / <!--atom-e:path--> comment pairs. Record each pair's
// run of sibling DOM nodes, then take the markers out.
//
// Comments, not elements: a <template> counts for :nth-child, :first-child,
// + and ~ like anything else, so the markers this replaced shifted the
// page's own structural selectors for as long as they were in the DOM —
// through first paint, since they can only be removed once the run has been
// recorded. A comment is invisible to all of those. The exception is a
// slotted node, whose markers must carry its `slot` attribute to travel
// with it: an attribute needs an element, so those stay <template>s and are
// read here too.
const regionMap = new Map<string, Run[]>(); // path -> [ [node, ...], ... ]
/** Every recorded path's runs, as last collected — read-only outside this module. */
export const regions: ReadonlyMap<string, Run[]> = regionMap;
let trackedPaths: string[] = [];
/** The paths the app is watching the boxes of. */
export const tracked = (): readonly string[] => trackedPaths;
// The file the app is addressing: empty for the page, or a component's
// namespace while one is open. Every .astro under src carries markers now,
// so hover and click must resolve within the file being edited.
let activeScope = '';
export const inScope = (p: string) => (activeScope ? p.startsWith(activeScope) : !p.includes('|'));

// Which rendered copy of the open component is being edited. A component
// used inside a loop renders once per item, and drilling into one card
// means THAT card — so everything below (outlines, hit testing, the classes
// the style panel reads) narrows to the nodes that one instance put on the
// page. Its siblings stay as dim and as unclickable as the rest of it.
let focusPath = '';
let focusOcc = 0;
// A run whose every node has left the document isn't an instance any more:
// a patched page collects fresh runs and leaves the old ones in the map.
export const isLive = (run: Run) => run.some((n) => n.isConnected);
// Undefined until asked, then null (nothing to narrow) or the run of nodes
// the focused instance rendered. Recomputed whenever the DOM moves — a
// patched page rebuilds the regions these come from.
let focusCache: Run | null | undefined;
/** The DOM moved, or the question did: work the focused instance out again. */
export const forgetFocus = () => {
  focusCache = undefined;
};
export const focusRoots = (): Run | null => {
  if (focusCache !== undefined) return focusCache;
  focusCache = null;
  if (focusPath) {
    const runs = (regions.get(focusPath) || []).filter(isLive);
    // Any run at all is the instance that was opened, and everything below —
    // outlines, hit testing, what a scroll-to aims at — should mean THAT one.
    // This used to require two: with `<Button/>` written three times in a
    // page, each has its own path, so the one that was opened has a single
    // run, no narrowing happened, and the component's own paths resolved to
    // all three instances at once — three outlines on screen, and a scroll
    // that went to whichever came first in the document.
    //
    // Zero runs still doesn't narrow: a layout's marker pair is split across
    // <head> and <body> and never pairs up, and narrowing to nothing would
    // hide the page.
    if (runs.length) focusCache = runs[focusOcc] || runs[0] || null;
    else {
      // No marker pair at all: the instance is addressed by attribute — a
      // component rendered into another one's slot, or one whose root is a
      // conditional. Its places are the tagged elements, and the occurrence
      // picks the one that was opened, exactly as the click that opened it
      // counted them.
      //
      // Without this, nothing narrowed while such a component was open, and
      // every path inside it meant every instance on the page: 53 elements
      // answer to Button's `button_text`, so its outline was the union of all
      // of them — a box a thousand pixels tall — and the button itself
      // reported four boxes, one per copy, with the selected one among them
      // only by luck.
      //
      // The nested reads inside taggedPlaces ask focusRoots again; the cache
      // is already null by then, so they narrow to nothing and this decides
      // the answer, rather than recurring.
      const places = taggedPlaces(focusPath);
      const one = places[focusOcc] || places[0];
      if (one) focusCache = [one.el];
    }
  }
  return focusCache;
};
export const inFocus = (n: Node): boolean => {
  const roots = focusRoots();
  if (!roots) return true;
  return roots.some((f) => f === n || (isElement(f) && f.contains(n)));
};
// The occurrences of a path that are on the page, narrowed to the focused
// instance when there is one. Rects, classes and occurrence numbering all
// read this, so "the second copy" means the same thing to all of them.
export const runsOf = (p: string): Run[] | undefined => {
  const runs = regions.get(p);
  if (!runs) return runs;
  const live = runs.filter(isLive);
  return focusRoots() ? live.filter((run) => run.some(inFocus)) : live;
};
// Whether the markers have been walked yet. The app can ask about a node
// before then — a selection made while the page is still parsing, or in the
// instant after a patch — and the honest answer is "not yet", not "no such
// element". Every answer carries this so the asker can tell the two apart,
// and the announcement below tells it when to try again.
let mapped = false;
export const isMapped = () => mapped;
export const announceMapped = () => {
  mapped = true;
  try {
    window.parent.postMessage({ type: MSG.canvasReady }, '*');
  } catch {
    /* no parent to tell */
  }
};

// Element nodes also carry their path as an attribute, because the node
// references above go stale: the page's own scripts are free to rebuild
// the DOM, and text-animation libraries do exactly that — GSAP SplitText
// rewrites a paragraph as one clone per line, leaving the original element
// (the one recorded here) holding just the last line. Attributes ride
// along on clones, so the path can be re-resolved live. It has to be an
// attribute rather than leaving the <template> markers in the DOM: marker
// *nodes* would change what :first-child/:nth-child match.
export const PATH_ATTR = ATTR.path;

// An element can carry more than one path, space separated. The page
// addresses a slotted element by its page path (written into the markup by
// the serializer, since a slotted node can't be wrapped in markers); the
// component that renders the slot addresses that same element by its own
// path. Whichever file is open picks its namespace out of the list.
export const pathsOf = (el: Element): string[] => (el.getAttribute(PATH_ATTR) || '').split(' ').filter(Boolean);
// Which tags this file put on an element itself, as opposed to the ones the
// page arrived with. The serializer writes a tag into the markup wherever a
// marker pair can't go — a slotted node, a word in an inline run, a component
// whose root is a conditional — and those belong to the file. The ones added
// here are bookkeeping, and only bookkeeping is ours to withdraw.
const ourTags = new WeakMap<Element, Set<string>>();
// The shortest path this element carries in each component file — a marker
// run tags every element it holds, so one element can carry several paths in
// the same file, and the shortest of them is the highest node it stands for.
const nsOf = (el: Element): Map<string, string> => {
  const out = new Map<string, string>();
  for (const p of pathsOf(el)) {
    const bar = p.indexOf('|');
    if (bar === -1) continue;
    const file = p.slice(0, bar + 1);
    const inner = p.slice(bar + 1);
    const had = out.get(file);
    if (had === undefined || inner.length < had.length) out.set(file, inner);
  }
  return out;
};

// The nearest ancestor that stands for a node this one is nested UNDER, in
// the same file. Null means this element is where that file's rendering
// begins — the root of a component instance.
const nsParent = (el: Element, file: string, inner: string | undefined): Element | null => {
  let up = el.parentElement ? el.parentElement.closest(`[${PATH_ATTR}]`) : null;
  while (up) {
    const theirs = nsOf(up).get(file);
    if (theirs !== undefined && inner !== undefined && inner.startsWith(`${theirs}.`)) return up;
    up = up.parentElement ? up.parentElement.closest(`[${PATH_ATTR}]`) : null;
  }
  return null;
};

// What the page calls a component instance belongs on the element the
// instance rendered as its root. It does not always land there: the
// serializer hands the page's path to the component as a prop, and the
// component decides where its `...rest` goes. A form field forwards it to the
// <select>, so a FormSelect was named on the control and not on the <label>
// around it — and everything downstream meant the control. The outline drew
// around the box and left the field's own label outside it, and a click on
// that label reached past the component to whatever contained it.
//
// Only for an element that is inside a component's rendering and is not the
// root of any of them. An element that IS a root already answers for its own
// instance, and its page path is its own name: a page section is the root of
// Section.astro and sits inside the layout's slot, so it carries a path in
// the layout's namespace too — climbing that would put the section's name on
// <body>.
//
// The path is added to the root rather than moved off the element the
// component put it on: that element still answers to it in the component's
// own file, and the outermost of the two is what the boxes and the hit
// testing already prefer.
// Whether a page path on this element ARRIVED here — the caller's name for an
// instance, riding in on `{...rest}` — as opposed to being the element's own
// name.
//
// The serializer writes an element's own path first and whatever came in on
// the spread after it, and the tags this file adds are known (`ourTags`), so
// what is left is what the page was served with. A page path at the head of
// that list is the element's own name: the page wrote `<section>` and the
// serializer tagged that very element, and there is nothing to work out.
//
// Without this, a plain section slotted into a layout was promoted — it
// carries a path in the LAYOUT's namespace, because the collector tags
// everything inside a marker run, and it is not the root of that namespace,
// so the climb ran all the way to <html>. A designer export is exactly that
// shape: nine sections, all nine names ending up on <html>, and selecting
// any one of them outlined the entire page.
const rodeIn = (el: Element, path: string): boolean => {
  const mine = ourTags.get(el);
  const written = pathsOf(el).filter((p) => !mine?.has(p));
  const at = written.indexOf(path);
  return at > 0 && written.slice(0, at).some((p) => p.includes('|'));
};

const promoteInstanceTags = () => {
  for (const el of [...document.querySelectorAll<Element>(`[${PATH_ATTR}]`)]) {
    const page = pathsOf(el).filter((p) => !p.includes('|') && rodeIn(el, p));
    if (!page.length) continue;
    const ns = nsOf(el);
    if (!ns.size) continue;
    let file: string | null = null;
    for (const [f, inner] of ns) {
      if (!nsParent(el, f, inner)) {
        file = null;
        break;
      } // a root: leave it alone
      if (!file) file = f;
    }
    if (!file) continue;
    let at: Element = el;
    for (;;) {
      const up = nsParent(at, file, nsOf(at).get(file));
      if (!up) break;
      at = up;
    }
    if (at === el) continue;
    for (const p of page) addPath(at, p);
  }
};

function addPath(el: Element, p: string) {
  const list = pathsOf(el);
  if (list.includes(p)) return;
  list.push(p);
  el.setAttribute(PATH_ATTR, list.join(' '));
  let mine = ourTags.get(el);
  if (!mine) {
    mine = new Set<string>();
    ourTags.set(el, mine);
  }
  mine.add(p);
}
// The elements a path is on, one per copy — outermost only. A path can land
// on an element AND on something inside it: inside slot content the marker
// is written onto the markup (see serializeNodeMarked), and a component that
// spreads its rest props puts it on whatever element it spreads onto, which
// may sit inside the one the collector tagged. Those are one copy addressed
// twice, and counting them as two made a node with a single instance report
// "copy 2" for a click in the wrong half of itself — and the classes and
// spacing lists, which are one entry per occurrence, disagree with the boxes.
export const elementsWithPath = (p: string): Element[] => {
  const all = [...document.querySelectorAll<Element>(`[${PATH_ATTR}]`)].filter(
    (el) => pathsOf(el).includes(p) && inFocus(el),
  );
  return all.filter((el) => !all.some((other) => other !== el && other.contains(el)));
};

// The path a node marks, or null when it isn't a marker. `kind` is 's'/'e'.
const markerPath = (n: Node | null, kind: 's' | 'e'): string | null => {
  if (!n) return null;
  if (isComment(n)) {
    const tag = COMMENT.prefix(kind);
    return n.data.startsWith(tag) ? n.data.slice(tag.length) : null;
  }
  if (isElement(n) && n.tagName === 'TEMPLATE') return n.getAttribute(ATTR.marker(kind));
  return null;
};

export const collectRegions = () => {
  // Runs that have left the document go first. A patched page collects
  // again, and what it collected last time is either the same nodes (the
  // patch morphed them in place) or nodes that are gone — never a second
  // copy of the node, however many times the page is edited.
  for (const [p, runs] of regionMap) {
    const live = runs.filter(isLive);
    if (live.length) regionMap.set(p, live);
    else regionMap.delete(p);
  }
  // One pass in document order over both marker forms — the deeper path has
  // to be seen last so that it wins the tag on an element they share.
  // Walked by hand rather than with a TreeWalker: this runs in the preload's
  // isolated world, and depending on nothing but firstChild/nextSibling
  // keeps it working whatever that world does or doesn't expose. It is also
  // the only thing standing between the page and no outlines at all —
  // startOutlines gives up entirely when nothing is recorded.
  const starts: (Element | Comment)[] = [];
  const markers: (Element | Comment)[] = [];
  const visit = (parent: Node) => {
    for (let n = parent.firstChild; n; n = n.nextSibling) {
      // markerPath only ever answers for a Comment or a <template> Element
      // (see its own body), so both marker lists only ever hold one of those.
      if (isElement(n) || isComment(n)) {
        const isStart = markerPath(n, 's') !== null;
        if (isStart) starts.push(n);
        if (isStart || markerPath(n, 'e') !== null) markers.push(n);
      }
      if (isElement(n)) visit(n);
    }
  };
  visit(document);
  // What each path was found to hold this pass, so a tag left on an element
  // the region no longer contains can be taken off again (below).
  const collected = new Map<string, Set<Node>>();
  for (const s of starts) {
    const p = markerPath(s, 's');
    if (p === null) continue;
    // The run ends at the matching close marker, and a run with no close
    // marker among its siblings is EMPTY — never "everything after it".
    // Both markers are written as siblings around the node, so a start
    // whose end isn't there has lost it, and the honest reading of that is
    // that the region holds nothing. Swallowing instead put the following
    // element inside the region, which then answered for clicks on it: the
    // docs footer reported a comment when its fine print was clicked.
    let end: Node | null = null;
    for (let n = s.nextSibling; n; n = n.nextSibling) {
      if (markerPath(n, 'e') === p) {
        end = n;
        break;
      }
    }
    const run: Run = [];
    for (let n = s.nextSibling; n && n !== end; n = n.nextSibling) {
      if (!end) break;
      run.push(n);
      // A chunk group's run contains its members, which are marked too —
      // document order puts the deeper path last, so it wins the tag.
      if (isElement(n) && n.tagName !== 'TEMPLATE') addPath(n, p);
    }
    let collectedForP = collected.get(p);
    if (!collectedForP) {
      collectedForP = new Set<Node>();
      collected.set(p, collectedForP);
    }
    for (const n of run) collectedForP.add(n);
    if (!regionMap.has(p)) regionMap.set(p, []);
    const runs = regionMap.get(p);
    if (!runs) continue;
    // The same place, collected again: it replaces itself. Appending would
    // make one node look like many — the same box drawn over and over (and
    // the overlays are translucent, so a node hovered after fourteen edits
    // was painted fourteen times, an opaque wash over the page), and every
    // count of "which copy" off by however many edits had been made.
    const again = runs.findIndex((r) => r.some((n) => run.includes(n)));
    if (again >= 0) runs[again] = run;
    else runs.push(run);
  }
  // A tag WE added is only good while the region still holds the element. They
  // used to accumulate and never come off, so one bad pass — a marker briefly
  // out of place — left an element permanently answering to a path it wasn't
  // in.
  //
  // The tags the markup came with are not ours to withdraw, and taking them
  // meant a click landing nowhere. Five buttons on a page all carry
  // `Button.astro|0.0.0` — the component's own root, the same path in every
  // instance — and only the ones a marker pair happened to wrap counted as
  // collected, so the rest lost the tag. Open Button.astro, click one of
  // those, and the canvas could not place the click at all: no path in the
  // open file, but something under the pointer, which reads as "looked away"
  // and closed the component you were editing.
  for (const el of document.querySelectorAll<Element>(`[${PATH_ATTR}]`)) {
    const mine = ourTags.get(el);
    const kept = pathsOf(el).filter((p) => !mine?.has(p) || !collected.has(p) || collected.get(p)?.has(el));
    if (kept.length === pathsOf(el).length) continue;
    for (const p of pathsOf(el)) if (!kept.includes(p)) mine?.delete(p);
    if (kept.length) el.setAttribute(PATH_ATTR, kept.join(' '));
    else el.removeAttribute(PATH_ATTR);
  }
  for (const n of markers) n.remove();
  promoteInstanceTags();
  focusCache = undefined; // new runs — the focused instance may be among them
};

// The tagged elements that are really PLACES, each with its box.
//
// No marker pair — a slotted element, or a word inside an inline run, carries
// its path as an attribute instead: a marker beside either would land in the
// wrong slot or add a space between words. Inside a loop that means one
// tagged element per item, and they are the occurrences of that node.
//
// One list, read by the boxes AND by the click that picks one of them, so
// "the second copy" means the same thing to both. It didn't: the outlines
// counted tagged elements and the click counted marker runs, of which a
// tagged node has none — so clicking the second link in a list reported
// occurrence 0 and the first one lit up.
export const taggedPlaces = (p: string): { el: Element; rect: Rect }[] => {
  const out: { el: Element; rect: Rect }[] = [];
  for (const el of elementsWithPath(p)) {
    const acc = addNode(null, el);
    if (acc) out.push({ el, rect: toRect(acc) });
  }
  // A line splitter leaves hollow copies of an element behind; they are not
  // places, and counting them would shift every occurrence after them.
  const real = out.filter((e) => e.rect.w > 0 && e.rect.h > 0);
  return real.length ? real : out;
};

// Whether the app has addressed this frame at all: only a design canvas
// tracks paths, so only a design canvas turns clicks into selections.
let designMode = false;
export const isDesignMode = () => designMode;

// Interaction is on: the page receives the pointer the way a visitor would.
// The listeners that cancel clicks and post selections ask this and return
// first. Tracked paths and design mode stay as they were.
let interactionOn = false;
export const isInteractionOn = () => interactionOn;
export const setInteractionOn = (on: boolean) => {
  interactionOn = on;
};

/**
 * Address this frame with the app's question: which paths to measure, in which file,
 * narrowed to which instance. Returns a key for the page-wide part of it —
 * the scope and instance, which decide which nodes are asked about at all.
 */
export const addressFrame = (q: { paths: string[]; scope: string; focus: string; focusOcc: number }): string => {
  designMode = true;
  trackedPaths = q.paths;
  activeScope = q.scope;
  focusPath = q.focus;
  focusOcc = q.focusOcc;
  focusCache = undefined;
  return `${activeScope}|${focusPath}|${focusOcc}`;
};
