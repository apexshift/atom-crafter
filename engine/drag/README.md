# Drag targets

This directory owns the pure insert and selection helpers the page model shares with the structure tree.

`insertTarget.ts` chooses where a new node lands and whether a parent accepts it. `treeSelection.ts` finds the comment above a row and the selection after a delete.

A file here does not import `electron-renderer/`, `electron-main/`, `react`, `react-dom`, or a `node:` module.

Pointer drag state lives in `electron-renderer/client/drag`. Insert ranking lives in `electron-renderer/primitives/insertRank.ts`.
