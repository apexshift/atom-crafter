// Style-panel host types and utilities.
//
// The live state now lives in useStyleStore (src/style-panel/useStyleStore.ts).
// setHost / getHost / onHostChange are kept as thin wrappers so the many
// callers in lib/ and EmbedEditor.tsx don't need mass-migration in this pass;
// they migrate when StylePanelContext is extracted in #499.

import { isHostCallbackKey, useStyleStore } from '../useStyleStore'
import type { HostCallbacks, HostData } from '../useStyleStore'

export type HostNode = {
  id: string
  kind: string
  name?: string
  props?: Record<string, { type: string; value?: string } | null>
  children?: HostNode[] | null
  inner?: string
}

/** Which sides of which box the spacing control is pointing at, and what each
 *  one says — the label is the authored value ("4.8rem"), not the pixels. */
export type SpacingHover = {
  /** 'gap' lights the space BETWEEN children rather than around one element. */
  kind: 'padding' | 'margin' | 'gap'
  /** Edges for padding and margin; axes for gap. */
  sides: Array<'top' | 'right' | 'bottom' | 'left' | 'row' | 'column'>
  labels: Record<string, string>
}

/** @deprecated Use HostData / HostCallbacks from useStyleStore directly. Alias
 *  kept for callers that migrate in #499. */
export type HostState = HostData & HostCallbacks

export type UndoCommand = {
  label?: string
  /** Edits sharing a key inside one burst collapse into a single step. */
  coalesceKey?: string | null
  undo: () => void | Promise<void>
  redo: () => void | Promise<void>
}

// ---------------------------------------------------------------------------
// Modifiers — unchanged; no relation to the host-data store.
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// setHost / getHost / onHostChange — thin wrappers over useStyleStore.
//
// Callers in lib/ and EmbedEditor migrate to the store directly in #499.
// The wrappers preserve the exact same contract callers relied on:
//   - setHost writes synchronously (the store updates atomically)
//   - getHost() returns the current state snapshot
//   - onHostChange fires async (via microtask) so subscribers that call
//     React setState are never invoked while another component is rendering
// ---------------------------------------------------------------------------

let notifying = false
const hostChangeListeners = new Set<() => void>()

// One store subscription drives all onHostChange listeners. Microtask-coalesced
// so a single render that patches many fields wakes all listeners only once.
useStyleStore.subscribe(() => {
  if (notifying) return
  notifying = true
  queueMicrotask(() => {
    notifying = false
    for (const fn of hostChangeListeners) fn()
  })
})

export function setHost(patch: Partial<HostState>): void {
  const data: Partial<HostData> = {}
  const callbacks: Partial<HostCallbacks> = {}
  for (const [k, v] of Object.entries(patch) as [keyof HostState, unknown][]) {
    if (isHostCallbackKey(k)) {
      ;(callbacks as Record<string, unknown>)[k] = v
    } else {
      ;(data as Record<string, unknown>)[k] = v
    }
  }
  if (Object.keys(data).length) useStyleStore.getState().setHostData(data)
  if (Object.keys(callbacks).length) useStyleStore.getState().setHostCallbacks(callbacks)
}

export function getHost(): HostState {
  return useStyleStore.getState()
}

export function onHostChange(fn: () => void): () => void {
  hostChangeListeners.add(fn)
  return () => { hostChangeListeners.delete(fn) }
}

// Depth-first walk of the page model.
export function walkNodes(
  nodes: HostNode[] | null | undefined,
  visit: (node: HostNode, parent: HostNode | null) => void,
  parent: HostNode | null = null,
) {
  for (const n of nodes || []) {
    visit(n, parent)
    if (Array.isArray(n.children)) walkNodes(n.children, visit, n)
  }
}

export function findNode(nodes: HostNode[] | null | undefined, id: string): HostNode | null {
  let found: HostNode | null = null
  walkNodes(nodes, (n) => {
    if (!found && n.id === id) found = n
  })
  return found
}

// A prop's literal string value, or '' for expressions and bare attributes —
// the panel matches selectors against text, and `class={x}` has no text.
export function propText(node: HostNode | null | undefined, name: string): string {
  const p = node?.props?.[name]
  if (!p || p.type !== 'string') return ''
  return String(p.value ?? '')
}
