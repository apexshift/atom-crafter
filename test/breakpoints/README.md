# test/breakpoints/

These tests lock breakpoint list edits in `electron-renderer/features/style-panel/breakpoints/breakpointEditing.ts` and the media rewrite in `electron-renderer/features/style-panel/breakpoints/runBreakpointAction.ts`. They also lock the undo row `useCanvasStore.updateBreakpoints` pushes, and the preview chrome class names. This folder does not decide which breakpoint the canvas is viewing. That rule is `electron-renderer/app/canvas/activeBreakpoint.ts`, covered from `test/canvas/`.

## What these tests lock

- `breakpoint-editing.test.ts` locks id minting, add, update, reorder, set base, delete, and pause. A label of Canvas or Custom is not a view mode. Delete refuses the base breakpoint and the last remaining breakpoint. Pause refuses the base. `describeBreakpointChange` names an add, delete, rename, pause, resume, new base, and width change for the undo row.
- `run-breakpoint-action.test.ts` locks `runDeleteBreakpoint`, `runSetBase`, and `runMediaAffectingUpdate`. One undo restores every file a delete touched. A width change or a reorder that changes min-width rewrites model `@media` and keeps the values. If listing model files fails, or a CSS write fails, the new breakpoints are not persisted and prior CSS is restored.
- `update-breakpoints-undo.test.ts` locks `useCanvasStore.updateBreakpoints`. A change pushes an `UndoCommand`. Undo restores the previous list and redo applies the next one. Calls inside one burst share a `coalesceKey` and keep the name taken from the original label. No command is pushed when store deps are not wired.
- `preview-pane-breakpoint-chrome.test.ts` locks the class hooks on `electron-renderer/app/canvas/PreviewPane.tsx` and `electron-renderer/app/canvas/PreviewPane.css`. `electron-renderer` has no leftover `device-*` chrome hooks. The pane uses `breakpoint-*` hooks instead.

## How it relates to neighbors

`runBreakpointAction` writes through `electron-renderer/platform/styleRepo.ts` and reads breakpoint defs from `electron-renderer/features/style-panel/lib/native-styles.ts`. The canvas store in `electron-renderer/client/canvas/useCanvasStore.ts` is what records the undo command. `test/style-panel/` locks how the panel writes a value at the breakpoint those actions leave behind.
