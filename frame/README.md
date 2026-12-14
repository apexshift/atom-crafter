# frame/

Scripts that run in a preview iframe. They read the live DOM and answer the app with `postMessage`. They do not parse project source files and they do not write them. An import in this directory names `shared/` or another file here.

`canvasDomEngine.ts` calls `markFrameMode`, `installDesignInput`, and `listenForApp` while the module is loading. [../electron-main/preload.ts](../electron-main/preload.ts) calls `start` only when that preload is not in the main frame.

`morphClient.ts` fetches the rendered page and patches the live DOM where the previous server HTML and the new server HTML disagree. A class the client added stays. Text the client changed stays when it no longer matches the previous server text.

## Modules

- `canvasDomEngine.ts` is the entry the preload imports. `start` reports the route, watches resize, and starts outlines.
- `pageModel.ts` records which DOM nodes belong to each marker path, and which path the app is addressing. Other files read that map through this module.
- `nodeBoxes.ts` defines `Box`, `Rect`, and `Run`, and unions a node's client rect. An element whose display is `contents` measures its children.
- `nodeMeasures.ts` reads boxes, classes, and elements for a path from `pageModel.ts`.
- `spacing.ts` reads margin, padding, and gap bands from computed style. A gap band is capped at the computed gap, and only flex or grid produces bands.
- `pageReports.ts` posts rects, classes, and spacing for the tracked paths, and answers about the whole page. It measures again while those boxes move with no DOM event.
- `hitTest.ts` names the node and the occurrence under a pointer. A box flatter than 3 pixels is tested with 5 pixels of slack.
- `outlines.ts` collects markers and turns hover, click, and double-click into messages.
- `inlineEdit.ts` holds one text edit and waits for the app to say that node may be edited.
- `pageQuery.ts` answers a style query from the rendered element, including computed values.
- `scrollIntoView.ts` scrolls one occurrence of a path into view, and only when that box is outside a 24 pixel margin.
- `frameHeight.ts` posts the body content height, because the document element's scroll height sticks at the iframe size. `freezeVh` rewrites `vh` units from a pixel height the app sends.
- `frameMode.ts` adds `atomcrafter-designer` or `atomcrafter-preview` from the URL hash. In design mode it blocks navigation and relays keys.
- `inbound.ts` handles a message only when `event.source` is `window.parent`, then dispatches it.
- `stylePreview.ts` sets one inline property with `important` and restores the previous inline value when the preview clears. It does not write a stylesheet.
- `layerPreview.ts` shows the layer upgrade plan on the page without writing a file. It rewrites the text of each matching `style[data-vite-dev-id]` tag, compares the computed style of every element in `body` before and after, and outlines each element whose own styles changed. It posts the changed elements once per plan. A null plan restores every tag the dev server has not rewritten since. A ticked file's inlined local `@import`, other than the design system, is previewed in the importing file's layer.
- `columnGuidesOverlay.ts` paints column guides when the document element has `atomcrafter-designer` and the settings are visible.
- `morphClient.ts` is a separate bundle from the preload. It fetches `location.href` for the server HTML it diffs.

## How it relates to neighbors

[../electron-main/preload.ts](../electron-main/preload.ts) imports `start` from `canvasDomEngine.ts`. [../vite.preload.config.mjs](../vite.preload.config.mjs) bundles that preload. [../vite.morph.config.mjs](../vite.morph.config.mjs) bundles `morphClient.ts` alone, and [../electron-main/preview/dev.ts](../electron-main/preview/dev.ts) serves that bundle to the project dev server. Message names live in [../shared/canvasProtocol.ts](../shared/canvasProtocol.ts).
