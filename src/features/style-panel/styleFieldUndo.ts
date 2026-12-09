// consumer: undo shortcut — a focused Style panel token value field or the
// raw CSS editor uses the app UndoCommand. Other text fields keep their own
// text history.

/** Marks the tokens view, and the big value editor opened from it. */
export const STYLE_TOKEN_VALUE_SELECTOR = '[data-style-token-value]'

/** Marks the raw CSS editor. Typing there is one app UndoCommand, same as a token value. */
export const STYLE_RAW_CSS_SELECTOR = '[data-style-raw-css]'

const APP_UNDO_ROOT = `${STYLE_TOKEN_VALUE_SELECTOR}, ${STYLE_RAW_CSS_SELECTOR}`

export function styleTokenValueMarker(): { 'data-style-token-value': '' } {
  return { 'data-style-token-value': '' }
}

export function styleRawCssMarker(): { 'data-style-raw-css': '' } {
  return { 'data-style-raw-css': '' }
}

const VALUE_FIELD = 'input, textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]'

function elementOf(target: EventTarget | null | undefined): Element | null {
  if (target instanceof Element) return target
  if (target instanceof Node) return target.parentElement
  return null
}

/**
 * Whether `target` is a focused token value field or the raw CSS editor, or
 * a caret inside one. That field owns the app undo stack. A selector field
 * and every other text field do not.
 */
export function styleFieldOwnsAppUndo(target: EventTarget | null | undefined): boolean {
  const el = elementOf(target)
  if (!el) return false
  const marked = el.closest(APP_UNDO_ROOT)
  if (!marked) return false
  const field = el.closest(VALUE_FIELD)
  return field != null && marked.contains(field)
}
