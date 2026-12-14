# Class attribute

This directory reads and writes class names in source text.

- `classNames.ts` reads the static class names on a node, from `class` or the quoted entries of `class:list`.
- `classAttr.ts` writes one class onto a node's `class` or `class:list` prop and reports whether the name is already there.
- `classSource.ts` reads quoted strings, template literals, and balanced braces, and collects the class names that markup and scripts write. `electron-main/project/markupClasses.ts` walks the project and calls `collectMarkupClasses`.
- `classUses.ts` renames one class in a file's text. It rewrites static `class` and `className` values and `<style>` selectors, and lists what it cannot rewrite: a string in a script, and a class built by an expression or `class:list`. A rename reads the result for its preview and writes the new text.

A file here does not import `electron-renderer/`, `electron-main/`, `react`, `react-dom`, or a `node:` module.

`engine/page/pageModel.ts` calls `classAttr.ts` when a class is added. The inspector reads `namesIn`. `describeNode` and `sharedClass` in `engine/page/pageModelQueries.ts` call `classNames.ts` to name a node.
