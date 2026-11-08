// consumer: style-panel modifiers — shift/alt as held anywhere in the app, including
// inside the canvas frame (forwarded by PreviewPane). SpacingBox reads them.

// Which modifiers are held, from wherever they were pressed.
//
// Keys reach one window at a time. Clicking an element on the canvas puts
// keyboard focus inside the preview frame, and from then on the app's own key
// listeners hear nothing — so a panel that watches Shift and Option has to be
// told by whoever did hear them. The frame forwards its key events (see the
// preload) and the app writes them here; the panel reads here rather than
// straight off the window, and gets the same answer either way.
type Modifiers = { shiftKey: boolean; altKey: boolean }
let modifiers: Modifiers = { shiftKey: false, altKey: false }
const modifierListeners = new Set<(held: Modifiers) => void>()

export function setModifiers(shiftKey: boolean, altKey: boolean) {
  if (modifiers.shiftKey === shiftKey && modifiers.altKey === altKey) return
  modifiers = { shiftKey, altKey }
  for (const fn of modifierListeners) fn(modifiers)
}

export function getModifiers(): Modifiers {
  return modifiers
}

export function onModifiers(fn: (held: Modifiers) => void) {
  modifierListeners.add(fn)
  return () => { modifierListeners.delete(fn) }
}
