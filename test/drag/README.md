# test/drag/

Tests for where an insert lands and how the insert palette ranks a query. `insertTarget.ts` and `treeSelection.ts` live in [engine/drag](../../engine/drag). `dragState.ts` lives in [electron-renderer/client/drag](../../electron-renderer/client/drag). `insertRank.ts` lives in [electron-renderer/primitives](../../electron-renderer/primitives). This folder does not insert the node into the page model.

## What these tests lock

- `insert-target.test.ts` checks `insertTargetFor`, `acceptsChildren`, `tagOfComponent`, `renderedTagsOf`, and `acceptsPastedNode`. A container takes the insert at the end of its children. A void node or a tag the parent cannot hold places it beside the selection. Nothing selected appends at the root. `renderedTagsOf` walks through a map and a branch. One case reads a Lumos components directory and returns immediately when that path is missing.
- `insert-search.test.ts` checks `rankInsertItems`. A component matches before an element. A trailing space finishes a word. Two words must both match. A camelCase name matches either piece.
- `component-folders.test.ts` writes a temporary tree and checks folder labels in the test itself. Search then calls `rankInsertItems` with a folder path. The file also reads [electron-renderer/features/components/PalettePanel.tsx](../../electron-renderer/features/components/PalettePanel.tsx) and checks that the panel calls `rankInsertItems` and groups by folder.

## How it relates to neighbors

[engine/page/pageModel.ts](../../engine/page/pageModel.ts) imports `acceptsPastedNode`. The palette that shows the ranked list is [electron-renderer/features/components/PalettePanel.tsx](../../electron-renderer/features/components/PalettePanel.tsx).
