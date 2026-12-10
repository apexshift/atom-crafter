# Class attribute

This directory owns `classAttr.ts`. That file writes one class onto a node's `class` or `class:list` prop and reports whether the name is already there.

A file here does not import `electron-renderer/`, `electron-main/`, `react`, `react-dom`, or a `node:` module.

`engine/page/pageModel.ts` calls it when a class is added. The inspector reads `namesIn`. Class labels live in `electron-renderer/features/style-panel/class`.
