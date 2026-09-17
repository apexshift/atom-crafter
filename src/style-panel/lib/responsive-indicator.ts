// Responsive control indicator (#213) — the "differs from here" reading of a
// property across the project's breakpoint list. Pure: it compares displayed
// values the same way the panel already does (selected value if the picked
// selector sets it, else the cascade winner), and never writes.

import type { Contributor, ResolvedProp } from './resolved'
import type { BreakpointId } from './types'

export type DisplayedValue = { value: string; important: boolean }

/** One breakpoint's reading of a property, before the viewed-context flag is applied. */
export type BreakpointReading = {
  breakpoint: BreakpointId
  label: string
  /** Panel context key to jump to (`''` for base, `bp:<id>` otherwise). */
  contextKey: string
  displayed: DisplayedValue | null
  /** True when this breakpoint authored its own value, not merely inherited. */
  own: boolean
}

export type BreakpointValue = BreakpointReading & {
  /** True when this reading is the panel's viewed style context. */
  viewed: boolean
}

export function sameDisplayed(a: DisplayedValue | null, b: DisplayedValue | null): boolean {
  if (a == null && b == null) return true
  if (a == null || b == null) return false
  return a.value === b.value && a.important === b.important
}

/** True when some other breakpoint would render differently than `viewedDisplayed`. */
export function differsFromHere(viewedDisplayed: DisplayedValue | null, values: BreakpointValue[]): boolean {
  return values.some((entry) => !entry.viewed && !sameDisplayed(entry.displayed, viewedDisplayed))
}

/** Stamp each reading with whether it is the panel's viewed style context. */
export function breakpointValuesFor(viewedContextKey: string, readings: BreakpointReading[]): BreakpointValue[] {
  return readings.map((reading) => ({
    ...reading,
    viewed: reading.contextKey === viewedContextKey,
  }))
}

/** True when the resolved property has a value authored at this context, not inherited. */
export function hasOwnValue(resolved: ResolvedProp | undefined): boolean {
  return !!resolved?.contributors.some((contributor) => contributor.inherited !== true)
}

/** The value a control is showing — picked selector if it sets this, else the winner. */
export function displayedOf(resolved: ResolvedProp | undefined): DisplayedValue | null {
  if (!resolved) return null
  const source = resolved.source === 'selected' && resolved.selectedValue
    ? resolved.selectedValue
    : resolved.winner
  return { value: source.value, important: source.important }
}

const EMPTY_SPECIFICITY = [0, 0, 0] as const

/** Provenance rows for breakpoints that authored their own value (not inherited). */
export function breakpointContributors(values: BreakpointValue[]): Contributor[] {
  return values
    .filter((entry) => entry.own && entry.displayed)
    .map((entry) => ({
      selectorText: entry.label,
      value: entry.displayed!.value,
      important: entry.displayed!.important,
      specificity: EMPTY_SPECIFICITY,
      order: 0,
      ruleId: `breakpoint:${entry.breakpoint}`,
      origin: 'breakpoint' as const,
      breakpoint: entry.breakpoint,
      breakpointLabel: entry.label,
      breakpointContextKey: entry.contextKey,
      isSelected: false,
      editing: entry.viewed ? true : undefined,
      winning: false,
      complexOnly: false,
    }))
}
