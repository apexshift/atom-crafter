// Derive cascade/media defs from the host's project breakpoint list.
// The one place panel hooks convert HostData.breakpoints → BreakpointDef[].

import { DEFAULT_BREAKPOINTS, type Breakpoint } from '../../../shared/breakpoints.ts'
import { breakpointDefsFrom, type BreakpointDef } from './native-styles'
import type { HostSnapshot } from './host-reader'

export function hostBreakpointDefs(state: Pick<HostSnapshot, 'breakpoints'> | { breakpoints?: Breakpoint[] }): readonly BreakpointDef[] {
  const list = state.breakpoints?.length ? state.breakpoints : DEFAULT_BREAKPOINTS
  return breakpointDefsFrom(list)
}
