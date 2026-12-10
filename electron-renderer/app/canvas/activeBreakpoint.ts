// consumer: the canvas's active breakpoint — a project breakpoint id or a breakpoint
// view-mode — and the one rule mapping it to the breakpoint editing writes to.
// The view-modes' spellings live beside the breakpoint list in
// shared/breakpoints.ts (they are reserved there, so no project breakpoint id
// can collide); the renderer goes through the constants and helpers here.
// See CONTEXT.md's **Active breakpoint**.

import {
  ALL_VIEW_MODE,
  CUSTOM_VIEW_MODE,
  type ProjectBreakpointId,
} from '../../../shared/breakpoints.ts';

export { ALL_VIEW_MODE, CUSTOM_VIEW_MODE, type ProjectBreakpointId };

/** A canvas-only view that is never a project breakpoint and never written to disk. */
export type BreakpointViewMode = typeof ALL_VIEW_MODE | typeof CUSTOM_VIEW_MODE;

/** Which breakpoint the canvas shows: a project breakpoint, or a view-mode.
 *  Project ids are branded, so an arbitrary string is neither. */
export type ActiveBreakpoint = ProjectBreakpointId | BreakpointViewMode;

export function isViewMode(active: ActiveBreakpoint): active is BreakpointViewMode {
  return active === ALL_VIEW_MODE || active === CUSTOM_VIEW_MODE;
}

export function isAllView(active: ActiveBreakpoint): active is typeof ALL_VIEW_MODE {
  return active === ALL_VIEW_MODE;
}

export function isCustomView(active: ActiveBreakpoint): active is typeof CUSTOM_VIEW_MODE {
  return active === CUSTOM_VIEW_MODE;
}

/** The breakpoint editing writes to while `active` is showing: the breakpoint
 *  itself, or — while a view-mode is showing — the base breakpoint. */
export function editingBreakpointFor(active: ActiveBreakpoint, baseId: ProjectBreakpointId): ProjectBreakpointId {
  return isViewMode(active) ? baseId : active;
}
