# Style

Style is the inspector for the selected element. After `open` it is already the selected tab, on the left of the canvas. The disposable site imports `src/styles/verify.css`. A lone class typed into the selector field is added to the element, and property edits are written into that stylesheet.

## Sub-features

- `style-open` shows the Style panel as the default inspector tab after `open`.
- `style-surface` names `src/styles/verify.css` as the place edits go.
- `style-toggle` hides the panel by clicking the selected tab, then shows it again.
- `style-class` adds the class `verify` by typing the selector `.verify`.
- `style-spacing` opens Spacing and sets Padding Top to `8px` on `.verify`.
- `style-size` opens Size and sets Width to `120px` on `.verify`.
- `style-background` opens Backgrounds and sets Color to `#ff0` on `.verify`.
- `style-borders` opens Borders and sets Border radius to `8px` on `.verify`.
- `style-effects` opens Effects and sets Opacity to `50%` on `.verify`.
- `style-color` sets the Color field to `#c00` on that class.
- `style-deselect` clicks the active `.verify` chip, then sets Color to `#00c` on that same class.
- `style-custom-property` adds `--verify-ink` with the value `#111` on `.verify`.
- `style-hover` adds the selector `.verify:hover` and sets its Color to `#0a0`.
- `style-before` adds the selector `.verify::before` and sets its `content` to `"*"`.
- `style-after` adds the selector `.verify::after` and sets its `content` to `"+"`.
- `style-breakpoint` sets a base color on `.verify`, then sets a different color while Tablet portrait is selected. The base rules stay, and the new color is inside `@media (max-width: 991px)`.

## How to get to it (user POV)

- Run `open`. The Show Style Panel tab is already selected. The rail's accessible name is `Inspector`.
- With a project open and focus outside a text field, press `S`. The registry binding is the bare letter `S`.
- Press `Cmd+Enter` to open the selector field. The registry name is Focus Selector Field. The binding is `CmdOrCtrl+Enter`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Show Style Panel tab is already selected. Do not click it, and do not press `S`, before the first snapshot. Both hide the panel.
- The page has finished loading. A snapshot that says `Select an element to style it` was taken while the page was still parsing. Snapshot again until the style surface names `src/styles/verify.css`.
- The selector field is closed until `Cmd+Enter`. Do not look for it in the first snapshot.

- **Open panel.** Look at the inspector that is already open. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/style/open.aria.txt` and `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/style/open.png`. The snapshot contains `tab "Show Style Panel"` with `selected=true`, `heading "Style"`, and the text `src/styles/verify.css`.
- **Hide.** Choose the Show Style Panel tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Show Style Panel"`. Snapshot `artifacts/style/hidden.aria.txt`. `tab "Show Style Panel"` is not selected. The heading `Style` is gone.
- **Show.** Choose the Show Style Panel tab again. Run the same click. Snapshot `artifacts/style/shown.aria.txt`. `tab "Show Style Panel"` has `selected=true`, `heading "Style"` is back, and the text `src/styles/verify.css` is back.
- **Add a class.** Press `Cmd+Enter`. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "Meta+Enter"`. The combobox `Add a selector` is present. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role combobox --name "Add a selector" --value ".verify"` and then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. Snapshot `artifacts/style/class.aria.txt` and screenshot `artifacts/style/class.png` until the snapshot contains a button named `.verify`. The identity line stays `html`. The Navigator row for that element is `Expand verify`. The page file `.run/site/src/pages/index.astro` contains `class="verify"`. Do not open Size, Spacing, Backgrounds, Borders, or Effects until that `.verify` chip is present; without it, the next write lands on `html`.
- **Set padding.** With the button `.verify` present, open Spacing with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Expand Spacing"`. Fill the textbox `Padding Top` with `8px` and press Enter. Snapshot `artifacts/style/spacing.aria.txt` and screenshot `artifacts/style/spacing.png`. The `.verify` rule in `verify.css` contains `padding-top: 8px`. Do not click the link or axis buttons; leave every side unlinked.
- **Set width.** Stay on `.verify`. Open Size with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Expand Size"`. Fill the Size panel Width with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Width" --index 2 --value "120px"` and press Enter. Snapshot `artifacts/style/size.aria.txt` and screenshot `artifacts/style/size.png`. The `.verify` rule in `verify.css` contains `width: 120px`. The canvas toolbar also has a textbox named `Width`; `--index 2` is the Size field.
- **Set background.** Stay on `.verify`. Do this before Typography is open. Open Backgrounds with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Expand Backgrounds"`. Fill the textbox `Color` with `#ff0` and press Enter. Snapshot `artifacts/style/background.aria.txt` and screenshot `artifacts/style/background.png`. The `.verify` rule in `verify.css` contains `background-color: #ff0`. Do not add a background layer; the solid Color field under the layer list is enough. The swatch beside that field is named `Background color`.
- **Set border radius.** Stay on `.verify`. Open Borders with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Expand Borders"`. Fill the textbox `Border radius` with `8px` and press Enter. Snapshot `artifacts/style/borders.aria.txt` and screenshot `artifacts/style/borders.png`. The `.verify` rule in `verify.css` contains `border-radius: 8px`. Use the shorthand field `Border radius`, not the corner fields such as `Top left radius`.
- **Set opacity.** Stay on `.verify`. Open Effects with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Expand Effects"`. Fill the textbox `Opacity percent` with `50%` and press Enter. Snapshot `artifacts/style/effects.aria.txt` and screenshot `artifacts/style/effects.png`. The `.verify` rule in `verify.css` contains `opacity: 0.5`. Do not drag the slider named `Opacity`; fill `Opacity percent`. The panel shows percent; the stylesheet stores the 0–1 value.
- **Set a color.** Open Typography. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Expand Typography"`. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Color" --value "#c00"` and then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. Snapshot `artifacts/style/color.aria.txt`. `.run/site/src/styles/verify.css` contains a `.verify` rule with `color: #c00`. `button "Color"` has `hasPopup="menu"`.
- **Deselect the class.** Click the button `.verify`. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name ".verify"`. Snapshot `artifacts/style/deselect.aria.txt` before typing the next color. `button "Color"` does not have `hasPopup="menu"`. Fill the textbox `Color` with `#00c` and press Enter. The `.verify` rule now contains `color: #00c`. The rule `html { color: #111; }` is still in the file.
- **Add a custom property.** Stay on `.verify`. Do not click that chip again. Open Custom properties with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Expand Custom properties"`. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Add property"`. Fill the combobox `New property name` with `--verify-ink` and the textbox `New value` with `#111`, then press Enter. Snapshot `artifacts/style/custom.aria.txt` and screenshot `artifacts/style/custom.png`. The `.verify` rule in `verify.css` contains `--verify-ink: #111` next to `color: #00c`. The section can still say `No custom properties — add one below.` The stylesheet is the proof.
- **Add :hover.** Stay off the pseudo-element selectors. Press `Cmd+Enter`, fill `Add a selector` with `.verify:hover`, and press Enter. Snapshot `artifacts/style/hover-chip.aria.txt`. The snapshot contains a button named `.verify:hover`. Typography may already be open from the color step; only click `Expand Typography` when that button is present. Fill the textbox `Color` with `#0a0` and press Enter. Snapshot `artifacts/style/hover.aria.txt` and screenshot `artifacts/style/hover.png`. `verify.css` contains `.verify:hover` with `color: #0a0`. The base `.verify` rule still has `color: #00c` from the deselect step.
- **Add ::before.** Press `Cmd+Enter`, fill `Add a selector` with `.verify::before`, and press Enter. The property row is already open. Fill `New property name` with `content` and `New value` with `"*"`, then press Enter. Snapshot `artifacts/style/before.aria.txt`. `verify.css` contains `.verify::before` and `content: "*"`.
- **Add ::after.** Press `Cmd+Enter`, fill `Add a selector` with `.verify::after`, and press Enter. Fill `New property name` with `content` and `New value` with `"+"`, then press Enter. Snapshot `artifacts/style/after.aria.txt`. `verify.css` contains `.verify::after` and `content: "+"`.
- **Tablet color.** Run `open` again and wait until the surface names `src/styles/verify.css`. Repeat the class step and the color step, so `.verify` contains `color: #c00` and `html { color: #111; }` is still the first rule. The button `.verify` is present. Do not click `Tablet portrait` while the combobox `Add a selector` is still focused. Click the button `Tablet portrait`. Snapshot `artifacts/style/tablet.aria.txt`. The style context text is `Tablet portrait`, and the button `.verify` is still present. Fill Color with `#0c0` and press Enter. `verify.css` still has `html { color: #111; }` and `.verify { color: #c00; }`. It also contains `@media (max-width: 991px)` with `.verify { color: #0c0; }` inside it.

## Gotchas

- The tab's accessible name is `Show Style Panel`. The heading is `Style`. `click` targets `role tab`.
- The inspector is the left column. The manager rail, where Navigator sits, is the right column. The shortcut category is named Right Panel. The window puts this inspector on the left.
- Cmd+E opens the Insert Element palette. That palette includes Style Block, which inserts a `<style>` element. This journey does not open the palette.
- The selector well has no accessible name. `Cmd+Enter` reveals the combobox `Add a selector`. Clicking away from that field clears the draft and does not add the selector. Press Enter while it is still focused.
- A selector that is only a class, such as `.verify`, is also written onto the element. `.verify:hover`, `.verify::before`, and `.verify::after` are selectors only. They do not add a class.
- Do the class, the spacing, the size, the background, the border radius, the opacity, the color, the deselect check, the custom property, and `:hover` before either pseudo-element. Once `::before` or `::after` is the active selector, typing `.verify` keeps that pseudo scope, and the next edit lands on `.verify::before` or `.verify::after`.
- `.verify:hover` is a state selector, not a pseudo-element. The combobox placeholder shows `.card:hover` as the example. The chip name is the full text `.verify:hover`.
- Clicking the active `.verify` chip deselects it. `button "Color"` loses `hasPopup="menu"` until the next edit. That edit stays on `.verify` and the chip is active again. Snapshot the lost menu before typing the new color. A snapshot taken after Enter shows the menu again and does not prove the click.
- Typography, Size, Spacing, Backgrounds, Borders, Effects, and Custom properties start collapsed. Typography’s color textbox is named `Color`; the swatch beside it is named `Text color`. Fill `Color`.
- Backgrounds also exposes a textbox named `Color` for `background-color`, with swatch `Background color`. Fill that field before Typography is open so only one `Color` textbox is in the tree. A solid Color commit writes `background-color`, not a layer.
- Borders shorthand radius uses the textbox `Border radius`. A commit of `8px` writes `border-radius: 8px` on the active selector. Corner fields such as `Top left radius` write longhands instead. An inner heading `Borders` in that section is the side/style/width/color block, not the expand control.
- Effects Opacity uses the textbox `Opacity percent` and a slider named `Opacity`. Fill `Opacity percent`. A commit of `50%` writes `opacity: 0.5` on the active selector, not `opacity: 50%`.
- Spacing fields are named `Padding Top`, `Padding Right`, `Padding Bottom`, `Padding Left`, and the matching `Margin …` names. Physical labels are the default. A single unlinked side writes that longhand, such as `padding-top: 8px`. If the `.verify` chip is missing, that write lands on `html` instead.
- Size length fields are named `Width`, `Height`, `Min W`, `Min H`, `Max W`, and `Max H`. A Width commit writes `width` on the active selector. The preview toolbar also exposes textboxes named `Width` and `Height`; when filling Size, pass `--index 2` so the Style field wins.
- `Add property` opens the row. Enter in `New value` commits it, and the row stays open. The next property reuses `New property name` and `New value`. The button named `Add property` is then the disabled submit control.
- The letter `S` does nothing useful while a text field is focused. Do not count that keypress as this feature.
- `verify.css` already contains `html { color: #111; }`. The new rules are additional. Do not treat that first rule as the proof of the color step.
- Clicking `Tablet portrait` before the `.verify` chip exists writes the next color as `html` inside `@media (max-width: 991px)`. Wait for the button `.verify`. The base `html { color: #111; }` rule is the proof that the tablet edit did not change every width.
