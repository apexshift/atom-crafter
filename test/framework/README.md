# test/framework/

Tests for the renderer schedule and the effect hooks. Both live in [electron-renderer/framework](../../electron-renderer/framework). These tests do not cover timers in `electron-main/`.

## What these tests lock

- `schedule.test.ts` checks `delay`, `debounce`, `nextFrame`, and `idle`. `delay` waits out its time. `debounce` fires once with the latest arguments after the quiet period. `nextFrame` delivers the host timestamp. `idle` delivers the callback. When `requestIdleCallback` is missing, `idle` uses a 1ms delay. Cancel stays quiet even if the host still fires the id.
- `effects.test.tsx` checks `useSubscription`, `useDomListener`, `useCanvasMessage`, `useExternalSync`, `useBeforePaint`, `useDelay`, and `useFocusOnMount`. A subscription starts on mount and ends on unmount, and it resubscribes when a dependency changes. A DOM listener uses the same function and capture flag for add and remove, skips a null target, and keeps one listener while the handler changes. `useCanvasMessage` delivers a `MessageEvent` and ignores a plain event of the same name. An external sync cleans up before the next push and on unmount. `useBeforePaint` runs before external syncs in the same component and in a child, and its cleanup runs first. `useDelay` fires once after its time with the latest callback, never after unmount, and starts over when a dependency changes. `useFocusOnMount` focuses once, and selects the text of an input.
- `load.test.tsx` checks `useLoad`. It reports `loading`, then `ready` or `error`. The first render after a dependency changes is `loading`. A slow first result that lands after a faster second one is dropped, and the first load is aborted. A result that lands after unmount renders nothing.
- `observer.test.tsx` checks `useObserver` for `resize`, `mutation`, and `intersection` with a fake observer class. It observes the target, disconnects and observes the new target when a dependency changes, and disconnects on unmount. It delivers entries to the latest callback. It does nothing for a null target or a missing observer class. A real jsdom `MutationObserver` delivers records.
- `mount.ts` renders a probe component into a fresh root inside `act`.

## How it relates to neighbors

[electron-renderer/framework/index.ts](../../electron-renderer/framework/index.ts) exports the four schedule functions and implements the hooks with `useEffect` and, for `useBeforePaint` only, `useLayoutEffect`. Call sites outside that file are not what these tests mount.
