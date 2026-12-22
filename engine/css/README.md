# engine/css/

Reads custom properties out of CSS text, copies a class's rules to a new class name, removes a class's rules, renames a class in every selector, and moves a class's rules from the element stylesheet into `ac.shared`. A rule that contains no custom property is omitted from the read, even when that rule has comments.

## Files

- `readDeclarations.ts` parses with postcss and returns a `RuleModel` for each rule that contains at least one `--` declaration. Comments in that rule are kept. Other declarations are dropped. `valueStart` and `valueEnd` are offsets into the original text. `leadingWs` returns the leading whitespace of a string.
- `copyClassRules.ts` copies every rule whose selector names an old class, with the new class in its place, directly after the original. The copy stays inside the same `@media` or `@container` block, and nested rules come with it. Duplicate and paste use it for element classes. It exports `classPattern`, the exact-class match both files use.
- `removeClassRules.ts` removes every rule whose selector is only one of the given classes, with states, pseudo-elements, and nested rules. It also removes such a rule inside `@media` or any other at-rule, and an at-rule left empty. A selector list keeps its other selectors. A selector that names the class with something else, such as `.card .atom-k3f9q2`, stays.
- `renameClass.ts` renames one class in every selector and in `@scope` roots, inside nested rules and any at-rule. It returns the new text and the lines it changed. A class that only shares a prefix, such as `card-body` for `card`, is left alone.
- `moveBrokenElementClass.ts` moves every rule whose selector is one class that fails the element-class check, with its states, pseudo-elements, nested rules, and `@media`, `@supports`, and `@container` ancestors, from the element stylesheet into `@layer ac.shared`. A `@layer` ancestor is dropped. The class name stays. A selector list keeps the selectors that still pass, and an emptied rule is removed along with at-rules left empty. A parse failure, and a second run, leave the text as it is. `moveElementRulesToClass` does the same walk for one element class and rewrites those selectors to a shared class name.

## How it relates to neighbors

[../../electron-main/style/cssVars.ts](../../electron-main/style/cssVars.ts) imports `readDeclarations` and `leadingWs`. That file writes the stylesheet.
