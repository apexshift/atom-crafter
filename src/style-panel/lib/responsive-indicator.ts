// Responsive control indicator (#213) — which canvas breakpoint buttons
// carry the magenta overlay. A button lights up when that breakpoint would
// render the selected element differently than the active canvas breakpoint
// ("differs from here"), not merely because a value exists there.

import type { BreakpointId } from './types'
import type { ResolvedProp, ResolvedStyle } from './resolved'

export type DisplayedValue = { value: string; important: boolean }

export function sameDisplayed(a: DisplayedValue | null, b: DisplayedValue | null): boolean {
  if (a == null && b == null) return true
  if (a == null || b == null) return false
  return a.value === b.value && a.important === b.important
}

/** The value a control is showing — picked selector if it sets this, else the winner. */
export function displayedOf(resolved: ResolvedProp | undefined): DisplayedValue | null {
  if (!resolved) return null
  const source = resolved.source === 'selected' && resolved.selectedValue
    ? resolved.selectedValue
    : resolved.winner
  return { value: source.value, important: source.important }
}

/**
 * Breakpoint ids (other than the viewed one) whose resolved properties would
 * render differently than the viewed breakpoint. The "All" / custom canvas
 * modes are not breakpoints — pass the base id as `viewedId` for those.
 */
export function differingBreakpointIds(
  viewedId: BreakpointId,
  resolvedByBreakpoint: ReadonlyArray<{ id: BreakpointId; style: ResolvedStyle }>,
): BreakpointId[] {
  const viewed = resolvedByBreakpoint.find((entry) => entry.id === viewedId)
  const viewedProps = viewed?.style.props
  const ids: BreakpointId[] = []
  for (const entry of resolvedByBreakpoint) {
    if (entry.id === viewedId) continue
    const props = new Set([...entry.style.props.keys(), ...(viewedProps?.keys() ?? [])])
    let differs = false
    for (const prop of props) {
      if (!sameDisplayed(displayedOf(entry.style.props.get(prop)), displayedOf(viewedProps?.get(prop)))) {
        differs = true
        break
      }
    }
    if (differs) ids.push(entry.id)
  }
  return ids
}
