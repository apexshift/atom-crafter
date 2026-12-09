# engine/css/

Reads custom properties out of CSS text. It does not write CSS. A rule that contains no custom property is omitted, even when that rule has comments.

## Files

- `readDeclarations.ts` parses with postcss and returns a `RuleModel` for each rule that contains at least one `--` declaration. Comments in that rule are kept. Other declarations are dropped. `valueStart` and `valueEnd` are offsets into the original text. `leadingWs` returns the leading whitespace of a string.

## How it relates to neighbors

[../../electron-main/style/cssVars.ts](../../electron-main/style/cssVars.ts) imports `readDeclarations` and `leadingWs`. That file writes the stylesheet.
