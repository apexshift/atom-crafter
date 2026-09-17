import { createContext, useContext } from 'react'
import type { BreakpointValue, DisplayedValue } from './lib/responsive-indicator'
import type { Contributor } from './lib/resolved'

export type ResponsiveIndicatorApi = {
  valuesFor: (prop: string) => BreakpointValue[]
  displayedFor: (prop: string) => DisplayedValue | null
  contributorsFor: (prop: string) => Contributor[]
  jump: (contextKey: string) => void
  selectSelector: (selectorText: string, prop?: string) => void
}

export const ResponsiveIndicatorContext = createContext<ResponsiveIndicatorApi | null>(null)

export function useResponsiveIndicator(): ResponsiveIndicatorApi | null {
  return useContext(ResponsiveIndicatorContext)
}
