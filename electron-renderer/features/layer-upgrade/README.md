# Layer upgrade

This directory owns the upgrade of an existing project's styles to cascade layers. `LayerUpgradeHost.tsx` shows a banner when a project with no `cssLayers` marker opens and has styles to upgrade. Not now hides the banner until the app quits. Don't upgrade writes `cssLayers: "declined"`, so the banner stops asking. `openLayerUpgrade` opens the dialog from anywhere. `LayerUpgradeDialog.tsx` lists every file the upgrade would change, each with a checkbox, all ticked, and plans again when a box changes. Never ask declines. `layerUpgradeSteps.ts` calls the `layer-upgrade:*` channels. Apply writes every planned file and records one undo row, `Upgrade styles to cascade layers`. Its undo restores every file and project meta, and its redo applies the same writes again. After each of these, the app reloads the open page and the Style panel.

The dialog docks beside the canvas with no overlay, so the page stays in view. While it is open, the canvas shows the plan without writing a file. `LayerPreviewControls.tsx` holds a Before and After toggle, a Page select, and the Changed elements list. Each row names an element and its changed properties as `prop: before → after`. Opening the dialog starts the preview, and a tick change sends the new plan. Not now, Never ask, Escape, and Apply clear the preview first, so Apply writes with the canvas back to its own styles. `shared/layerPreview.ts` turns the file list into a `LayerPreviewPlan`, rewrites a style text, and diffs computed styles. `electron-renderer/app/canvas/canvasQuery.ts` sends the plan with `tellLayerPreview` and sends it again when a page loads, so a page switch shows the same preview. `frame/layerPreview.ts` swaps the text of the page's compiled `style[data-vite-dev-id]` tags and reports the changed elements.

The preview has a known gap. A ticked file's inlined local `@import`, other than the design system, is previewed in the importing file's layer. The real upgrade keeps that import outside the layer, so its rules stay unlayered.

The planner is `engine/css/layerUpgrade.ts`. The writer is `electron-main/project/layerUpgrade.ts`.

A file here does not import another feature, `electron`, or `electron-main`.

`electron-renderer/app/EditorLayout.tsx` mounts the host. `electron-renderer/app/useEditorSession.ts` puts `openLayerUpgrade` on the panel context, and the Data Sources panel shows the same button as the banner.
