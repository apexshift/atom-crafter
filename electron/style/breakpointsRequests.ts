import { isValidBreakpointList, RESERVED_BREAKPOINT_IDS } from '../../shared/breakpoints.ts';
import type { BreakpointsWriteRequest } from '../../shared/ipcContracts.ts';
import { fields } from '../ipcParse.ts';

export function parseNoPayload(): undefined {
  return undefined;
}

export function parseBreakpointsWrite(raw: unknown): BreakpointsWriteRequest {
  const { breakpoints } = fields(raw);
  if (!isValidBreakpointList(breakpoints)) {
    throw new Error(
      'breakpoints must be a non-empty array with exactly one entry flagged base, ' +
        'unique maxWidth values (including at most one null/fills), ' +
        `and no id spelled ${RESERVED_BREAKPOINT_IDS.map((id) => `"${id}"`).join(' or ')} (reserved for canvas view-modes)`,
    );
  }
  return { breakpoints };
}
