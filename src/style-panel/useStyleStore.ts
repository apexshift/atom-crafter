// consumer: style-panel Zustand store — replaces the module-level HostState
// singleton in lib/host.ts. Holds all state the host (App/StylePanel) pushes
// into the style panel, plus the one field the panel writes back
// (differingBreakpoints).
//
// Callers that previously used setHost/getHost/onHostChange from lib/host.ts
// continue to work: those functions now delegate to this store.

import { create } from 'zustand'
import type { HostNode, SpacingHover, UndoCommand } from './lib/host'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type StyleFile = { rel: string; name: string; path: string; size: number }

/** All fields the host writes into the style panel (host-data layer). */
export type HostData = {
  projectPath: string | null
  nodes: HostNode[]
  selectedId: string | null
  device: string
  files: StyleFile[]
  astroFiles: StyleFile[]
  openFilePath: string | null
  historyTick: number
  renderedClasses: string[]
  projectClasses: string[]
  differingBreakpoints: string[]
  writeStyleNode: ((nodeId: string, css: string, immediate?: boolean) => boolean | void) | null
  selectNode: ((nodeId: string) => void) | null
  addClass: ((className: string) => void) | null
  onSpacingHover: ((hover: SpacingHover | null) => void) | null
  pathOf: ((nodeId: string) => string | null) | null
  recordUndo: ((cmd: UndoCommand) => void) | null
}

export type StyleStoreState = HostData & {
  /**
   * Merge a partial update into the store. Only notifies subscribers when at
   * least one field reference actually changes — preserves the no-op coalescing
   * the old setHost() had so StylePanel can call this every render cheaply.
   */
  setHostData: (patch: Partial<HostData>) => void
  /** Written by EmbedEditor; read by PreviewPane for the canvas overlay. */
  setDifferingBreakpoints: (ids: string[]) => void
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useStyleStore = create<StyleStoreState>((set) => ({
  projectPath: null,
  nodes: [],
  selectedId: null,
  device: 'desktop',
  files: [],
  astroFiles: [],
  openFilePath: null,
  historyTick: 0,
  renderedClasses: [],
  projectClasses: [],
  differingBreakpoints: [],
  writeStyleNode: null,
  selectNode: null,
  addClass: null,
  onSpacingHover: null,
  pathOf: null,
  recordUndo: null,

  setHostData: (patch) =>
    set((prev) => {
      const update: Partial<HostData> = {}
      let changed = false
      for (const [k, v] of Object.entries(patch) as [keyof HostData, unknown][]) {
        if ((prev as Record<string, unknown>)[k] !== v) {
          ;(update as Record<string, unknown>)[k] = v
          changed = true
        }
      }
      return changed ? { ...prev, ...update } : prev
    }),

  setDifferingBreakpoints: (ids) =>
    set((prev) => {
      if (
        prev.differingBreakpoints.length === ids.length &&
        prev.differingBreakpoints.every((id, i) => id === ids[i])
      ) {
        return prev
      }
      return { ...prev, differingBreakpoints: ids }
    }),
}))
