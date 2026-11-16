# Settings

Settings is the inspector for the selected element’s source metadata: Tag, class, attributes, and Comment. After `open` the Style tab is selected; Settings is the neighboring gear tab. Edits write into the page file, not into `src/styles/verify.css`.

## Sub-features

- `settings-open` shows the Settings inspector from its rail tab.
- `settings-html` shows Tag `html` and the `lang` attribute for the selected root on the disposable site.
- `settings-comment` sets Comment to `verify-settings` on that root and writes an HTML comment into the page file.
- `settings-class` sets class to `verify-settings-class` on that root and writes `class="verify-settings-class"` into the page file.

## How to get to it (user POV)

- Run `open`, then choose the Show Settings Panel tab on the Inspector rail. That rail is on the left of the canvas. The tab’s accessible name is `Show Settings Panel`.
- With a project open and focus outside a text field, press `D`. The registry binding is the bare letter `D`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Show Style Panel tab is selected after `open`. Settings is not.
- The page has finished loading. Snapshot until the Navigator tree or the Style surface is present, and until `Installing dependencies` is gone. Until then Settings shows `Select a component to edit its props.` The canvas selection is the page root (`html`).

- **Open.** Choose the Show Settings Panel tab once. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Show Settings Panel"`. The tab is selected. The panel head shows the selected node (`html`), not a heading named `Settings`.
- **Chrome.** Snapshot `artifacts/settings/open.aria.txt` and screenshot `artifacts/settings/open.png`. The snapshot contains `tab "Show Settings Panel"` with `selected=true`, `tab "Show Style Panel"` not selected, the text `Tag`, the text `class`, the text `Attributes`, the text `lang`, and the textbox `Note above this element…`.
- **Set comment.** Fill the Comment field. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Note above this element…" --value "verify-settings"`. Snapshot `artifacts/settings/comment.aria.txt` and screenshot `artifacts/settings/comment.png`. The page file `.run/site/src/pages/index.astro` contains `<!-- verify-settings -->` above the opening `<html` tag. Do not treat `src/styles/verify.css` as proof for this step.
- **Set class.** Stay on Settings with the root selected. The class field is an unnamed textbox. Fill it with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "" --index 2 --value "verify-settings-class"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. Snapshot `artifacts/settings/class.aria.txt` and screenshot `artifacts/settings/class.png`. The page file `.run/site/src/pages/index.astro` contains `class="verify-settings-class"` on the opening `<html` tag. Do not treat `src/styles/verify.css` as proof. Do not use the token `verify` — that collides with Style’s class step. `--index 1` is the Tag field; `--index 2` is the class caret. Confirm with the open snapshot if the count of unnamed textboxes changes.

## Gotchas

- The tab’s accessible name is `Show Settings Panel`. The panel head is the selected node name (`html`), not `Settings`. `click` targets `role tab`.
- The inspector is the left column. The manager rail is the right column. The shortcut category is named Right Panel.
- Do not press `Cmd+Enter` here. That opens Style’s selector field, not Settings’ class field.
- Style’s `.verify` class step also writes `class` onto the element and rules into `verify.css`. Settings Comment and Settings class write only page source. Keep the proofs on `.run/site/src/pages/index.astro`.
- The Comment field’s accessible name is the placeholder `Note above this element…`. The visible label is `Comment`.
- Tag and class inputs often have no accessible name. Among unnamed `textbox` nodes, `--index 1` is Tag and `--index 2` is class. Press Enter after fill so `ClassInput` commits the token; fill alone only updates the draft. Prefer Comment when you need a named field.
- Use the class token `verify-settings-class`, not `verify`. Style’s class step also writes `verify` onto the element and into `verify.css`; a shared token makes the Settings proof ambiguous.
- Clicking the selected Show Settings Panel tab again collapses the inspector. Do not click it a second time before the first snapshot.
- The letter `D` does nothing useful while a text field is focused. Do not count that keypress as this feature.
- The Props tab is absent until a component or layout is selected. This journey stays on the page root and does not open Props.
