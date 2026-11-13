// The frame's mode, and what design mode does to input: navigation and
// focus are blocked, keys are relayed out to the app, and the design-mode
// stylesheet marks what can be edited in place.
import { DOM_ID, HASH, MSG } from '../../shared/canvasProtocol.js';
import { INLINE_EDIT_TAGS, INLINE_FORMAT_TAGS } from '../../shared/inlineEditTags.js';
import { blurActiveEdit, inActiveEdit } from './inlineEdit.js';
import { isInteractionOn } from './pageModel.js';

// Which frame the page is in, as a class on <html>, so a project can style
// for the editor: `atomcrafter-designer` in the canvas, `atomcrafter-preview` in the
// interactive preview. Read from the frame's own URL rather than waited for
// over a message — the page paints before the app can say anything, and a
// canvas that started out looking like the preview would flash.
//
// The patcher leaves it alone: it applies the classes the SERVER's two
// renderings disagree about, and neither of them has ever heard of these.
const atomcrafterMode = location.hash.includes(HASH.design)
  ? 'atomcrafter-designer'
  : 'atomcrafter-preview';
const markMode = () => document.documentElement?.classList.add(atomcrafterMode);
export const markFrameMode = () => {
  markMode(); // <html> exists by the time a preload runs, but not always in a
  // frame that is still being created — so try again at the first two moments
  // it certainly does.
  document.addEventListener('readystatechange', markMode);
  window.addEventListener('DOMContentLoaded', markMode);
};

// Design-mode frames (canvas + editor preview) are marked with #atom-design.
// They get an editor cursor (no I-beam over text) and links/forms are
// inert — navigation only happens in the interactive preview mode.
export const installDesignInput = () => {
  if (!location.hash.includes(HASH.design)) return;
  // Block navigation and submits at capture so page handlers never fire.
  window.addEventListener(
    'click',
    (e) => {
      if (isInteractionOn()) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (a) e.preventDefault();
    },
    true,
  );
  window.addEventListener('submit', (e) => {
    if (isInteractionOn()) return;
    e.preventDefault();
  }, true);
  // A press on the canvas is a selection, not an interaction — and left to
  // the browser, a press focuses whatever is under the pointer. Focusing
  // something REVEALS it: the page scrolls to bring it into view, sideways
  // as well as down.
  //
  // A card in a slider is covered by a full-bleed link and half of them sit
  // past the right edge, so selecting one scrolled the canvas across. The
  // page it came from is 3399px wide against a 1280px frame, so there is a
  // long way to travel and nothing on screen to say what happened: the site
  // simply looks as though it has slipped off to the left.
  //
  // The frame still takes focus itself — that is what carries the modifiers
  // above, and what a page's own keyboard handlers listen from. It is the
  // ELEMENT focus, and the scroll that comes with it, that goes.
  //
  // Inline text editing is the exception. A press inside the element being
  // edited is left alone — caret placement and drag-select need it. A press
  // anywhere else ends the edit: swallowing it also stops focus moving, so
  // the browser's blur (the commit path) never comes; blur the element here
  // instead, then the click goes on to select.
  window.addEventListener(
    'mousedown',
    (e) => {
      if (e.button !== 0) return;
      if (inActiveEdit(e) || isInteractionOn()) return;
      blurActiveEdit();
      e.preventDefault();
      window.focus();
    },
    true,
  );
  // Which modifiers are held, forwarded for the same reason as the shortcuts
  // below: clicking an element on the canvas puts keyboard focus in here, so
  // every key after that is delivered to this frame and never reaches the
  // app. The style panel reads Shift and Option to decide how much of the
  // spacing box a hover or a drag applies to — and from the app's side,
  // nobody was pressing anything.
  let held = { shiftKey: false, altKey: false };
  const tellModifiers = (e: { shiftKey: boolean; altKey: boolean }) => {
    const next = { shiftKey: !!e.shiftKey, altKey: !!e.altKey };
    if (next.shiftKey === held.shiftKey && next.altKey === held.altKey) return;
    held = next;
    try {
      window.parent.postMessage({ type: MSG.modifiers, ...held }, '*');
    } catch {
      /* no parent to tell */
    }
  };
  // Any key event, not just the modifiers themselves — see the style panel's
  // hover hook: what matters is the state now, so a keyup missed while this
  // frame was out of focus is corrected by whatever happens next.
  // key-relay: which modifiers are held, carried out of the frame for the app to
  // read — the keyup below is the other half of the same relay. It declares no
  // binding of its own.
  window.addEventListener('keydown', tellModifiers, true);
  window.addEventListener('keyup', tellModifiers, true); // key-relay: as above.
  // Nothing is held once the page stops receiving keys.
  window.addEventListener('blur', () => tellModifiers({ shiftKey: false, altKey: false }));
  // key-relay: every keydown while the canvas holds focus, carried out so the
  // app can replay it through its own listeners. The relay declares no binding.
  window.addEventListener(
    'keydown',
    (e) => {
      // Mirror of isInTextField from src/shortcuts/focus-context.ts — the
      // renderer is sandboxed and its preload cannot require a path outside
      // electron/, so the spelling stays here.
      const t = e.target;
      const typing =
        t instanceof HTMLElement &&
        (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (typing) return;
      // Bare keys scroll the page — suppress that. Modifier combinations do not.
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) e.preventDefault();
      try {
        window.parent.postMessage(
          {
            type: MSG.keydown,
            key: e.key,
            code: e.code,
            metaKey: e.metaKey,
            ctrlKey: e.ctrlKey,
            altKey: e.altKey,
            shiftKey: e.shiftKey,
          },
          '*',
        );
      } catch {
        /* ignore */
      }
    },
    true,
  );
};

/** The design-mode stylesheet's id — pageQuery lifts it to read the page's own cursor. */
export const DESIGN_STYLE_ID = DOM_ID.designStyle;

// Inject the design-mode stylesheet once, on first use.
// A text cursor over elements that look inline-editable: an allowlisted tag
// with nothing but inline formatting inside. A link wrapping a whole card is
// an <a> too, but holds a <div> — no text cursor there. The rest of the page
// is left alone, so nothing reads as unclickable. Pure CSS on purpose: a
// class toggled on hover would mutate the page, and every mutation re-walks
// it (remeasure). Expression content can't be seen from the DOM; double-
// clicking one still explains why it isn't editable.
export const ensureDesignStyle = () => {
  if (document.getElementById(DESIGN_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = DESIGN_STYLE_ID;
  style.textContent = `
    .atomcrafter-designer :is(${[...INLINE_EDIT_TAGS].join(', ')}):not(:has(:not(${INLINE_FORMAT_TAGS.join(', ')}))) {
      cursor: text !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
};
