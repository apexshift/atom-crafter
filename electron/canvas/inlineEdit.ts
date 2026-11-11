// ── Inline text editing ──────────────────────────────────────────────────
// The edit session (one element at a time), the app's answer to "may this
// be edited?", and the edit ring and tooltip the session paints with.

// State for the active inline edit session.
import { CSS, DOM_ID, MSG } from '../../shared/canvasProtocol.ts';
let pendingEditCheck: { path: string; resolve: (editable: boolean, reason?: string) => void } | null = null;
let activeEditEl: HTMLElement | null = null;
let activeEditPath: string | null = null;
let activeEditOriginal: string | null = null;

/** Wait for the app's atom:check-editable-result for `path`. */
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

// Show a transient tooltip near an element for 2.5 seconds.
export const showEditTooltip = (el: Element, message: string) => {
  const existing = document.getElementById(DOM_ID.editTooltip);
  if (existing) existing.remove();
  const rect = el.getBoundingClientRect();
  const tip = document.createElement('div');
  tip.id = DOM_ID.editTooltip;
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
  if (document.getElementById(DOM_ID.editStyle)) return;
  const style = document.createElement('style');
  style.id = DOM_ID.editStyle;
  // Orange — the complement of the blue selection ring, so edit mode is
  // unambiguous. Mirrors --color-editing-outline (primitive-orange-600); the
  // page can't read the app's tokens, so the value is spelled out here.
  style.textContent = `
    .${CSS.editActive} {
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
  el.classList.remove(CSS.editActive);
  if (commit) {
    window.parent.postMessage({ type: MSG.textEditCommit, path, innerHTML: el.innerHTML }, '*');
  } else {
    if (original !== null) el.innerHTML = original;
    window.parent.postMessage({ type: MSG.textEditCancel, path }, '*');
  }
};

export const enterEditMode = (el: HTMLElement, path: string) => {
  if (activeEditEl) exitEditMode(true);
  ensureEditStyle();
  activeEditEl = el;
  activeEditPath = path;
  activeEditOriginal = el.innerHTML;
  el.setAttribute('contenteditable', 'true');
  el.classList.add(CSS.editActive);
  el.focus();
  // Place cursor at end of content.
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  window.parent.postMessage({ type: MSG.textEditStart, path }, '*');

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
