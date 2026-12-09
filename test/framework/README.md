# test/framework/

Tests for the renderer schedule and the three effect hooks. Both live in [electron-renderer/framework](../../electron-renderer/framework). These tests do not cover timers in `electron-main/`.

## What these tests lock

- `schedule.test.ts` checks `delay`, `debounce`, `nextFrame`, and `idle`. `delay` waits out its time. `debounce` fires once with the latest arguments after the quiet period. `nextFrame` delivers the host timestamp. `idle` delivers the callback. When `requestIdleCallback` is missing, `idle` uses a 1ms delay. Cancel stays quiet even if the host still fires the id.
- `effects.test.tsx` checks `useIpcSubscription`, `useDomListener`, and `useCanvasMessage`. A subscription starts on mount and ends on unmount, and it resubscribes when a dependency changes. A DOM listener uses the same function and capture flag for add and remove, skips a null target, and keeps one listener while the handler changes. `useCanvasMessage` delivers a `MessageEvent` and ignores a plain event of the same name.

## How it relates to neighbors

[electron-renderer/framework/index.ts](../../electron-renderer/framework/index.ts) exports the four schedule functions and implements the three hooks with `useEffect`. Call sites outside that file are not what these tests mount.
