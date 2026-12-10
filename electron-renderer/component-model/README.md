# component-model

This directory owns `slotAttr.ts`. That file decides whether a moved node keeps its `slot` attribute.

`electron-renderer/page/pageModel.ts` imports it. The page model moves in D16, so this file stays at this path. The rest of the prop model lives in `electron-renderer/features/props/component-model`.

A file here does not import another feature, `electron`, or `electron-main`.
