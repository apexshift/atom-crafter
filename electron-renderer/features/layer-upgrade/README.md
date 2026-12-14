# Layer upgrade

This directory owns the upgrade of an existing project's styles to cascade layers. `LayerUpgradeHost.tsx` shows a banner when a project with no `cssLayers` marker opens and has styles to upgrade. Not now hides the banner until the app quits. Don't upgrade writes `cssLayers: "declined"`, so the banner stops asking. `openLayerUpgrade` opens the dialog from anywhere. `LayerUpgradeDialog.tsx` lists every file the upgrade would change, each with a checkbox, all ticked, and plans again when a box changes. Never ask declines. `layerUpgradeSteps.ts` calls the `layer-upgrade:*` channels. Apply writes every planned file and records one undo row, `Upgrade styles to cascade layers`. Its undo restores every file and project meta, and its redo applies the same writes again. After each of these, the app reloads the open page and the Style panel.

The planner is `engine/css/layerUpgrade.ts`. The writer is `electron-main/project/layerUpgrade.ts`.

A file here does not import another feature, `electron`, or `electron-main`.

`electron-renderer/app/EditorLayout.tsx` mounts the host. `electron-renderer/app/useEditorSession.ts` puts `openLayerUpgrade` on the panel context, and the Data Sources panel shows the same button as the banner.
