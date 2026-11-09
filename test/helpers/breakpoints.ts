// Test-only constructor for a ProjectBreakpointId — fixtures name ids by
// their literal spelling instead of casting at every call site.
import type { ProjectBreakpointId } from '../../shared/breakpoints'

// eslint-disable-next-line local/no-unvalidated-assertion -- test fixture constructor site
export const bp = (id: string): ProjectBreakpointId => id as ProjectBreakpointId
