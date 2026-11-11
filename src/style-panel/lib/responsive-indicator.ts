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

/** True when this property has a contributor authored at this context (not inherited). */
export function hasOwnAuthoredProp(style: ResolvedStyle, prop: string): boolean {
  const resolved = style.props.get(prop)
  if (!resolved) return false
  return resolved.contributors.some((contributor) => contributor.inherited !== true)
}

function pausedSet(
  pausedIds?: ReadonlySet<BreakpointId> | ReadonlyArray<BreakpointId>,
): ReadonlySet<BreakpointId> | null {
  if (!pausedIds) return null
  return pausedIds instanceof Set ? pausedIds : new Set(pausedIds)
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
  const paused = pausedSet(options?.pausedIds)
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

/**
 * CSS property names whose displayed value would render differently at another
 * breakpoint that authors its own value for that property (#801). Same “differs
 * from here” meaning as canvas magenta dots; paused tiers are omitted.
 */
export function differingPropertyNames(
  viewedId: BreakpointId,
  resolvedByBreakpoint: ReadonlyArray<{ id: BreakpointId; style: ResolvedStyle }>,
  options?: { pausedIds?: ReadonlySet<BreakpointId> | ReadonlyArray<BreakpointId> },
): string[] {
  const paused = pausedSet(options?.pausedIds)
  const viewed = resolvedByBreakpoint.find((entry) => entry.id === viewedId)
  const viewedProps = viewed?.style.props
  const names = new Set<string>()
  for (const entry of resolvedByBreakpoint) {
    if (entry.id === viewedId) continue
    if (paused?.has(entry.id)) continue
    const props = new Set([...entry.style.props.keys(), ...(viewedProps?.keys() ?? [])])
    for (const prop of props) {
      if (!hasOwnAuthoredProp(entry.style, prop)) continue
      if (!sameDisplayed(displayedOf(entry.style.props.get(prop)), displayedOf(viewedProps?.get(prop)))) {
        names.add(prop)
      }
    }
  }
  return [...names]
}
