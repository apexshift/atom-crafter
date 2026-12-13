# Page model

This directory owns the in-memory page tree and the pure functions that change it.

`pageModel.ts` returns the next `PageModel` for a mutation. `node.ts` reads a node. `astroMeta.ts` reads a client directive on a node and groups child nodes by the slot prop. `pageModelQueries.ts` walks the tree. `pageModelProduce.ts` runs Mutative. `history.ts` is the undo command. `pageOrder.ts` sorts page names. `dataSuggest.ts`, `frontmatterMove.ts`, and `jsCheck.ts` read frontmatter. `previewEdit.ts` marks a hover preview so it records no undo step. `unlinkComponent.ts` inlines a component instance. `elementClasses.ts` mints a fresh element class for each one on a copied subtree and copies its rules in the page's `<style>` blocks. It also renames a class on every node's static `class` and in the page's `<style>` blocks. `goneElementClasses` lists the element classes a delete takes off the page, and `withoutClassRules` removes their rules from the page's `<style>` blocks. `inlineContent.ts` decides whether a node list is inline text. `insertable.ts` is the component list a page can insert.

A file here does not import `electron-renderer/`, `electron-main/`, `react`, `react-dom`, or a `node:` module. It does not use `await`, `setTimeout`, `requestAnimationFrame`, or `requestIdleCallback`.

The React hooks and the save that writes the file live in `electron-renderer/features/pages`. Parsing and printing live in `engine/astro` and `engine/markdown`.
