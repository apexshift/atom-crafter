# class

This directory owns `classAttr.ts`. That file writes one class onto a node's `class` or `class:list` prop, and it reports whether the name is already there.

`electron-renderer/page/pageModel.ts` imports it. The page model moves in D16, so this file stays at this path. Class labels live in `electron-renderer/features/style-panel/class`.

A file here does not import another feature, `electron`, or `electron-main`. It imports the `PropValue` type from the page model.
