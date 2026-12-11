# test/workspace/

Tests for workspace panel views and for overlay updates that must not repaint the compositor. The store lives in [electron-renderer/client/workspace](../../electron-renderer/client/workspace). The overlays live in [electron-renderer/app](../../electron-renderer/app). This folder does not cover dev server, CMS, or dock actions. Those sit in [test/shell](../shell).

## What these tests lock

- `panel-store.test.ts` checks `toggleView` on `useWorkspaceStore`. The test sets both views to null first. A new view replaces null or the previous view. Toggling the open view clears it. Manager and inspector do not change each other. The stored panel has no `available` field.
- `compositor-hitch.test.tsx` mounts a stand-in that subscribes to compositor selectors, plus `Toast` and `StaleClassesGuard`. A toast, a class report, and a structure hover id do not re-render that stand-in. The file also reads `App.tsx` and expects it not to subscribe to `toast`, `classesTick`, or `hoverNodeId`.

## How it relates to neighbors

`App` is the compositor the hitch test is protecting. Broader store actions, including the dev log and the code dock flags, are locked in [test/shell/useWorkspaceStore.test.ts](../shell/useWorkspaceStore.test.ts).
