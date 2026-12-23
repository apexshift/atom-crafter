// The canvas's listeners: collecting the markers, re-measuring when anything
// moves, and turning hover, click and double-click into node messages.
import { EVENT, MSG } from '../shared/canvasProtocol.js';
import { INLINE_EDIT_TAGS } from '../shared/inlineEditTags.js';
import { nodeAtEvent, targetAt } from './hitTest.js';
import { awaitEditCheck, enterEditMode, inActiveEdit, showEditTooltip } from './inlineEdit.js';
import { elementsForPath } from './nodeMeasures.js';
import { announceMapped, collectRegions, isDesignMode, isInteractionOn, regions } from './pageModel.js';
import { LOOK_EVERY, queueRects, remeasure, watchMotion } from './pageReports.js';

let lastHoverPath: string | null = null;
let lastHoverOcc = 0;
export const startOutlines = () => {
  // A page edit now patches the document instead of reloading it, so the
  // markers this map is built from move without the page ever going away.
  // Registered before the early return: the first collection can come up
  // empty (a page whose markup arrives with the first patch), and this is
  // what gets it a second chance.
  document.addEventListener(EVENT.morphed, () => {
    collectRegions();
    announceMapped();
    queueRects(true);
  });
  collectRegions();
  // Said even when the page has no markers at all: "nothing here" is a real
  // answer, and withholding it would leave every question waiting out its
  // timeout.
  announceMapped();
  if (!regions.size) return;
  // Wrapped, not passed straight in: a listener is handed the Event, and
  // queueRects reads its first argument as "the page may have changed too".
  // An Event is not false, so every scroll asked for the whole-page walk —
  // half a second of it on a page of any size, sixty times a second while
  // the wheel is moving.
  window.addEventListener('scroll', () => queueRects(), true);
  window.addEventListener('resize', remeasure);
  // The whole document, not just the body: styling something writes CSS, and
  // the dev server delivers CSS by swapping a <style> in <head>. Watching the
  // body alone meant the element moved under an outline that had no idea
  // anything had happened — the outline only caught up when something else
  // (a scroll, an edit to the markup) asked for a fresh measurement.
  new MutationObserver(remeasure).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });
  // A layout that changed without changing the DOM at all — a rule edited
  // through the CSSOM, a font finishing loading, a container query flipping.
  // Nothing to observe there but the boxes themselves.
  try {
    const ro = new ResizeObserver(remeasure);
    ro.observe(document.documentElement);
    if (document.body) ro.observe(document.body);
  } catch {
    /* no ResizeObserver: the observers above still cover the common cases */
  }
  // And a page that moves with nothing happening at all — an animation, a
  // transition, anything that only changes where things are. Nothing above
  // fires for that; see followMotion.
  const look: unknown = setInterval(watchMotion, LOOK_EVERY);
  // A repeating timer is the one thing here that would hold a Node process
  // open — the suites run this file in jsdom, and a page's heartbeat is not
  // a reason for `node test/…` never to come back. In the browser the handle
  // is a number and this does nothing.
  if (typeof look === 'object' && look !== null && 'unref' in look && typeof look.unref === 'function') look.unref();
  document.addEventListener('mousemove', (e) => {
    if (isInteractionOn()) return;
    const { path: p, occurrence } = nodeAtEvent(e);
    if (p !== lastHoverPath || occurrence !== lastHoverOcc) {
      lastHoverPath = p;
      lastHoverOcc = occurrence;
      window.parent.postMessage({ type: MSG.hoverNode, path: p, occurrence }, '*');
    }
  });
  document.documentElement.addEventListener('mouseleave', () => {
    if (lastHoverPath !== null) {
      lastHoverPath = null;
      window.parent.postMessage({ type: MSG.hoverNode, path: null }, '*');
    }
  });
  // Double-clicking a component opens it for editing, the way classic panels
  // drills into one.
  document.addEventListener(
    'dblclick',
    (e) => {
      if (!isDesignMode() || isInteractionOn()) return;
      if (inActiveEdit(e)) return; // native word-select inside the edit
      e.preventDefault();
      e.stopPropagation();
      // Report even when nothing in scope matched: markup the layout renders
      // itself (nav, footer — anything outside the page's <slot>) has no
      // in-scope marker, and the app opens the layout for those.
      // With the occurrence: a component inside a loop renders once per
      // item, and opening it means the one under the cursor.
      const { path: p, occurrence } = nodeAtEvent(e);
      const target = targetAt(e);
      const tagName = target instanceof Element ? target.tagName.toLowerCase() : '';
      if (p && INLINE_EDIT_TAGS.has(tagName)) {
        // Ask the app whether this node is editable (allowlist + expression check).
        // The app responds via atom:check-editable-result.
        const targetEl = target instanceof Element ? target : null;
        awaitEditCheck(p, (editable, reason) => {
          if (!editable) {
            if (reason === 'expression') {
              if (targetEl) showEditTooltip(targetEl, 'Contains a dynamic expression — edit in source');
              return;
            }
            // Not editable text — most often a link or heading inside a
            // layout or component, which resolves to that node. Double-
            // click keeps its older meaning there: drill in.
            window.parent.postMessage({ type: MSG.openNode, path: p, occurrence }, '*');
            return;
          }
          const els = elementsForPath(p);
          const first = els[0];
          // Inline editing is for HTML text (INLINE_EDIT_TAGS); an SVG <a>/<text> isn't.
          if (first instanceof HTMLElement) enterEditMode(first, p);
        });
        window.parent.postMessage({ type: MSG.checkEditable, path: p }, '*');
      } else {
        window.parent.postMessage({ type: MSG.openNode, path: p || null, occurrence }, '*');
      }
    },
    true,
  );

  // In the design canvas (any frame the app tracks paths in), clicking
  // selects the node in the app instead of activating links/buttons.
  // Interactive preview frames never receive atom:track, so they keep
  // normal page behavior.
  document.addEventListener(
    'click',
    (e) => {
      if (!isDesignMode() || isInteractionOn()) return;
      if (inActiveEdit(e, true)) return; // caret / selection, not a node pick
      e.preventDefault();
      e.stopPropagation();
      // A click that hits no marked node still reports (path null), with
      // `outside` saying whether it landed on something the open file simply
      // doesn't own — which is what the app backs out of a component on.
      const { path: p, occurrence, outside } = nodeAtEvent(e);
      window.parent.postMessage(
        {
          type: MSG.clickNode,
          path: p || null,
          occurrence,
          outside: !!outside,
          shiftKey: e.shiftKey,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
        },
        '*',
      );
    },
    true,
  );
};
