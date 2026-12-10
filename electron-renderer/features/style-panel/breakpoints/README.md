# Breakpoints

This directory owns edits to the project breakpoint list and the rewrite of compiled style models when the base, the pause flag, or a deletion changes.

The files are `breakpointEditing.ts`, `breakpointActions.ts`, and `runBreakpointAction.ts`. `breakpointEditing.ts` edits the list. `breakpointActions.ts` transforms CSS and Astro style regions. `runBreakpointAction.ts` loads those files and returns the undo command.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` passes the list edits and the engine actions into the canvas store.
