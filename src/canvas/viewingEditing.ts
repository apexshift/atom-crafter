// consumer: PreviewPane Viewing · Editing chrome (#796) — when the canvas
// highlight width and the breakpoint style edits write to diverge (All /
// custom view-modes, or drag/squeeze so the highlighted band ≠ the editing
// breakpoint).

import {
  isAllView,
  isCustomView,
  isViewMode,
  type ActiveBreakpoint,
  type ProjectBreakpointId,
} from './activeBreakpoint.ts';

export type ViewingEditingChrome = {
  text: string
  kind: 'view-mode' | 'divergence'
}

/**
 * Label for the canvas strip when viewing and editing disagree.
 * Returns null when the highlighted band is the editing breakpoint (no chrome).
 */
export function viewingEditingChrome(input: {
  active: ActiveBreakpoint
  /** Sliding highlight target — All, or the width-matched project breakpoint. */
  highlighted: ActiveBreakpoint
  editingId: ProjectBreakpointId
  labelFor: (id: string) => string
}): ViewingEditingChrome | null {
  const editingLabel = input.labelFor(input.editingId)

  if (isAllView(input.active)) {
    return { text: `Viewing All · Editing ${editingLabel}`, kind: 'view-mode' }
  }
  if (isCustomView(input.active)) {
    const viewingLabel = isViewMode(input.highlighted)
      ? 'custom width'
      : input.labelFor(String(input.highlighted))
    return { text: `Viewing ${viewingLabel} · Editing ${editingLabel}`, kind: 'view-mode' }
  }

  // Project breakpoint is active — chrome only when the highlight band drifted
  // (window squeeze / pane narrower than the pinned width).
  if (input.highlighted === input.editingId) return null
  if (isViewMode(input.highlighted)) {
    const viewingLabel = isAllView(input.highlighted) ? 'All' : 'custom width'
    return { text: `Viewing ${viewingLabel} · Editing ${editingLabel}`, kind: 'divergence' }
  }
  return {
    text: `Viewing ${input.labelFor(String(input.highlighted))} · Editing ${editingLabel}`,
    kind: 'divergence',
  }
}

/** Canvas tooltip when a project breakpoint is paused (#796). */
export function pausedBreakpointTooltip(label: string): string {
  return `${label} (paused — saved styles are not applied until you unpause in Manage breakpoints)`
}

/** Style panel banner while the editing breakpoint is paused (#796). */
export function pausedEditingBanner(label: string): string {
  return `${label} is paused — edits are saved but not applied until you unpause it in Manage breakpoints.`
}
