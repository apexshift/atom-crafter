# test/shared/

Tests that lock shared constants and a few callers spread across renderer, frame, and shortcut modules. There is no single production folder. This directory does not own the page store or the tour runner.

## What these tests lock

The suite checks the following behavior:

- Canvas protocol strings in [shared/canvasProtocol.ts](../../shared/canvasProtocol.ts) use the `atom` prefix for messages, markers, hash, and routes. A comment-region case checks that a click reports the comment above the node, not the node under it.
- The shortcut registry and `validateRegistry` reject colliding chords and check accelerator notation. The command registry registers, invokes, and lists commands. Accelerators in [electron-main/app/menuTemplate.ts](../../electron-main/app/menuTemplate.ts) match the registry, and every send channel except sound resolves to a registry id. Breakpoint buttons are generated from [shared/breakpoints.ts](../../shared/breakpoints.ts).
- The tour registry lists every tour in `BY_ID`. `CoachMark` renders a step from that registry.
- Column guides use [shared/columnGuides.ts](../../shared/columnGuides.ts). One case paints them in [frame/columnGuidesOverlay.ts](../../frame/columnGuidesOverlay.ts). Another drives the canvas overlay.
- Morph cases lift patch helpers from [frame/morphClient.ts](../../frame/morphClient.ts) and patch a live tree that already contains page script markers.
- `useComponentProperties` loads, saves, and renames. An external change and a file switch during save are covered. Native style breakpoints read an explicit list from [shared/breakpoints.ts](../../shared/breakpoints.ts). `generateFrameworkCss` emits CSS for [shared/frameworkSettings.ts](../../shared/frameworkSettings.ts).
- Interaction cases drive the editing canvas through `PreviewPane` and the design preload. Pointer events on the previewed page are delivered. Column guides and shortcuts share that canvas.

## How it relates to neighbors

Tour start and completion are locked in [test/tours](../tours). Panel screens that consume these registries are locked in [test/panels](../panels) and [test/ui](../ui).
