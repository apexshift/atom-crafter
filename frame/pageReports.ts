// What the canvas tells the app, and when: the tracked boxes (per frame,
// following a page that moves by itself) and the page-wide answers (which
// nodes rendered, are hidden, and what their classes came out as).
import { MSG } from '../shared/canvasProtocol.js';
import { forgetThinTargets } from './hitTest.js';
import { isElement, isText, type Rect } from './nodeBoxes.js';
import { classesForPath, firstElementFor, ownClasses, rectsForPath } from './nodeMeasures.js';
import { elementsWithPath, focusRoots, forgetFocus, inFocus, inScope, PATH_ATTR, pathsOf, regions, runsOf, tracked } from './pageModel.js';
import { spacingForPath, type Spacing } from './spacing.js';

// The boxes as last reported, so the watcher below can tell whether the page
// has moved since — see `followMotion`.
let lastSentRects: Record<string, Rect[] | null> = {};

export const sendRects = () => {
  if (!tracked().length) return;
  const rects: Record<string, Rect[] | null> = {};
  const classes: Record<string, string[][]> = {};
  const spacing: Record<string, (Spacing | null)[]> = {};
  for (const p of tracked()) {
    rects[p] = rectsForPath(p);
    classes[p] = classesForPath(p);
    spacing[p] = spacingForPath(p);
  }
  lastSentRects = rects;
  window.parent.postMessage({ type: MSG.rects, rects, classes, spacing }, '*');
};

// --- a page that moves by itself ------------------------------------------
//
// Every measurement is triggered by something that HAPPENED: a scroll,
// a mutation, a resize, an element changing size. A CSS animation is none of
// those. A marquee translates its track sixty times a second with the DOM
// untouched, the elements the same size and the page not scrolled — so a box
// was measured once, at the moment the node was selected, and then stood
// still while the thing it was drawn around travelled out from under it.
//
// A strip that renders its content twice makes that unreadable rather than
// merely wrong: the copy the outline was measured on moves away, the other
// copy arrives where it was, and the box looks like it is stuck on the first
// copy however far along you click.
//
// Nothing announces this, so the only way to know is to look. Measure the
// tracked boxes every so often, and when they have moved with nothing having
// happened, follow them frame by frame until they settle again.
const MOVE_SLACK = 0.5; // sub-pixel drift is not movement
const STILL_FRAMES = 20; // …and a third of a second of stillness is a stop
export const LOOK_EVERY = 200; // ms between looks while the page is holding still

const boxesMoved = (before: Rect[] | null | undefined, now: Rect[] | null | undefined): boolean => {
  if (!before || !now || before.length !== now.length) return true;
  for (let i = 0; i < now.length; i++) {
    const b = before[i];
    const nRect = now[i];
    for (const k of ['x', 'y', 'w', 'h'] as const) {
      if (Math.abs((b?.[k] ?? 0) - (nRect?.[k] ?? 0)) > MOVE_SLACK) return true;
    }
  }
  return false;
};

const trackedMoved = (): boolean => {
  for (const p of tracked()) {
    // Never reported yet is not movement: the send that reports it is
    // already on its way.
    if (!lastSentRects[p]) continue;
    if (boxesMoved(lastSentRects[p], rectsForPath(p))) return true;
  }
  return false;
};

/** Suites load this file under jsdom; the look interval can outlive the
 *  environment when Vitest moves on. Touching `document` then throws and
 *  fails the shard as an unhandled error even when every test passed. */
const pageAlive = (): boolean => typeof document !== 'undefined';

let following = false;
let stillFor = 0;
const followMotion = () => {
  if (!pageAlive()) {
    following = false;
    return;
  }
  if (!tracked().length) {
    following = false;
    return;
  }
  if (trackedMoved()) {
    stillFor = 0;
    // The measurements that go stale with the boxes. Not the `atomcrafter-opened`
    // class: painting it writes to the DOM, and a write on every frame of an
    // animation is a mutation storm answered by another measurement.
    forgetThinTargets();
    forgetFocus();
    sendRects();
  } else if (++stillFor >= STILL_FRAMES) {
    following = false;
    return;
  }
  requestAnimationFrame(followMotion);
};

export const watchMotion = () => {
  if (!pageAlive()) return;
  if (following || !tracked().length || !trackedMoved()) return;
  following = true;
  stillFor = 0;
  requestAnimationFrame(followMotion);
};

// What actually reached the page. Reported the positive way round, because
// a node can put nothing on screen in two ways: its markers are there with
// nothing between them (a component that returned null), or its markers
// never got emitted at all — everything inside a component that rendered
// nothing, whose slot content was never evaluated. Only the app knows the
// full node list, so it takes this set and treats the rest as unrendered.
//
// Structural only, no measuring, so it can cover every node in the file. A
// node that renders only whitespace counts as empty; one that renders a
// zero-size element does not, because something IS there.
//
// The scope and instance the page-wide answers were last worked out for.
// `undefined` until the first track, so the first one always answers.
let lastQuestion: string | undefined;
let lastRenderedKey = '';
export const sendRendered = () => {
  const rendered: string[] = [];
  for (const p of regions.keys()) {
    if (!inScope(p)) continue;
    let live = false;
    for (const run of runsOf(p) || []) {
      for (const n of run) {
        if (!n.isConnected) continue;
        if (isElement(n) && n.tagName !== 'TEMPLATE') live = true;
        else if (isText(n) && n.textContent?.trim()) live = true;
        if (live) break;
      }
      if (live) break;
    }
    // The tag survives on clones when a script rebuilds the DOM, so a node
    // whose recorded run went stale is still rendering something.
    if (!live && elementsWithPath(p).length) live = true;
    if (live) rendered.push(p);
  }
  // A slotted node is never wrapped in markers — it's addressed by the tag
  // alone (see pathsOf) — so it has no region to be found above. Anything
  // carrying a tag is on the page by definition.
  for (const el of document.querySelectorAll<Element>(`[${PATH_ATTR}]`)) {
    if (!inFocus(el)) continue;
    for (const p of pathsOf(el)) if (inScope(p) && !rendered.includes(p)) rendered.push(p);
  }
  sendStates(rendered);
  const key = rendered.join('\n');
  if (key === lastRenderedKey) return;
  lastRenderedKey = key;
  window.parent.postMessage({ type: MSG.renderedNodes, paths: rendered }, '*');
};

// Nodes that are on the page but not taking part in it: `display: none` (there
// and not drawn) and `pointer-events: none` (drawn and not clickable). Both
// are true of the element as the page computes it — they can arrive from any
// rule in any stylesheet, so the source cannot answer and the structure has
// no way to ask per row.
//
// Read in the same pass, and only for nodes that put an element on the page:
// a computed style is cheap to read one at a time and not free by the
// hundred, so this rides the walk that already happens rather than adding
// one of its own.
let lastStatesKey = '';

/** A generated box is any computed `content` other than `none` or `normal`. */
export const contentGeneratesBox = (content: string) => {
  const value = content.trim().toLowerCase();
  return value !== '' && value !== 'none' && value !== 'normal';
};

const generatesBox = (cs: CSSStyleDeclaration) =>
  contentGeneratesBox(cs.content || cs.getPropertyValue('content') || '');

const sendStates = (rendered: string[]) => {
  const hidden: string[] = [];
  const inert: string[] = [];
  const before: string[] = [];
  const after: string[] = [];
  for (const p of rendered) {
    const el = firstElementFor(p);
    if (!el) continue;
    try {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none') hidden.push(p);
      if (cs.pointerEvents === 'none') inert.push(p);
      const root = elementForGeneratedBox(p);
      if (!root) continue;
      if (generatesBox(window.getComputedStyle(root, '::before'))) before.push(p);
      if (generatesBox(window.getComputedStyle(root, '::after'))) after.push(p);
    } catch {
      /* an element that cannot be measured says nothing about itself */
    }
  }
  const key = `${hidden.join(' ')}|${inert.join(' ')}|${before.join(' ')}|${after.join(' ')}`;
  if (key === lastStatesKey) return;
  lastStatesKey = key;
  // `question` is the scope the walk used (`addressFrame`'s string). Empty until
  // the app has asked. All ignores a report from before that ask.
  window.parent.postMessage({
    type: MSG.nodeStates,
    hidden,
    inert,
    before,
    after,
    question: lastQuestion ?? '',
  }, '*');
};

// The classes each node actually ended up with. `class:list={[...]}` and
// `class={expr}` are expressions, so the source can't say what they resolve
// to — only the rendered element knows, and the structure has no way to ask
// per row. Reported for every node in the open file, first instance only:
// a label needs one answer, and where instances differ the first is the one
// the outline and the props panel are already showing.
let lastClassKey = '';
export const sendClasses = () => {
  const out: Record<string, string[]> = {};
  const tags: Record<string, string> = {};
  for (const p of regions.keys()) {
    if (!inScope(p)) continue;
    const list = classesForPath(p)[0];
    if (list && list.length) out[p] = list;
    const el = firstElementFor(p);
    if (el) tags[p] = el.tagName.toLowerCase();
  }
  // Slotted nodes have no marker pair, so they never appear above.
  for (const el of document.querySelectorAll<Element>(`[${PATH_ATTR}]`)) {
    if (!inFocus(el)) continue;
    const own = ownClasses(el);
    const tag = el.tagName.toLowerCase();
    for (const p of pathsOf(el)) {
      if (!inScope(p)) continue;
      if (own.length && !out[p]) out[p] = own;
      if (!tags[p]) tags[p] = tag;
    }
  }
  const key = JSON.stringify(out) + '\0' + JSON.stringify(tags);
  if (key === lastClassKey) return;
  lastClassKey = key;
  window.parent.postMessage({ type: MSG.nodeClasses, classes: out, tags }, '*');
};

// `atomcrafter-opened` on the instance being edited — the one that was actually
// double-clicked, not every copy of the component. It goes on the element(s)
// the instance rendered at its top level, which for a component with one root
// is that root; a component that renders two siblings marks both, because it
// has no single root to speak of.
//
// Painted from focusRoots(), so it means exactly what the outline, the hit
// testing and the scroll-to mean by "the open instance" — one place decides,
// and a component used inside a loop marks the card that was opened.
//
// Where the instance IS depends on how it was addressed. Most have a marker
// pair, and the run between it is them. A component whose root is a
// conditional has none: `{render && heading && (<details/>)}` renders the
// branch's own element and the serializer puts the path on that element
// rather than wrapping it — a marker beside it would land outside the branch,
// where it would mark the instance whether the branch rendered or not. Same
// for a component rendered into another one's slot. The element carrying the
// path is the instance, so that is what gets marked, and the occurrence picks
// the copy that was opened exactly as the click that opened it did.
// A component's region holds its <script> and <style> too. They are elements,
// and they are not what anyone means by the root of the component.
const UNRENDERED = new Set(['TEMPLATE', 'SCRIPT', 'STYLE', 'LINK', 'META', 'TITLE']);

/** The one element a generated box belongs to.
 *  A marker run counts only the elements it holds: two siblings are not one
 *  root, and an empty run does not borrow a descendant. With no markers, the
 *  element carrying the path is the instance (a conditional root, a slotted
 *  node). The first live run is the instance the rest of the canvas reads. */
const elementForGeneratedBox = (p: string): Element | null => {
  const runs = runsOf(p);
  const run = runs && runs.length ? runs[0] : null;
  if (run) {
    const tops: Element[] = [];
    for (const n of run) {
      if (!isElement(n) || !n.isConnected || UNRENDERED.has(n.tagName)) continue;
      tops.push(n);
    }
    // Two siblings in this run are not one root. A second copy is another
    // run, and the first run is the instance the rest of the canvas reads.
    // Indexed access is `Element | undefined`; the caller wants null.
    const only = tops.length === 1 ? tops[0] : null;
    return only ?? null;
  }
  // No live marker run. The element carrying the path is the instance: a
  // conditional root, a slotted node, or a copy whose markers have gone.
  // One entry per copy, so the first is that instance, not a second root.
  // A descendant that only extends the path is not in this list.
  return elementsWithPath(p)[0] ?? null;
};

const openedRoots = (): Element[] => (focusRoots() || []).filter((n): n is Element => isElement(n) && !UNRENDERED.has(n.tagName));

let openedEls: Element[] = [];
export const paintOpened = () => {
  const next = openedRoots();
  // Only when it actually moved. Writing the class again with the same value
  // is still a write, and the canvas re-measures on any mutation — so a
  // repaint that changed nothing scheduled the next repaint, once a frame,
  // for as long as the component stayed open.
  if (next.length === openedEls.length && next.every((el, i) => el === openedEls[i])) return;
  for (const el of openedEls) if (!next.includes(el)) el.classList.remove('atomcrafter-opened');
  for (const el of next) el.classList.add('atomcrafter-opened');
  openedEls = next;
};

// The canvas answers two different questions, and only one of them is asked
// by a pointer.
//
//   where the tracked nodes ARE — a box each, for the two or three paths the
//   app is watching. Changes when the page scrolls, when something moves, and
//   when the app watches a different node.
//
//   what the page IS — which nodes put anything on it, and what each one's
//   classes came out as. Those are facts about the whole file: they cost a
//   walk of every marked node, five thousand of them on a page of any size,
//   and they can only change when the DOM does.
//
// Both were sent together, so moving the pointer to a new node re-walked the
// page. On a large one that walk is most of a second, and it is the wait
// before an outline appears.
let rectsQueued = false;
let pageQueued = false;
export const queueRects = (pageToo = false) => {
  forgetThinTargets(); // scrolled, resized or rebuilt — every box moved
  forgetFocus(); // …including the instance being edited
  pageQueued = pageQueued || pageToo;
  if (rectsQueued) return;
  rectsQueued = true;
  requestAnimationFrame(() => {
    rectsQueued = false;
    const page = pageQueued;
    pageQueued = false;
    paintOpened();
    sendRects();
    if (page) {
      sendRendered();
      sendClasses();
    }
  });
};

// Measure on the next frame, and once more a moment later. The second pass is
// for changes whose effect lands after the change itself: a stylesheet swapped
// into <head> by the dev server is applied, then the page relayouts, and a box
// read in between is the box from before. Dragging a padding value writes CSS
// several times a second, so a measurement one beat behind is an outline that
// never catches up.
let settleTimer: ReturnType<typeof setTimeout> | undefined;
export const remeasure = () => {
  if (!pageAlive()) return;
  // Something changed the document — which nodes rendered, and what their
  // classes resolved to, are both back in question.
  queueRects(true);
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    if (!pageAlive()) return;
    queueRects(true);
  }, 120);
};

// Answers the page-wide questions, but only when the QUESTION changed.
// Tracking a different node does not change which nodes rendered — and the
// app tracks a new node on every hover, so answering that on every track
// walked the whole page each time the pointer moved.
//
// The scope and the focused instance do change it: both decide which nodes
// are asked about at all.
export const answerPageWide = (question: string) => {
  if (question === lastQuestion) return;
  lastQuestion = question;
  lastRenderedKey = '';
  lastClassKey = '';
  // The walk may already have published states for a previous question, or for
  // no question at all (a frame that measured itself before it was asked).
  // Same lists must still be sent: the app may have ignored that earlier one.
  lastStatesKey = '';
  sendRendered();
  sendClasses();
};
