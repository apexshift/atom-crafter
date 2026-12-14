# engine/css/

Reads custom properties out of CSS text, copies a class's rules to a new class name, removes a class's rules, renames a class in every selector, and plans the upgrade of a project's styles to cascade layers. A rule that contains no custom property is omitted from the read, even when that rule has comments.

## Files

- `readDeclarations.ts` parses with postcss and returns a `RuleModel` for each rule that contains at least one `--` declaration. Comments in that rule are kept. Other declarations are dropped. `valueStart` and `valueEnd` are offsets into the original text. `leadingWs` returns the leading whitespace of a string.
- `copyClassRules.ts` copies every rule whose selector names an old class, with the new class in its place, directly after the original. The copy stays inside the same `@media` or `@container` block, and nested rules come with it. Duplicate and paste use it for element classes. It exports `classPattern`, the exact-class match both files use.
- `removeClassRules.ts` removes every rule whose selector is only one of the given classes, with states, pseudo-elements, and nested rules. It also removes such a rule inside `@media` or any other at-rule, and an at-rule left empty. A selector list keeps its other selectors. A selector that names the class with something else, such as `.card .ace-k3f9q28b`, stays.
- `layerUpgrade.ts` plans the cascade layer upgrade from the project's `.css` files and `.astro` files. It lists every file it would change, with a tick, and returns the new text of each ticked file. A stylesheet, and each `<style>` block, scoped or global, starts with the order line after any `@charset`. Its leading `@import` statements stay outside, and the rest goes inside `@layer ac.shared { … }`, indented. A block with `is:inline`, or a `lang` other than `css`, is left alone. The design-system stylesheet is not wrapped, and an `@import` of it gains `layer(ac.framework)`. A frontmatter import of a package `.css` file, or a bare or URL `@import`, moves into an app-owned wrapper stylesheet that imports it into `ac.framework`, and the file imports the wrapper instead. Unticking the wrapper leaves those imports as they are. A project whose meta says `cssLayers: 1`, or whose styles already carry the order line, plans nothing. `detectThirdPartyCss` lists the third-party imports.
- `renameClass.ts` renames one class in every selector and in `@scope` roots, inside nested rules and any at-rule. It returns the new text and the lines it changed. A class that only shares a prefix, such as `card-body` for `card`, is left alone.

## How it relates to neighbors

[../../electron-main/style/cssVars.ts](../../electron-main/style/cssVars.ts) imports `readDeclarations` and `leadingWs`. That file writes the stylesheet. [../../electron-main/project/layerUpgrade.ts](../../electron-main/project/layerUpgrade.ts) reads the sources, calls `planLayerUpgrade`, and writes the plan.
