// Focus context (#148): the one answer to "is the user typing".
//
// The **focus context** axis of the scope vocabulary — `not-in-text-field`,
// `not-in-code-editor`, `not-on-activatable` — is the one axis a command shares
// with widget-local handling, so the answer has to be single. Per ADR-0006 this
// module is a *sibling* of the matcher rather than an export of it: the seam's
// exports are keyed by command id, and widget-local handling is not a command
// and has no id to pass. Widget-local handlers import these directly; the
// matcher becomes one more caller.
//
// Two properties the rest of the shortcut work depends on:
//
// - **Each takes a target, not ambient focus.** That is the question a keypress
//   actually asks, and it is what makes a predicate composable with a handler's
//   own conditions (`isInTextField(t) && !dragTargetRef.current`). Reading
//   `document.activeElement` instead answers a *different* question, and the
//   divergence is a live bug elsewhere in this map.
// - **Each is non-Element-safe by contract.** A key relayed out of the canvas
//   arrives with `document` as its target, and `window` reaches handlers bound
//   to it. Both answer `false` here rather than throwing. Existing code already
//   leans on this, but only by the accident that `document.tagName` is
//   `undefined`; it is a contract now, and tested as one.
//
// Each function canonicalises the one spelling already in the wild, so adopting
// it is a move rather than a rewrite. Adoption is available, not enforced: the
// declaration lint is a census and never reads a handler body (ADR-0005), so a
// hand-rolled spelling is a review matter.

/** Anything a DOM event can name as its target, including the ones that are not elements. */
type Target = EventTarget | null | undefined;

/** The tags that are a text field whatever they contain. `SELECT` included — see below. */
const TEXT_FIELD_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** What `isOnActivatable` means by activatable — the spelling from `App.jsx:1782`. */
const ACTIVATABLE_SELECTOR = 'button, a, [role="button"]';

/** The code editor's container. `.cm-editor` inside it is CodeMirror's own, one level down. */
const CODE_EDITOR_SELECTOR = '.code-editor';

/**
 * The target as an element, or `null` for the targets that are not one —
 * `document`, `window`, a text node, nothing at all. Every predicate starts
 * here, which is where the non-Element contract is kept.
 */
function asElement(target: Target): Element | null {
  return target instanceof Element ? target : null;
}

/**
 * Whether the caret can be placed in `el` — the element itself being editable,
 * or it sitting inside a region that is.
 *
 * `isContentEditable` already answers this in a browser, inheritance and all,
 * but it is a rendering-dependent property that jsdom does not implement, so it
 * cannot be the only answer in a module that has to be testable. The attribute
 * walk behind it is the same rule written out: the *nearest* `contenteditable`
 * ancestor-or-self decides, which is what makes a `contenteditable="false"`
 * island inside a rich-text field come back false.
 */
function inEditableRegion(el: Element): boolean {
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  const host = el.closest('[contenteditable]');
  if (!host) return false;
  const value = (host.getAttribute('contenteditable') ?? '').toLowerCase();
  // The empty attribute is `true`; `plaintext-only` still takes typing.
  return value === '' || value === 'true' || value === 'plaintext-only';
}

/**
 * Whether the target is somewhere the user types — an input, a textarea, a
 * `<select>`, or anywhere inside a `contenteditable` region.
 *
 * `SELECT` is in deliberately. The four widget-local sites carried it and the
 * one global spelling did not; ADR-0006 follows the four, because an open
 * select is spending the arrow keys the same way a text field spends them.
 */
export function isInTextField(target: Target): boolean {
  const el = asElement(target);
  if (!el) return false;
  if (TEXT_FIELD_TAGS.has(el.tagName)) return true;
  return inEditableRegion(el);
}

/**
 * Whether the target is inside the code editor — a surface that wants every
 * bare key for itself, including the ones no text field would claim.
 */
export function isInCodeEditor(target: Target): boolean {
  const el = asElement(target);
  return Boolean(el && el.closest(CODE_EDITOR_SELECTOR));
}

/**
 * Whether the target is a control a key would activate — a button, a link,
 * anything wearing `role="button"`, or a descendant of one.
 *
 * The descendant case is the reason this is `closest` rather than a tag test:
 * Enter pressed on a button's icon means "press this button", so a command
 * scoped `not-on-activatable` must not fire there either.
 */
export function isOnActivatable(target: Target): boolean {
  const el = asElement(target);
  return Boolean(el && el.closest(ACTIVATABLE_SELECTOR));
}

export function isInStructure(target: Target): boolean {
  const el = asElement(target);
  return Boolean(el && el.closest('[role="tree"][aria-label="Page structure"]'));
}
