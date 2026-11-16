# Style

Style is the inspector for the selected element. After `open` it is already the selected tab, on the left of the canvas. The disposable site imports `src/styles/verify.css`, and that file is the style surface for the selected `html` element.

## Sub-features

- `style-open` shows the Style panel as the default inspector tab after `open`.
- `style-surface` names `src/styles/verify.css` as the place edits go.
- `style-toggle` hides the panel by clicking the selected tab, then shows it again.

## How to get to it (user POV)

- Run `open`. The Show Style Panel tab is already selected. The rail's accessible name is `Inspector`.
- With a project open and focus outside a text field, press `S`. The registry binding is the bare letter `S`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Show Style Panel tab is already selected. Do not click it, and do not press `S`, before the first snapshot. Both hide the panel.
- The page has finished loading. A snapshot that says `Select an element to style it` was taken while the page was still parsing. Snapshot again until the style surface names `src/styles/verify.css`.

- **Open panel.** Look at the inspector that is already open. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/style/open.aria.txt` and `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/style/open.png`. The snapshot contains `tab "Show Style Panel"` with `selected=true`, `heading "Style"`, and the text `src/styles/verify.css`.
- **Hide.** Choose the Show Style Panel tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Show Style Panel"`. Snapshot `artifacts/style/hidden.aria.txt`. `tab "Show Style Panel"` is not selected. The heading `Style` is gone.
- **Show.** Choose the Show Style Panel tab again. Run the same click. Snapshot `artifacts/style/shown.aria.txt`. `tab "Show Style Panel"` has `selected=true`, `heading "Style"` is back, and the text `src/styles/verify.css` is back.

## Gotchas

- The tab's accessible name is `Show Style Panel`. The heading is `Style`. `click` targets `role tab`.
- The inspector is the left column. The manager rail, where Navigator sits, is the right column. The shortcut category is named Right Panel. The window puts this inspector on the left.
- Cmd+E opens the Insert Element palette. That palette includes Style Block, which inserts a `<style>` element. This journey does not open the palette. The disposable site already imports `src/styles/verify.css`.
- The letter `S` does nothing useful while a text field is focused. Do not count that keypress as this feature.
- Do not edit a property in this journey. The proof is that the stylesheet is the selected surface.
