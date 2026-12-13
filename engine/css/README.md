# engine/css/

Reads custom properties out of CSS text, copies a class's rules to a new class name, and renames a class in every selector. A rule that contains no custom property is omitted from the read, even when that rule has comments.

## Files

- `readDeclarations.ts` parses with postcss and returns a `RuleModel` for each rule that contains at least one `--` declaration. Comments in that rule are kept. Other declarations are dropped. `valueStart` and `valueEnd` are offsets into the original text. `leadingWs` returns the leading whitespace of a string.
- `copyClassRules.ts` copies every rule whose selector names an old class, with the new class in its place, directly after the original. The copy stays inside the same `@media` or `@container` block, and nested rules come with it. Duplicate and paste use it for element classes. It exports `classPattern`, the exact-class match both files use.
- `renameClass.ts` renames one class in every selector and in `@scope` roots, inside nested rules and any at-rule. It returns the new text and the lines it changed. A class that only shares a prefix, such as `card-body` for `card`, is left alone.

## How it relates to neighbors

[../../electron-main/style/cssVars.ts](../../electron-main/style/cssVars.ts) imports `readDeclarations` and `leadingWs`. That file writes the stylesheet.
