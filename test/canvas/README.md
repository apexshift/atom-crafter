# test/canvas/

These tests lock what the canvas does with a click, a hover, an inline edit, and a breakpoint view. The canvas modules are `electron-renderer/app/canvas/`. The preview engine they drive is `frame/`. This folder does not compile styles and does not parse pages.

## What these tests lock

- A click inside an opened component selects that node. An unmapped click changes nothing. A click outside closes. That decision is `canvasClickAction` in `electron-renderer/app/canvas/canvasClick.ts`. The opened-click case locks a click on the open instance, a click on another copy that leaves the component, and collector tags withdrawn when the region moves.
- Inline edit locks the text cursor, mouse selection inside the edit, and a double-click on text that is not editable, which drills in. Those cases load `electron-main/preload.ts` and `frame/` through `test/loadPreload.ts`.
- Hover locks the boxes `electron-renderer/app/canvas/outlineBoxes.ts` draws, that the lit node contains the pointer, that moving the pointer does not walk the whole page, and that an outline stays put when the page moves. Gap bands are `gapBandsFor`, lifted out of `frame/spacing.ts` and run against element boxes.
- `electron-renderer/app/canvas/activeBreakpoint.ts` treats All and custom width as view modes, and maps a view to the breakpoint a style write uses. `electron-renderer/app/canvas/viewingEditing.ts` names the editing breakpoint in All view and supplies the paused banner and tooltip. `electron-renderer/client/canvas/useCanvasStore.ts` stores the active breakpoint, canvas reports, the refresh key, spacing hover, and the postMessage helpers in `electron-renderer/app/canvas/canvasQuery.ts`.
- An edit the app did not make is applied when `tellCanvas` asks the frame to patch. Hidden and inert nodes go through `electron-renderer/app/canvas/generationReport.ts` and are drawn in `electron-renderer/features/structure/StructurePanel.tsx`.
- The preview toolbar in `electron-renderer/app/canvas/PreviewPane.tsx` locks the width and height fields and the width lock. Minus in the width field clears the typed width and the lock.
- Framework preview injects one style tag from `applyFrameworkPreview` in `frame/morphClient.ts` and updates that tag in place. A preview posted before the frame exists is sent again when the canvas is ready, through `tellFrameworkPreview` in `electron-renderer/app/canvas/canvasQuery.ts`. A keydown that is not in a text field is relayed as `atom:keydown` with the physical key and the four modifier flags.
- A source scan refuses the retired canvas protocol prefix in live code. History under `docs/` is not scanned. The test file is on the allowlist so it can name the old spellings.

## How it relates to neighbors

`electron-renderer/features/style-panel/lib/embed-sources.ts` reads the editing breakpoint from the canvas view. The active-breakpoint test checks that read with `fakeHostReader`. It does not write CSS. Breakpoint list edits and the media rewrite are `test/breakpoints/`. Several hover and edit cases never import `electron-renderer/app/canvas/`. They load the frame through `test/loadPreload.ts`.
