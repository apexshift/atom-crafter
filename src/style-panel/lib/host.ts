// Style-panel host types and utilities.
//
// The live state now lives in useStyleStore (src/style-panel/useStyleStore.ts).
// setHost / getHost / onHostChange are kept as thin wrappers so the many
// callers in lib/ and EmbedEditor.tsx don't need mass-migration in this pass;
// they migrate when StylePanelContext is extracted in #499.

import { useStyleStore } from '../useStyleStore'
import type { HostData } from '../useStyleStore'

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

export type HostState = {
  projectPath: string | null
  /** The page (or open component) being edited. */
  nodes: HostNode[]
  selectedId: string | null
  /** The canvas's active breakpoint: a project breakpoint id, or the
   *  canvas-only view modes "canvas" (All) and "custom" (drag-resize). */
  device: string
  /** Stylesheets in the project, from style:listFiles. */
  files: Array<{ rel: string; name: string; path: string; size: number }>
  /** Component files holding a `<style is:global>` block, from
   *  style:listAstroStyles. Their rules reach the whole page, so they belong to
   *  the cascade even when the selection came from another file. */
  astroFiles: Array<{ rel: string; name: string; path: string; size: number }>
  /** Absolute path of the file being edited — its own <style> blocks come from
   *  the model, so it must not also be read off disk. */
  openFilePath: string | null
  /**
   * Bumped by the app whenever undo or redo runs. The panel reads its rules
   * from files and from the page model, and an undo rewrites both behind its
   * back: without a nudge it kept showing what it had cached until its own
   * background refresh came round (throttled to seconds), so the canvas moved
   * and the panel followed late.
   */
  historyTick: number
  /**
   * Classes the SELECTED element actually carries on the page, reported by the
   * preview. `class:list={[…]}` and `class={expr}` are expressions — the source
   * holds no class text — so this is the only way to know what a given instance
   * resolved to. Empty when nothing is selected or the node isn't rendered.
   */
  renderedClasses: string[]
  /** Every class name used anywhere in the project (the same list the Settings
   *  panel's class field autocompletes from), for the selector input's suggestions. */
  projectClasses: string[]
  /** Write a <style> node's CSS back into the page model. `immediate` saves the page
   *  right away (a committed edit) instead of coalescing like a typing burst. */
  /** Writes a <style> node's text into the open file's model. Returns false when
   *  that node isn't in the file currently open (a page's block while a component
   *  is being edited) — the panel then keeps the edit and flushes it on exit
   *  rather than reporting a save that never happened. */
  writeStyleNode: ((nodeId: string, css: string, immediate?: boolean) => boolean | void) | null
  /** Select a node in the app (used when navigating from a provenance chip). */
  selectNode: ((nodeId: string) => void) | null
  /** Put a class on the selected element. Typing a bare class in the selector
   *  box should land it on the element, the way a class field would — a rule
   *  for a class the element doesn't carry would never apply. */
  addClass: ((className: string) => void) | null
  /** What the spacing box is pointing at, for the canvas to draw over the
   *  selected element: hovering `padding-top` lights the strip of the page that
   *  padding-top holds open. Null when the pointer leaves it. */
  onSpacingHover: ((hover: SpacingHover | null) => void) | null
  /**
   * A node's path in the rendered page (`0.1.2`), which is how the canvas
   * addresses elements. Lets the panel ask the real DOM about the selected
   * element instead of inferring it from the source tree.
   */
  pathOf: ((nodeId: string) => string | null) | null
  /** Record an already-applied change on the app's undo stack. Stylesheet edits
   *  don't go through the page model, so without this ⌘Z would skip straight
   *  past them to the last layout change. */
  recordUndo: ((cmd: UndoCommand) => void) | null
  /** Project breakpoint ids whose resolved values for the selected element
   *  differ from the canvas's active breakpoint — drives the magenta overlay
   *  on the canvas breakpoint buttons (#213). */
  differingBreakpoints: string[]
}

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
  useStyleStore.getState().setHostData(patch)
}

export function getHost(): HostData {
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
