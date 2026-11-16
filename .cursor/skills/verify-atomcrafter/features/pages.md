# Pages

Pages lists the Astro pages in the open project, filters that list, and can add a page or a folder. The disposable site starts with one page, `index`. The panel is closed when the editor first opens. Navigator is the selected tab.

## Sub-features

- `pages-open` shows the Pages panel from its rail tab.
- `pages-list` lists `index` for the generated site.
- `pages-search` filters that list from the Search pages and folders field.
- `pages-new-page` creates `about` from the New Page dialog.
- `pages-new-folder` creates a folder named `new-folder` with no name prompt.

## How to get to it (user POV)

- Run `open`, then choose the Pages tab on the manager rail. That rail is on the right. The tab's accessible name is `Pages`.
- With a project open and focus outside a text field, press `P`. The registry binding is the bare letter `P`.
- New page and New folder are the buttons in the Pages heading.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Pages tab is not selected. Navigator is selected after `open`.
- The search field is empty before New folder. A query hides folders.

- **Open.** Choose the Pages tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Pages"`. The tab is selected and a heading `Pages` appears.
- **List.** Confirm the generated page. Snapshot `artifacts/pages/open.aria.txt` and screenshot `artifacts/pages/open.png`. The snapshot contains `tab "Pages"` with `selected=true`, `heading "Pages"`, and, inside `tabpanel "Pages"`, the text `index`.
- **Search miss.** Type a query that matches nothing. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search pages and folders" --value "zzzz"`. Snapshot `artifacts/pages/search-miss.aria.txt`. The tabpanel contains `No pages match` and `zzzz`.
- **Search hit.** Replace the query with the page name. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search pages and folders" --value "index"`. Snapshot `artifacts/pages/search-hit.aria.txt`. The tabpanel contains the text `index` and does not contain `No pages match`.
- **Clear search.** Empty the field before creating anything. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search pages and folders" --value ""`.
- **New page.** Choose New page. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "New page"`. A dialog named `New Page` appears. The name field is a textbox named `about`. Create Page is disabled until that field has text. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "about" --value "about"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Create Page"`. The dialog closes. Snapshot `artifacts/pages/created.aria.txt`. The tabpanel contains `about`. The file `.run/site/src/pages/about.astro` exists.
- **New folder.** Choose New folder. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "New folder"`. There is no dialog. The directory `.run/site/src/pages/new-folder` exists. Snapshot `artifacts/pages/folder.aria.txt`. The tree contains a button named `new-folder folder, 0 pages`. Press Escape so the inline rename keeps that name. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "Escape"`.

## Gotchas

- The Pages control is a `tab`, not a `button`. The heading inside the panel is also named `Pages`. `click` targets `role tab`.
- The search field has no separate aria-label. Its accessible name is the placeholder `Search pages and folders`.
- The new-page name field has no separate aria-label. Its accessible name is the placeholder `about`. The visible label is not wired to the input.
- The canvas breadcrumb also contains the text `index`. Read the text inside `tabpanel "Pages"`.
- Do not click `Delete index` or `Delete folder new-folder`. Those remove project files.
- A non-empty search hides folders. Clear the search before New folder, or the new folder row is not in the tree.
- The letter `P` does nothing useful while a text field is focused. Do not count that keypress as this feature.
