# test/ui/

Tests for shared controls in [electron-renderer/primitives/ui](../../electron-renderer/primitives/ui). A few files mount a panel or the design preload and check a control that [electron-renderer/primitives/ui](../../electron-renderer/primitives/ui) owns. This folder does not own page-tree mutations or the page store.

## What these tests lock

The suite checks the following behavior:

- `Panel` renders a root, a view, and a rail. The view head follows the open view. An error boundary contains a thrown child. An open popup locks panel scroll. `PopupSurface` keeps the consumer class, style, and ref.
- Select, button, tooltip, folder tree, and file browser cover the merged select widget, button press, tooltip open, leaf collection, and fuzzy file search. `SegmentedControl` covers its base and field variants. A source scan checks that style-panel sections no longer use `SegmentPill`.
- Binding covers values, chips, and the picker. Rich text covers a span wrap and a Shift+Enter break. The dynamic picker lists entries for a dynamic route. Custom value decides when a value no longer fits its field. `StyleEditor` keeps the field in sync with the value.
- Sound stays silent until it is enabled. A sound scope decides which panels play a sound.
- The tours manager opens from the rail, the menu, and the command palette. The framework panel covers its empty state, load and save, and the rail command.
- An iframe click message replays a pointer down and a mouse down on the app document. Other messages do not. Uninstall stops the replay.
- A press on the design canvas selects. It does not scroll.
- `field-focus.test.ts` and `popover-dropdown.test.ts` call `test.skip`. They need a real focus or layout pass, so Vitest does not run them.

## How it relates to neighbors

Panel state is read from [electron-renderer/client/workspace](../../electron-renderer/client/workspace). Tours and the framework screen are implemented in [electron-renderer/features/tours](../../electron-renderer/features/tours) and [electron-renderer/features/design-system](../../electron-renderer/features/design-system). Canvas press behavior comes from the design preload.
