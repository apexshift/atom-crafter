# Class labels

This directory owns the class names read from a page node and the labels the structure tree shows.

The files are `classNames.ts` and `liveClasses.ts`. `classNames.ts` reads the static class names and picks a label. `liveClasses.ts` maps the classes the preview reports onto node ids. A `Fragment` or `slot` does not render its own element, so that map skips it.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` passes `elementLabel` and `renderedClassLabel` into the structure panel. `classAttr.ts` stays in `electron-renderer/class` because the page model imports it.
