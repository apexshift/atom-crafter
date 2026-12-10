# Assets

This directory owns the assets panel, the pick request, the path math for a picked file, and the command that opens the panel for that request. The files are `AssetsPanel.tsx`, `assets.tsx`, `assetPick.ts`, `assetPath.ts`, and `useAssetPick.ts`.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives and other features do not import this directory. Callers outside `app` and this feature reach it through `electron-renderer/client/workspace/useWorkspaceStore.ts`. `pageModel.ts` imports `electron-renderer/asset/astroAssets.ts`, so that file stays in `electron-renderer/asset`.
