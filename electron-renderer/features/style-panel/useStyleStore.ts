// consumer: style-panel Zustand store — the one home of style-panel host state.
// Holds all state the host (App/StylePanel) pushes into the style panel, plus
// the fields the panel writes back (differingBreakpoints / differingProperties).
//
// Panel code reads it through the host reader (styleStoreReader.ts); lib code
// takes that reader as an argument.

import { create } from 'zustand'
import type { HostNode, SpacingHover, UndoCommand } from './lib/host'
import type { AcceptsClass, ElementSheetCommit } from '../../../engine/page/elementClasses.ts'
import type { ActiveBreakpoint } from '../../app/styleCanvasHost.ts'
import { DEFAULT_BREAKPOINTS, baseBreakpoint, type Breakpoint } from '../../../shared/breakpoints.ts'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type StyleFile = { rel: string; name: string; path: string; size: number }

/** Data the host writes into the style panel (host-data layer). */
export type HostData = {
  projectPath: string | null
  /** The page (or open component) being edited. */
  nodes: HostNode[]
  selectedId: string | null
  selectedIds: readonly string[]
  /** The canvas's active breakpoint: a project breakpoint id, or a
   *  canvas-only breakpoint view-mode (see canvas/activeBreakpoint.ts). */
  activeBreakpoint: ActiveBreakpoint
  /** Project breakpoint list (#210) — single host bind for panel/model math.
   *  Pure helpers take defs derived from this; there is no module-global list. */
  breakpoints: Breakpoint[]
  /** Stylesheets in the project, from style:listFiles. */
  files: StyleFile[]
  /** Component files holding a `<style is:global>` block, from
   *  style:listAstroStyles. Their rules reach the whole page, so they belong to
   *  the cascade even when the selection came from another file. */
  astroFiles: StyleFile[]
  /** Absolute path of the file being edited — its own <style> blocks come from
   *  the model, so it must not also be read off disk. */
  openFilePath: string | null
  /** Bumped by the app whenever undo or redo runs so the panel doesn't keep
   *  showing stale cached rules after a history traversal. */
  historyTick: number
  /** Classes the selected element actually carries on the page, reported by the
   *  preview — the only way to know what `class:list={[…]}` resolved to. Empty
   *  when nothing is selected or the node isn't rendered. */
  renderedClasses: string[]
  /** Every class name used anywhere in the project, for the selector input's
   *  suggestions. Includes names that appear only in a stylesheet. */
  projectClasses: string[]
  /** Class names found in markup and scripts under src/ and public/. The
   *  selector field offers these with a subsequence match, ahead of projectClasses. */
  markupClasses: string[]
  /** Project breakpoint ids whose resolved values for the selected element
   *  differ from the active breakpoint — drives the magenta overlay on the
   *  canvas breakpoint buttons. Written by EmbedEditor; read by PreviewPane. */
  differingBreakpoints: string[]
  /** CSS properties whose displayed value differs at another authored
   *  breakpoint — drives magenta dots on Styles Panel property labels (#801). */
  differingProperties: string[]
  acceptsClass: AcceptsClass
}

/** Host functions stored beside data; a new identity is not a data change. */
export type HostCallbacks = {
  /** Writes a <style> node's text into the open file's model. Returns false
   *  when that node isn't in the file currently open — the panel then keeps the
   *  edit and flushes it on exit. `immediate` commits rather than coalescing. */
  writeStyleNode: ((nodeId: string, css: string, immediate?: boolean) => boolean | void) | null
  /** Select a node in the app (used when navigating from a provenance chip). */
  selectNode: ((nodeId: string) => void) | null
  /** Put a class on the selected element. */
  addClass: ((className: string) => void) | null
  renameClass: ((from: string, to: string) => Promise<boolean>) | null
  /** What the spacing box is pointing at, for the canvas overlay. Null when the
   *  pointer leaves the spacing control. */
  onSpacingHover: ((hover: SpacingHover | null) => void) | null
  /** A node's path in the rendered page (`0.1.2`), for DOM queries. */
  pathOf: ((nodeId: string) => string | null) | null
  /** Record an already-applied change on the app's undo stack. */
  recordUndo: ((cmd: UndoCommand) => void) | null
  commitElementSheet: ((commit: ElementSheetCommit) => void) | null
  notify: ((message: string) => void) | null
  openComponent: ((componentName: string, nodeId: string) => void) | null
}

export const NO_COMPONENT_ACCEPTS_CLASS: AcceptsClass = () => false

const NULL_HOST_CALLBACKS: HostCallbacks = {
  writeStyleNode: null,
  selectNode: null,
  addClass: null,
  renameClass: null,
  onSpacingHover: null,
  pathOf: null,
  recordUndo: null,
  commitElementSheet: null,
  notify: null,
  openComponent: null,
}

export const HOST_CALLBACK_KEYS = [
  'writeStyleNode',
  'selectNode',
  'addClass',
  'renameClass',
  'onSpacingHover',
  'pathOf',
  'recordUndo',
  'commitElementSheet',
  'notify',
  'openComponent',
] as const satisfies readonly (keyof HostCallbacks)[]
// Fails to compile if HostCallbacks gains a key this list doesn't name.
const allCallbackKeysListed: Exclude<keyof HostCallbacks, (typeof HOST_CALLBACK_KEYS)[number]> extends never
  ? true
  : never = true
void allCallbackKeysListed

/** Generic so `target[key] = value` type-checks for a union of keys. */
function assignCallback<K extends keyof HostCallbacks>(target: HostCallbacks, key: K, value: HostCallbacks[K]): void {
  target[key] = value
}

export type StyleStoreState = HostData & HostCallbacks & {
  /**
   * Merge a partial update into the store. Only notifies subscribers when at
   * least one field reference actually changes — preserves the no-op coalescing
   * the store has always had so StylePanel can call this every render cheaply.
   */
  setHostData: (patch: Partial<HostData>) => void
  /**
   * Store host callbacks without treating a new function identity as data.
   * Does not notify Zustand subscribers. `null` clears a callback.
   */
  setHostCallbacks: (patch: Partial<HostCallbacks>) => void
  /** Written by EmbedEditor; read by PreviewPane for the canvas overlay. */
  setDifferingBreakpoints: (ids: string[]) => void
  /** Written by EmbedEditor; read by property-row labels for magenta dots. */
  setDifferingProperties: (props: string[]) => void
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useStyleStore = create<StyleStoreState>((set, get) => ({
  projectPath: null,
  nodes: [],
  selectedId: null,
  selectedIds: [],
  activeBreakpoint: baseBreakpoint(DEFAULT_BREAKPOINTS).id,
  breakpoints: DEFAULT_BREAKPOINTS,
  files: [],
  astroFiles: [],
  openFilePath: null,
  historyTick: 0,
  renderedClasses: [],
  projectClasses: [],
  markupClasses: [],
  differingBreakpoints: [],
  differingProperties: [],
  acceptsClass: NO_COMPONENT_ACCEPTS_CLASS,
  ...NULL_HOST_CALLBACKS,

  setHostData: (patch) =>
    set((prev) => {
      const changed = Object.keys(patch).some((k) => Reflect.get(prev, k) !== Reflect.get(patch, k))
      return changed ? { ...prev, ...patch } : prev
    }),

  setHostCallbacks: (patch) => {
    const state = get()
    for (const key of HOST_CALLBACK_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) continue
      const next = patch[key]
      if (next === undefined) continue
      if (state[key] !== next) {
        // Mutate in place: returning a new snapshot from set() would notify
        // as if host data changed (host-reader subscribers / magenta-dot readers).
        assignCallback(state, key, next)
      }
    }
  },

  setDifferingBreakpoints: (ids) =>
    set((prev) => {
      const prevSet = new Set(prev.differingBreakpoints)
      if (ids.length === prevSet.size && ids.every((id) => prevSet.has(id))) return prev
      return { ...prev, differingBreakpoints: ids }
    }),

  setDifferingProperties: (props) =>
    set((prev) => {
      const prevSet = new Set(prev.differingProperties)
      if (props.length === prevSet.size && props.every((name) => prevSet.has(name))) return prev
      return { ...prev, differingProperties: props }
    }),
}))
