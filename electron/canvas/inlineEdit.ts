import { INLINE_EDIT_TAGS, INLINE_FORMAT_TAGS } from '../../shared/inlineEditTags.js';

// ── Inline text editing ──────────────────────────────────────────────────
// The edit session (one element at a time), the app's answer to "may this
// be edited?", and the styles and tooltip the session paints with.
// Tags whose elements can be double-clicked to enter in-place edit mode.

// State for the active inline edit session.
let pendingEditCheck: { path: string; resolve: (editable: boolean, reason?: string) => void } | null = null;
let activeEditEl: HTMLElement | null = null;
let activeEditPath: string | null = null;
let activeEditOriginal: string | null = null;

/** Wait for the app's avb:check-editable-result for `path`. */
export const awaitEditCheck = (path: string, resolve: (editable: boolean, reason?: string) => void) => {
  pendingEditCheck = { path, resolve };
};

/** The app's answer arrived; settle the check waiting on it, if any. */
export const answerEditCheck = (path: string, editable: boolean, reason: string | undefined) => {
  if (pendingEditCheck?.path !== path) return;
  const settle = pendingEditCheck.resolve;
  pendingEditCheck = null;
  settle(editable, reason);
};

/** A press outside the edit ends it: blur is the commit path. */
export const blurActiveEdit = () => {
  if (activeEditEl instanceof HTMLElement) activeEditEl.blur();
};

// Whether a mouse event belongs to the inline edit in progress, and so must
// be left to the browser: caret placement, drag-select, double-click a word.
// `released` also counts a drag-select let go outside the element — its
// click lands on a common ancestor, but the selection lives in the edit.
export const inActiveEdit = (e: Event, released = false): boolean => {
  if (!activeEditEl) return false;
  if (e.target instanceof Node && activeEditEl.contains(e.target)) return true;
  if (!released) return false;
  const sel = window.getSelection();
  return !!sel && !sel.isCollapsed && !!sel.anchorNode && activeEditEl.contains(sel.anchorNode);
};

// Formatting that can sit inside editable text without making it a layout
// wrapper — mirrors the inline tags the commit path keeps (RichContent).

// Inject the design-mode stylesheet once, on first use.
// A text cursor over elements that look inline-editable: an allowlisted tag
// with nothing but inline formatting inside. A link wrapping a whole card is
// an <a> too, but holds a <div> — no text cursor there. The rest of the page
// is left alone, so nothing reads as unclickable. Pure CSS on purpose: a
// class toggled on hover would mutate the page, and every mutation re-walks
// it (remeasure). Expression content can't be seen from the DOM; double-
// clicking one still explains why it isn't editable.
export const ensureDesignStyle = () => {
  if (document.getElementById('avb-design-style')) return;
  const style = document.createElement('style');
  style.id = 'avb-design-style';
  style.textContent = `
    .atomcrafter-designer :is(${[...INLINE_EDIT_TAGS].join(', ')}):not(:has(:not(${INLINE_FORMAT_TAGS.join(', ')}))) {
      cursor: text !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
};

// Show a transient tooltip near an element for 2.5 seconds.
export const showEditTooltip = (el: Element, message: string) => {
  const existing = document.getElementById('avb-edit-tooltip');
  if (existing) existing.remove();
  const rect = el.getBoundingClientRect();
  const tip = document.createElement('div');
  tip.id = 'avb-edit-tooltip';
  tip.textContent = message;
  tip.setAttribute(
    'style',
    `position:fixed;z-index:2147483647;pointer-events:none;` +
    `background:#1e293b;color:#f8fafc;font:12px/1.4 system-ui,sans-serif;` +
    `padding:4px 8px;border-radius:4px;white-space:nowrap;` +
    `top:${Math.max(0, rect.top - 32)}px;left:${rect.left}px;`,
  );
  (document.body || document.documentElement).appendChild(tip);
  setTimeout(() => tip.remove(), 2500);
};


// Inject the edit-ring stylesheet once, on first use.
const ensureEditStyle = () => {
  if (document.getElementById('avb-edit-style')) return;
  const style = document.createElement('style');
  style.id = 'avb-edit-style';
  // Orange — the complement of the blue selection ring, so edit mode is
  // unambiguous. Mirrors --color-editing-outline (primitive-orange-600); the
  // page can't read the app's tokens, so the value is spelled out here.
  style.textContent = `
    .avb-edit-active {
      outline: 2px solid #df640c !important;
      outline-offset: 1px !important;
      cursor: text !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
};

const exitEditMode = (commit: boolean) => {
  if (!activeEditEl || activeEditPath === null) return;
  const el = activeEditEl;
  const path = activeEditPath;
  const original = activeEditOriginal;
  activeEditEl = null;
  activeEditPath = null;
  activeEditOriginal = null;
  el.removeAttribute('contenteditable');
  el.classList.remove('avb-edit-active');
  if (commit) {
    window.parent.postMessage({ type: 'avb:text-edit-commit', path, innerHTML: el.innerHTML }, '*');
  } else {
    if (original !== null) el.innerHTML = original;
    window.parent.postMessage({ type: 'avb:text-edit-cancel', path }, '*');
  }
};

export const enterEditMode = (el: HTMLElement, path: string) => {
  if (activeEditEl) exitEditMode(true);
  ensureEditStyle();
  activeEditEl = el;
  activeEditPath = path;
  activeEditOriginal = el.innerHTML;
  el.setAttribute('contenteditable', 'true');
  el.classList.add('avb-edit-active');
  el.focus();
  // Place cursor at end of content.
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  window.parent.postMessage({ type: 'avb:text-edit-start', path }, '*');

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      // Enter commits; Shift+Enter inserts <br> natively — let that through.
      e.preventDefault();
      e.stopPropagation();
      cleanup();
      exitEditMode(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
      exitEditMode(false);
    }
  };
  const onBlur = () => {
    cleanup();
    if (activeEditEl === null) return; // already exited via key
    exitEditMode(true);
  };
  const cleanup = () => {
    el.removeEventListener('keydown', onKey, true);
    el.removeEventListener('blur', onBlur);
  };
  el.addEventListener('keydown', onKey, true);
  el.addEventListener('blur', onBlur, { once: true });
};
