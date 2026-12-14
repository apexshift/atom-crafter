# test/style-panel/

These tests lock the style panel in `electron-renderer/features/style-panel/`. The panel reads a host snapshot and writes CSS for the selected node. `useStyleStore` holds that host data. This folder does not hit-test the canvas and does not own the main-process stylesheet channels.

## What these tests lock

- The style model tests lock compile, round trip, claiming, the write path, value safety, and which rules are model-owned. A grouped claim and write is one document change. Create, commit, and live writes are routed by `electron-renderer/features/style-panel/lib/style-write.ts`. A stale write is cancelled on reselect. A base flip recompiles wider tiers to min-width and keeps each value on its breakpoint id. A paused tier is not emitted as an applying media query, and its values still round-trip. Deleting a breakpoint drops every context for that id and leaves the others. `nativeStylingAvailable` stays false, and `useStyleWrites` does not call the retired native write APIs.
- Layout, size, and typography are sections. The section registry and the panel-sections check put every declaration somewhere in the panel. Section dots, the responsive property dot, the view toggle, and the honesty legend are separate cases.
- Spacing locks a side drag, the value that drag seeds, linked sides, and a pick that lands in the field. Box shorthand reads beside longhands and edits one side. Pointing at the gap field lights the gaps. Inset presets pin to a corner, an edge, or the whole box.
- Colour locks a computed colour against the element it applies to, the number beside a swatch while it is dragged, and the first alpha drag on a colour nobody has set. A gradient keeps its colours when the kind changes. Clip-path CSS round-trips, and the pointer tests lock snapping, polygon handles, inset modifiers, and shape resize. Transform locks the unit a move is written in, plus origin, backface, and the two perspectives.
- Variable tests lock which press opens the chooser, where a picked variable is inserted, token chips, the preview of a variable, and the project-scoped variable cache.
- Cascade layer tests lock how `@layer` ranks a winner: unlayered beats every layer, the `ac.*` layers rank in order, and `!important` reverses that. An element-class winner reads Overridden by this element and jumps to the element class in the viewed state. State presets attach to the active chip, the pending element chip included.
- Selector tests lock the opened class and the frame you are in, a typed class selector, live selector snapshots, the spinner while a scan runs, nested selectors, add-class suggestions, and editing a query from the query list.
- Field chrome locks who takes the caret, Enter staying in the field, which press closes a popover, popup ownership, and hiding a layer without deleting it. Undo while typing covers a token value field and the raw CSS view. The CSS code test locks colouring, stepping, and the caret.
- `useStyleStore` locks host data, host callbacks, and differing breakpoints and properties. `styleStoreReader` reads that store. Tool prefs and session storage migrate their stored keys to the atomcrafter names. The dead-CSS ratchet fails if a deleted selector returns to `electron-renderer/app/styles.css`.

## How it relates to neighbors

Canvas breakpoint view modes are `test/canvas/`. The media rewrite that follows a breakpoint delete or a base change is `test/breakpoints/`. Section tests build their context with `test/helpers/stylePanel.ts` and `test/helpers/fakeHostReader.ts`. Main-process CSS channels are `test/electron/`.
