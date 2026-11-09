// consumer: the canvas's active breakpoint — a project breakpoint id or a breakpoint
// view-mode — and the one rule mapping it to the breakpoint editing writes to.
// The only module that knows the view-modes' spellings; everything else goes
// through the constants and helpers here. See CONTEXT.md's **Active breakpoint**.

import type { Breakpoint } from '../../shared/breakpoints.ts';

/** The "All" view: every project breakpoint at once. */
export const ALL_VIEW_MODE = 'canvas' as const;
/** A dragged or typed width that matches no breakpoint button. */
export const CUSTOM_VIEW_MODE = 'custom' as const;

/** A canvas-only view that is never a project breakpoint and never written to disk. */
export type BreakpointViewMode = typeof ALL_VIEW_MODE | typeof CUSTOM_VIEW_MODE;

/** A project breakpoint's id (`Breakpoint.id`). */
export type ProjectBreakpointId = Breakpoint['id'];

/** Which breakpoint the canvas shows: a project breakpoint, or a view-mode.
 *  Project ids are plain strings, so read it through `isViewMode` rather than
 *  comparing against the view-modes' spellings. */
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
