# Settings

Settings is the inspector for the selected element’s source metadata: Layer label, Tag, class, and attributes. After `open` the Style tab is selected; Settings is the neighboring gear tab. Edits write into the page file, not into `src/styles/verify.css`.

## Sub-features

- `settings-open` shows the Settings inspector from its rail tab.
- `settings-html` shows Tag `html` and the `lang` attribute for the selected root on the disposable site.
- `settings-comment` sets Layer label to `verify-settings` on that root and writes a JSX comment into the page file.
- `settings-class` sets class to `verify-settings-class` on that root and writes `class="verify-settings-class"` into the page file.
- `settings-attr` adds bare attribute `data-verify-settings` on that root and writes that attribute into the page file.
- `settings-attr-delete` removes the fixture `lang` attribute from that root and drops `lang` from the page file.
- `settings-element-class` shows the `h1`'s generated `ace-` class as a locked first tag that copies its name, keeps it on write, and never offers it as a suggestion.
- `settings-tag` renames the fixture `h1` to `p` via Tag after selecting that child in Structure, and rewrites the page file.

## How to get to it (user POV)

- Run `open`, then choose the Show Settings Panel tab on the Inspector rail. That rail is on the right of the canvas. The tab’s accessible name is `Show Settings Panel`.
- With a project open and focus outside a text field, press `D`. The registry binding is the bare letter `D`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Show Style Panel tab is selected after `open`. Settings is not.
- The page has finished loading. Snapshot until the Structure tree or the Style surface is present, and until `Installing dependencies` is gone. `Select a component to edit its props.` is shown only when no node is selected. The install line does not hold Settings on that sentence. The canvas selection is the page root (`html`).

- **Open.** Choose the Show Settings Panel tab once. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Show Settings Panel"`. The tab is selected. The panel head shows the selected node (`html`), not a heading named `Settings`.
- **Chrome.** Snapshot `artifacts/settings/open.aria.txt` and screenshot `artifacts/settings/open.png`. The snapshot contains `tab "Show Settings Panel"` with `selected=true`, `tab "Show Style Panel"` not selected, the textbox `Text alongside the children below`, the text `Tag`, the text `class`, the text `Attributes`, the text `lang`, and the textbox `Note above this element…`.
- **Set comment.** Fill the Layer label field, first in Settings. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Layer label" --value "verify-settings"`. Snapshot `artifacts/settings/comment.aria.txt` and screenshot `artifacts/settings/comment.png`. The page file `.run/site/src/pages/index.astro` contains `{/* verify-settings */}` above the opening `<html` tag. The Structure row for `html` reads `verify-settings`. Do not treat `src/styles/verify.css` as proof for this step.
- **Set class.** Stay on Settings with the root selected. The class field is an unnamed textbox. Fill it with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "" --index 2 --value "verify-settings-class"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. Snapshot `artifacts/settings/class.aria.txt` and screenshot `artifacts/settings/class.png`. The page file `.run/site/src/pages/index.astro` contains `class="verify-settings-class"` on the opening `<html` tag. Do not treat `src/styles/verify.css` as proof. Do not use the token `verify` — that collides with Style’s class step. `--index 1` is the Tag field; `--index 2` is the class caret. Confirm with the open snapshot if the count of unnamed textboxes changes.
- **Delete attribute.** Stay on Settings with the root selected, before Add attribute has run, so the only Attributes row is fixture `lang`. Click Delete attribute with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Delete attribute"`. Snapshot `artifacts/settings/attr-delete.aria.txt` and screenshot `artifacts/settings/attr-delete.png`. The page file `.run/site/src/pages/index.astro` opening `<html` tag no longer contains `lang`. Do not treat `src/styles/verify.css` as proof. If Add attribute already ran, there are multiple Delete attribute buttons — confirm order in a snapshot and pass `--index`, or reopen so only `lang` remains.
- **Add attribute.** Stay on Settings with the root selected. Click Add attribute with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Add attribute"`. The Name field’s accessible name is the placeholder `data-attribute`. Fill it with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "data-attribute" --value "data-verify-settings"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. Snapshot `artifacts/settings/attr.aria.txt` and screenshot `artifacts/settings/attr.png`. The page file `.run/site/src/pages/index.astro` contains bare `data-verify-settings` on the opening `<html` tag (no `=`). Do not treat `src/styles/verify.css` as proof. Do not fill the Value field; Enter on Name alone commits a bare attribute.
- **Element class is locked.** On a fresh `open`, run Style's **Style an element by default** on the `h1` (`features/style.md`) so its Color is `red`. Click the tab `Show Settings Panel`. The class field's first tag is the button `Copy ace-xxxxxxxx`. Click it: it becomes `Copied ace-xxxxxxxx` and `pbpaste` prints `ace-xxxxxxxx`. Backspace in the empty class caret never removes it. Fill it with `--index 2` and `hero`, then press Enter. The page file has `<h1 class="ace-xxxxxxxx hero">` and `elements.css` still has `.ace-xxxxxxxx { color: red; }`. The class lists load on a project scan, so click the tab `Pages`, the button `Rescan project files`, then the tab `Structure`. Click `treeitem "Expand head HEAD Expand this and everything inside Element actions"`. Fill the class field `--index 2` with `her`: the list offers `hero`. Fill it with the eight characters after `ace-`: nothing is offered. Fill it with an empty value before you leave the field, because blur commits the draft. Press `Meta+Enter` and fill the combobox `Add a selector` with those letters: no `Selector suggestions` list appears. Select the `h1` again: Style still shows the chip `.ace-xxxxxxxx element`.
- **Set tag.** Leave the root. In Structure, expand to the fixture heading. The root is always open. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Expand body"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role treeitem --name "H1 Element actions"`. Confirm the Settings panel head shows `h1`, not `html`. The Tag field is still the first unnamed textbox. Fill it with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "" --index 1 --value "p"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. Snapshot `artifacts/settings/tag.aria.txt` and screenshot `artifacts/settings/tag.png`. The page file `.run/site/src/pages/index.astro` contains `<p>` (for example `<p>Verify</p>`) and no longer contains `<h1`. The opening `<html` tag is unchanged. Do not treat `src/styles/verify.css` as proof. Do not rename the root `html` tag.

## Gotchas

- The tab’s accessible name is `Show Settings Panel`. The panel head is the selected node name (`html` after open, `h1` after the Set tag selection), not `Settings`. `click` targets `role tab`.
- The inspector is the right column. The manager rail is the left column. The shortcut category is named Right Panel.
- Do not press `Cmd+Enter` here. That opens Style’s selector field, not Settings’ class field.
- Style’s `.verify` class step also writes `class` onto the element and rules into `verify.css`. Settings Layer label, class, attributes, and Tag write only page source. Keep the proofs on `.run/site/src/pages/index.astro`.
- The Layer label field’s accessible name and visible label are both `Layer label`.
- Tag and class inputs often have no accessible name. Among unnamed `textbox` nodes, `--index 1` is Tag and `--index 2` is class. On `h1`, Content often appears as editable richtext text `Verify`, not a `textbox`, so it does not steal those indices — confirm in a snapshot if the unnamed count shifts. Press Enter after Tag or class fill so the field commits; fill alone only updates the draft. Prefer Layer label when you need a named field.
- Before Set tag, confirm `tab "Structure"` has `selected=true`. `open` keeps the manager tab a previous drive left selected. If Structure is hidden, the Expand clicks fail, the selection stays on `html`, and the Tag fill renames the root.
- The root row in Structure is always open and has no Expand button. Other parents start collapsed. Expanding `body` reveals `h1` as a leaf (`treeitem "H1 Element actions"`). There is no `Expand h1`. Read Expand button names from a snapshot; do not guess treeitem labels.
- A `style` field sits between class and Attributes. Its textbox is named by the placeholder `color: red;`. The unnamed textboxes stay Tag, then class.
- Use the class token `verify-settings-class`, not `verify`. Style’s class step also writes `verify` onto the element and into `verify.css`; a shared token makes the Settings proof ambiguous.
- Add attribute’s Name field is a normal input whose placeholder is `data-attribute`; that placeholder may be the accessible name. The value starts empty. Enter on a non-empty Name commits a bare attribute immediately. The Value field is a contenteditable BindInput that `fill` cannot drive — prove bare attributes, not valued ones.
- Existing attribute rows (for example `lang`) are clickable `div`s without useful AX roles. Prefer the Add attribute button or the row’s Delete attribute trash over clicking the row body to edit Value.
- Each Attributes row exposes a Delete attribute button (accessible name from `title`). Fresh open has one (`lang`). Extra attributes mean multiple same-named buttons; use `--index` or a fresh open.
- Clicking the selected Show Settings Panel tab again collapses the inspector. Do not click it a second time before the first snapshot.
- The letter `D` does nothing useful while a text field is focused. Do not count that keypress as this feature.
- The Props tab is absent until a component or layout is selected. Root steps stay on `html`. Set tag selects `h1` and still does not open Props.
