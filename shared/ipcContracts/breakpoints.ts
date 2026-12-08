import type { Breakpoint } from '../breakpoints.ts';

export type { Breakpoint };

export type BreakpointModelFile = {
  rel: string;
  name: string;
  path: string;
  kind: 'css' | 'astro';
};

export type BreakpointsWriteRequest = {
  breakpoints: Breakpoint[];
};

export type BreakpointsReadResult = Breakpoint[] | { error: string };

export type BreakpointsChannels = {
  'breakpoints:read':           { req: undefined;               res: BreakpointsReadResult };
  'breakpoints:write':          { req: BreakpointsWriteRequest; res: { ok: true } };
  'breakpoints:remove':         { req: undefined;               res: { ok: true } };
  'breakpoints:listModelFiles': { req: undefined;               res: { files: BreakpointModelFile[] } };
};
