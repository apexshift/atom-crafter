# Structure

Structure is the tree of the open page. After `open` it is already the selected tab. The disposable index page shows a Frontmatter row and one collapsed root row. The word Verify is the heading text on the page. It is not a row in the tree.

## Sub-features

- `structure-open` shows the Structure panel as the default tab after `open`.
- `structure-tree` shows the tree named Page structure, with Frontmatter and 1 import, the seed page's stylesheet import.
- `structure-toggle` hides the panel by clicking the selected tab, then shows it again.
- `structure-arrows` moves the selection through the tree with the arrow keys.
- `structure-reveal` expands a collapsed parent when the selection moves inside it.
- `structure-label-f2` starts an in-place Layer label field on the selected row with F2.
- `structure-label-jsx` writes a new label as a JSX comment above the element in the page file.
- `structure-label-html` renames an existing HTML-comment label in place and leaves it an HTML comment.
- `structure-label-safe` keeps the page parseable when the label contains comment terminators.
- `structure-label-unnamed` names a row by its tag plus first shared class when it has no label.

## How to get to it (user POV)

- Run `open`. The Structure tab is already selected. Its accessible name is `Structure`. The rail is on the left of the canvas. The inspector is on the right.
- With a project open and focus outside a text field, press `Z`. The registry binding is the bare letter `Z`. That key hides the panel when it is open.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Structure tab is already selected. Do not click it, and do not press `Z`, before the first snapshot. Both hide the panel.

- **Open tree.** Look at the panel that is already open. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/structure/open.aria.txt`. If the tabpanel says `Select a page to edit`, snapshot again until `tree "Page structure"` is present. `editorButton` can be true while `npm install` is still running. Then run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/structure/open.png`. The snapshot contains `tab "Structure"` with `selected=true`, `heading "Structure"`, and `tree "Page structure"`. Inside that tree, the text `Frontmatter` and `1 import` are present, the root `html` row is already expanded, and `head` and `body` are visible. There is no button named `Expand html`. The word `Verify` is not a tree row.
- **Hide.** Choose the Structure tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Structure"`. Snapshot `artifacts/structure/hidden.aria.txt`. `tab "Structure"` is not selected. The heading `Structure` is gone.
- **Show.** Choose the Structure tab again. Run the same click. Snapshot `artifacts/structure/shown.aria.txt`. `tab "Structure"` has `selected=true`, and `heading "Structure"` and `tree "Page structure"` are back.
- **Arrows.** After `open`, the `html` row is selected and already expanded. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key ArrowDown`. `head` is selected. `ArrowRight` selects `body`. `ArrowDown` expands `body` and selects `h1`. `ArrowUp` selects `body` again. Snapshot `artifacts/structure/arrow-up.aria.txt` after each press and read which `treeitem` has `selected=true`.
- **Reveal.** Arrows ends with `body` selected. Press `ArrowDown` and confirm in a snapshot that `h1` has `selected=true`. Hover the `body` row and run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Collapse body"`. `h1` is hidden. Press `ArrowUp`. Snapshot `artifacts/structure/reveal-expanded.aria.txt`. `body` is expanded again and selected.
- **Unnamed row.** After `open`, expand `body` and select `h1`. Snapshot `artifacts/structure/label-unnamed.aria.txt` and screenshot `artifacts/structure/label-unnamed.png`. The selected treeitem is `h1`. It has no Layer label field. The page file has no comment above `<h1`.
- **Rename with F2.** With `h1` selected and Structure focused, run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key F2`. Snapshot `artifacts/structure/label-f2.aria.txt` and screenshot `artifacts/structure/label-f2.png`. A textbox named `Layer label` is inside the selected treeitem.
- **Commit a JSX label.** Fill that field with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Layer label" --value "Hero"` and press Enter. Snapshot `artifacts/structure/label-jsx.aria.txt` and screenshot `artifacts/structure/label-jsx.png`. The selected treeitem includes the text `Hero`. The page file `.run/site/src/pages/index.astro` contains `{/* Hero */}` (or `{/*Hero*/}`) above `<h1` and does not contain `<!-- Hero -->`.
- **Safe terminator.** Select `h1` again, press F2, fill `end */ early`, press Enter. Snapshot `artifacts/structure/label-safe.aria.txt` and screenshot `artifacts/structure/label-safe.png`. The tree still contains `treeitem` `h1` and the page file still contains `<h1`. The JSX comment does not contain `{/* end */`.
- **HTML comment stays HTML.** Replace the heading line in `.run/site/src/pages/index.astro` with `<!-- Keep me -->\n<h1>Verify</h1>`, then click the Pages tab, `Rescan project files`, then Structure. Expand to `h1`. The row label is `Keep me`. Press F2, fill `Banner`, press Enter. Snapshot `artifacts/structure/label-html.aria.txt` and screenshot `artifacts/structure/label-html.png`. The page file contains `<!-- Banner -->` (or `<!--Banner-->`) above `<h1` and does not contain `{/* Banner */}`.

## Gotchas

- The tab's accessible name is `Structure` (the shortcut registry label). The heading inside the panel is `Structure`. `click` targets `role tab --name "Structure"`.
- Rows in the tree have no separate aria-label. Do not click a treeitem by a guessed name. Read any `Expand` button name from the open snapshot.
- The root stays expanded. The first paint shows Frontmatter, `html`, `head`, and `body`. `head` and `body` start collapsed. `title` stays inside `head`, and `h1` stays inside `body`, until those rows are expanded. The root has no chevron. Hover a collapsed child to show `Expand head` or `Expand body`.
- The expand-all control in the heading has no accessible name. Do not click it.
- Right after `open`, the panel can say `Select a page to edit` and the canvas can say `Installing dependencies`. Wait for the tree. Do not treat that empty panel as the proof.
- The letter `Z` does nothing useful while a text field is focused. Do not count that keypress as this feature.
