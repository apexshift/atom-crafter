# Pages

This directory owns the Pages panel and the React hooks that edit the open page.

`PagesPanel.tsx` lists pages. `usePageModel.ts` applies a mutation, records undo, and schedules a save. `usePageFileActions.ts` creates, deletes, moves, and renames pages and folders. `usePageEditActions.ts` edits the tree and converts or unlinks a component. `useUndoStack.ts` is the undo stack. `useUndoShortcuts.ts` binds its keys. `useComponentDrilling.ts` opens a component definition. `designSystemGate.ts` drops the Design System manager view when the open project is not entitled. `pageSave.ts` writes the page through the page repo and settles a write conflict. `use-cases/` holds the functions those hooks call.

A file here does not import another feature, `electron`, or `electron-main`. It reaches another feature through `electron-renderer/app`.

The page tree lives in `engine/page`. `usePageStore` stays in `electron-renderer/client/page`.
