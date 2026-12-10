# Slot attribute

This directory owns `slotAttr.ts`. That file decides whether a moved node keeps its `slot` attribute.

A file here does not import `electron-renderer/`, `electron-main/`, `react`, `react-dom`, or a `node:` module.

`engine/page/pageModel.ts` calls `keepsSlot` on a move. The prop model lives in `electron-renderer/features/props/component-model`.
