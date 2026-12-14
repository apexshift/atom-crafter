# Structure

Structure is the tree of the open page. After `open` it is already the selected tab. The disposable index page shows a Frontmatter row and one collapsed root row. The word Verify is the heading text on the page. It is not a row in the tree.

## Sub-features

- `structure-open` shows the Structure panel as the default tab after `open`.
- `structure-tree` shows the tree named Page structure, with Frontmatter and 1 import, the seed page's stylesheet import.
- `structure-toggle` hides the panel by clicking the selected tab, then shows it again.
- `structure-arrows` moves the selection through the tree with the arrow keys while focus is outside Structure. That is the canvas walk: ↑ parent, ↓ first child, ← → siblings.
- `structure-row-keys` moves the selection through the rows as drawn while a Structure row has focus: ↑ ↓ the row above and below, → opens a row or enters it, ← closes a row or goes to its parent, Home and End the first and last row.
- `structure-cards` draws each row as a bordered card with a tag chip and a label, never the element class.
- `structure-reveal` expands a collapsed parent when the selection moves inside it.

## How to get to it (user POV)

- Run `open`. The Structure tab is already selected. Its accessible name is `Structure`. The rail is on the left of the canvas. The inspector is on the right.
- With a project open and focus outside a text field, press `Z`. The registry binding is the bare letter `Z`. That key hides the panel when it is open.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Structure tab is already selected. Do not click it, and do not press `Z`, before the first snapshot. Both hide the panel.

- **Open tree.** Look at the panel that is already open. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/structure/open.aria.txt`. If the tabpanel says `Select a page to edit`, snapshot again until `tree "Page structure"` is present. `editorButton` can be true while `npm install` is still running. Then run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/structure/open.png`. The snapshot contains `tab "Structure"` with `selected=true`, `heading "Structure"`, and `tree "Page structure"`. Inside that tree, the text `Frontmatter` and `1 import` are present, and a button named `Expand html`. The word `Verify` is not a tree row.
- **Hide.** Choose the Structure tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Structure"`. Snapshot `artifacts/structure/hidden.aria.txt`. `tab "Structure"` is not selected. The heading `Structure` is gone.
- **Show.** Choose the Structure tab again. Run the same click. Snapshot `artifacts/structure/shown.aria.txt`. `tab "Structure"` has `selected=true`, and `heading "Structure"` and `tree "Page structure"` are back.
- **Arrows.** After `open`, the `html` row is selected. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key ArrowDown`. `html` expands and `head` is selected. `ArrowRight` selects `body`. `ArrowDown` expands `body` and selects `h1`. `ArrowUp` selects `body` again. Snapshot `artifacts/structure/arrow-up.aria.txt` after each press and read which `treeitem` has `selected=true`.
- **Row keys.** On a fresh `open`, click `Dismiss tour`, then click `treeitem "Expand html html"`. That focuses the row, and the snapshot shows `focused=true` on it. Press each key and snapshot `artifacts/structure-row-keys/<step>.aria.txt`, then read which `treeitem` has `selected=true`. `ArrowRight` expands `html` and keeps it selected. `ArrowRight` selects `head`. `ArrowDown` selects `body`. `ArrowRight` expands `body`. `ArrowRight` selects `h1`. `Home` selects `Frontmatter 1 import`. `End` selects `h1`. `ArrowUp` selects `body`. `ArrowLeft` collapses `body`. `ArrowLeft` selects `html`. `b` changes nothing, because letters don't jump to rows. `ArrowLeft` collapses `html`. A `treeitem` keeps `focused=true` throughout. With `h1` selected, `Meta+d` adds a copy row and selects it. `Delete` removes it, selects `h1` and keeps a row focused. `Meta+e` opens `Search components, elements…`. `Enter` opens the Code dock.
- **Reveal.** Arrows ends with `body` selected. Press `ArrowDown` and confirm in a snapshot that `h1` has `selected=true`. Then run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Collapse html"`. Only Frontmatter and `html` remain. Press `ArrowUp`. Snapshot `artifacts/structure/reveal-expanded.aria.txt`. `html` is expanded again and `body` is selected.

- **Cards.** On a fresh `open`, write `src/components/Card.astro` as `<article class:list={["card", className]}><slot /></article>` with `class: className` taken from `Astro.props`. Give the page `const Tag = 'section';` and import `Card`. Its body holds `<!-- Hero banner -->` above `<header class="ace-up2nydk0 site-header"><h1>Verify</h1></header>`, `<div class="hero wide">Lead text <strong>bold</strong> tail</div>`, `<p class="ace-zwdg7vtq">Only an element class</p>`, `<my-very-long-custom-element>Custom</my-very-long-custom-element>`, `<Card class="promo">Card body</Card>` and `<Tag class="dynamic">Dynamic tag</Tag>`. Click `Dismiss tour`, `Expand html` and `Expand body`. Snapshot `artifacts/structure-cards/2-body.aria.txt`. The rows read `HEADER Hero banner`, `DIV .hero`, `P`, `MY-VERY-LONG-C…`, `CARD .promo` and `SECTION .dynamic`, so no row shows an `ace-` name. Expand `.hero`: `Lead text` and `tail` are rows with the text icon, and `STRONG` is a chip row. Screenshot after selecting `CARD .promo`: the card has a green border and tint, the chip is filled green, the cube icon stays, and element rows draw no icon.
- **Insert mints an element class.** On a fresh `open`, wait for the tree, click `Dismiss tour`, then `Expand html html` and `Expand body body` so `body` is selected. Press `Meta+e`, fill `Search components, elements…` with `div`, and press Enter. Snapshot `artifacts/insert-mint/3-inserted.aria.txt` and screenshot `artifacts/insert-mint/3-inserted.png`. The page file has `<div class="ace-xxxxxxxx"></div>` after the `h1`, and the `h1` has no class. Insert `br` the same way: the page has `<br />` with no class. Click `Undo history`: the rows are `Insert br` and `Insert div`, newest first. Press Escape and click `Undo` twice. The page has no `br`, no `div`, and no `ace-` name. `Redo` brings the `div` back with the same class.
- **Duplicate re-mints and copies every rule.** On a fresh `open`, give the page body `<div class="card ace-h81ezbg4"><h2 class="ace-47uk7i4f">Card</h2><p>Body text</p></div>`, import `../styles/elements.css` in its frontmatter, and write `src/styles/elements.css` with a base rule for `.ace-h81ezbg4` holding `color: rgb(200, 0, 0)` and a nested `&:focus-within`, a `.ace-h81ezbg4:hover` background, and an `@media (min-width: 40rem)` rule for `.ace-47uk7i4f`. Click `Dismiss tour`, `Expand html`, `Expand body`, then `treeitem "Expand card card"`, and press `Meta+d`. Snapshot `artifacts/remint-duplicate/2-duplicated.aria.txt`. The page has a second card whose `div` and `h2` carry new `ace-` names and whose `p` now has one. `elements.css` has a copy of the base, nested, hover and media rules under the new names, each after its original. Click `Expand Typography`, fill `Color` `--index 1` with `rgb(0, 0, 220)`, and press Enter. Screenshot `artifacts/remint-duplicate/4-copy-blue.png`: the first card is red and the copy is blue. The original rule still has `color: rgb(200, 0, 0)`. Hovering the copy with one CDP `mouseMoved` gives it the hover background and leaves the original alone. `Undo history` lists one `Duplicate div.card` row. Two `Undo` clicks leave `elements.css` byte for byte as written.

## Gotchas

- The tab's accessible name is `Structure` (the shortcut registry label). The heading inside the panel is `Structure`. `click` targets `role tab --name "Structure"`.
- Rows in the tree have no separate aria-label. Do not click a treeitem by a guessed name. Read any `Expand` button name from the open snapshot.
- Parents start collapsed. The first paint shows Frontmatter and the root row. Expanding `html` shows `head` and `body`, both still collapsed. `title` stays inside `head`, and `h1` stays inside `body`, until those rows are expanded.
- The expand-all control in the heading has no accessible name. Do not click it.
- Right after `open`, the panel can say `Select a page to edit` and the canvas can say `Installing dependencies`. Wait for the tree. Do not treat that empty panel as the proof.
- `Arrows` and `Row keys` are different walks. After `open`, focus is outside the tree, so `Arrows` runs the canvas walk. Clicking a row moves focus into the tree. A fresh `open` moves focus back out.
- Do not test that letters do nothing with `Z`, or with any other bare letter the registry binds (`A D I J K P S Z`). `Z` hides the panel.
- `Meta+c` and `Meta+v` are app-menu accelerators. `browser press` sends a CDP key event, which never reaches the native menu, so pressing them here pastes nothing whatever has focus.
- The letter `Z` does nothing useful while a text field is focused. Do not count that keypress as this feature.
