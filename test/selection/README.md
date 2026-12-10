# test/selection/

These tests lock the selection store in `electron-renderer/client/selection/useSelectionStore.ts`. The store holds the selected ids, the hover id, the classes last received for the anchor, and three focus counters. This folder does not decide which node a canvas click hits.

## What these tests lock

- `selection-store.test.ts` locks `setSelectedId`, `toggleSelectedId`, `receiveClasses`, `setSelectedClasses`, `setHoverNodeId`, `setRevealTick`, `setSelectorFocus`, `setClassFocus`, and `setContentFocus`. The tests read the anchor with `selectAnchorId`. Setting the anchor clears pseudo scope. Toggling inserts a new id before the anchor and keeps pseudo scope. Removing the anchor promotes the new last id and clears pseudo scope. An empty id is ignored and an id is not stored twice. `receiveClasses` stamps the classes on the anchor at the time of the call and bumps `classesTick`. The three focus counters increment independently.

## How it relates to neighbors

Canvas click handling lives in `electron-renderer/app/canvas/` and is covered from `test/canvas/`. This store records the ids and the class list those callers pass in.
