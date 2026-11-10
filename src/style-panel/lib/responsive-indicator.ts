// Responsive control indicator (#213) — which canvas breakpoint buttons
// carry the magenta overlay. A button lights up when that breakpoint has
// its OWN authored values that differ from the active canvas breakpoint
// ("differs from here"). Narrower breakpoints that merely inherit via the
// cascade do not get a dot.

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

/** True when this resolved style has at least one value authored at this context. */
export function hasOwnAuthoredValues(style: ResolvedStyle): boolean {
  for (const prop of style.props.values()) {
    if (prop.contributors.some((contributor) => contributor.inherited !== true)) return true
  }
  return false
}

/**
 * Breakpoint ids (other than the viewed one) that both (a) author their own
 * values and (b) would render differently than the viewed breakpoint.
 * Narrower breakpoints that only inherit are excluded. Pass the base id as
 * `viewedId` for the canvas "All" / custom modes.
 * Paused tiers are omitted (#796) — their media never matches, so a magenta
 * “would render differently” cue would lie.
 */
export function differingBreakpointIds(
  viewedId: BreakpointId,
  resolvedByBreakpoint: ReadonlyArray<{ id: BreakpointId; style: ResolvedStyle }>,
  options?: { pausedIds?: ReadonlySet<BreakpointId> | ReadonlyArray<BreakpointId> },
): BreakpointId[] {
  const paused = options?.pausedIds
    ? (options.pausedIds instanceof Set ? options.pausedIds : new Set(options.pausedIds))
    : null
  const viewed = resolvedByBreakpoint.find((entry) => entry.id === viewedId)
  const viewedProps = viewed?.style.props
  const ids: BreakpointId[] = []
  for (const entry of resolvedByBreakpoint) {
    if (entry.id === viewedId) continue
    if (paused?.has(entry.id)) continue
    if (!hasOwnAuthoredValues(entry.style)) continue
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
