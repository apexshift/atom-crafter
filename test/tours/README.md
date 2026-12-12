# test/tours/

Tests for tour step resolution, completion, and the tour store. Commands live in [electron-renderer/features/tours](../../electron-renderer/features/tours). The store lives in [electron-renderer/client/tours](../../electron-renderer/client/tours). Tour definitions live in [shared/tours](../../shared/tours). This folder does not render the coach mark.

## What these tests lock

- `tour-engine.test.ts` checks `resolveStep` and `isFirstLaunch`. A present target anchors. A missing target can anchor on `altTarget` with a hint, or skip. Finishing the last step marks the tour complete. `isFirstLaunch` is true when Getting Started is not complete.
- `tour-completion.test.ts` checks an in-memory stand-in of `TourCompletionStore`. `markComplete` is per id and can run twice. `resetAll` clears every id. The file does not import the storage implementation.
- `useTourStore.test.ts` checks the Zustand store. `startTour` runs a tour and leaves the manager view open. `finishTour` clears the run and reloads completed ids. `dismissTour` clears the run and leaves completed ids. Previous stops at zero. `resetTours` clears completed ids.
- `tour-auto-start.test.ts` checks `useTourSync`. Getting Started stays idle with no page open, starts when a page opens, and does not start again after it is complete.
- `tour-session.test.ts` checks `useTourSession`. Leaving a tour closes the Insert palette and the code dock. A step that teaches the code dock opens it, and moving off that step closes it.

## How it relates to neighbors

`useTourStore` reads completion from [electron-renderer/features/tours/tourCompletion.ts](../../electron-renderer/features/tours/tourCompletion.ts) and does not close the manager view in [electron-renderer/client/workspace](../../electron-renderer/client/workspace). The coach mark that draws a step is tested in [test/shared](../shared).
