# framework

This directory owns the hooks that wrap `useEffect`, DOM listeners, and timers. `useEffect` is allowed only in this directory. This directory is not the design-system panel.

A file here must not import `electron-renderer/features` or `electron-renderer/app`.

## Hooks

Pick the hook named for what the effect does.

- `useSubscription(subscribe, deps)` subscribes to an IPC event, a store, or a log stream. `subscribe` returns the unsubscribe function.
- `useDomListener(target, type, listener, options)` adds a DOM listener and removes it on unmount. `target` is a getter. Changing the listener does not add it again.
- `useCanvasMessage(handler)` receives `MessageEvent`s from the canvas.
- `useObserver(kind, target, callback, options)` runs a `resize`, `mutation`, or `intersection` observer on the element `target` returns. It disconnects on unmount and when `options.deps` changes. The observer options are read when it starts, so put a changing option in `deps`. It does nothing when the target is null or the observer class is missing.
- `useDelay(callback, ms, deps)` calls `callback` once after `ms`. It cancels on unmount and starts over when `ms` or `deps` changes.
- `useLoad(load, deps)` returns a `LoadState<T>`: `loading`, `ready` with `value`, or `error` with `error`. When `deps` changes it returns `loading` in the same render, aborts the old load's signal, and drops the old result.
- `useExternalSync(push, deps)` pushes React state into something React does not own, such as the preview iframe, Monaco, xterm, or a store's `wire`. `push` may return a cleanup. If the target is inside React, compute the value during render instead.
- `useBeforePaint(measure, deps)` measures and places popups, menus, and tooltips before the browser paints. It is the only `useLayoutEffect` in the renderer.
- `useFocusOnMount(ref, options)` focuses the element once on mount. With `select`, it also selects the text of an input or textarea.

A new callback never restarts a hook. Only `deps` and the values named above do.
