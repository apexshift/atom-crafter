// consumer: style-panel internal — provided by StyleCard, consumed by all section components
import { createContext, useContext } from 'react'
import type { ResolvedProp, SourceKey } from './lib/resolved'
import type { BreakpointId } from './lib/types'
import type { StyleDoc } from './lib/embed-sources'

// The UI-local ephemeral state EmbedEditor manages. Provided by StyleCard so
// descendant sections can read these values directly instead of receiving them
// as drilled props. Ephemeral: does not survive across mounts, not readable
// outside the style panel. Distinct from useStyleStore, which owns host data
// written from outside.
export type StylePanelContextValue = {
  read: (prop: string) => ResolvedProp | undefined
  busy: boolean
  setProp: (prop: string | string[], value: string, important: boolean) => void
  clearProp: (prop: string | string[]) => void
  /** Mixed set + clear in one save (e.g. physical ↔ logical spacing migrate). */
  patchProps: (
    sets: ReadonlyArray<{ prop: string; value: string; important: boolean }>,
    clear?: readonly string[],
  ) => void
  liveSetProp: (
    prop: string | string[],
    value: string | null,
    important: boolean,
    clear?: readonly string[],
  ) => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
  activeSelector: string
  sourceSel: string | null
  editingBreakpoint: BreakpointId
  effectiveSource: SourceKey
  embedList: StyleDoc[]
}

export const StylePanelContext = createContext<StylePanelContextValue | null>(null)

export function useStylePanelContext(): StylePanelContextValue {
  const ctx = useContext(StylePanelContext)
  if (!ctx) throw new Error('useStylePanelContext must be used inside StylePanelContext.Provider')
  return ctx
}
