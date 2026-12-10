# Astro assets

This directory owns the built-in `Image` and `Picture` components from `astro:assets`. `astroAssets.ts` lists their names, props, and the module specifier.

A file here does not import `electron-renderer/`, `electron-main/`, `react`, `react-dom`, or a `node:` module.

`engine/page/pageModel.ts` inserts these components. The insert search reads the same list.
