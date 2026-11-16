# Pages

Pages lists the Astro pages in the open project and can filter that list. The disposable site has one page, `index`. The panel is closed when the editor first opens. Navigator is the selected tab.

## Sub-features

- `pages-open` shows the Pages panel from its rail tab.
- `pages-list` lists `index` for the generated site.
- `pages-search` filters that list from the Search pages and folders field.

## How to get to it (user POV)

- Run `open`, then choose the Pages tab on the manager rail. That rail is on the right. The tab's accessible name is `Pages`.
- With a project open and focus outside a text field, press `P`. The registry binding is the bare letter `P`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Pages tab is not selected. Navigator is selected after `open`.

- **Open.** Choose the Pages tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Pages"`. The tab is selected and a heading `Pages` appears.
- **List.** Confirm the generated page. Snapshot `artifacts/pages/open.aria.txt` and screenshot `artifacts/pages/open.png`. The snapshot contains `tab "Pages"` with `selected=true`, `heading "Pages"`, and, inside `tabpanel "Pages"`, the text `index`.
- **Search miss.** Type a query that matches nothing. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search pages and folders" --value "zzzz"`. Snapshot `artifacts/pages/search-miss.aria.txt`. The tabpanel contains `No pages match` and `zzzz`.
- **Search hit.** Replace the query with the page name. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search pages and folders" --value "index"`. Snapshot `artifacts/pages/search-hit.aria.txt`. The tabpanel contains the text `index` and does not contain `No pages match`.

## Gotchas

- The Pages control is a `tab`, not a `button`. The heading inside the panel is also named `Pages`. `click` targets `role tab`.
- The search field has no separate aria-label. Its accessible name is the placeholder `Search pages and folders`.
- The canvas breadcrumb also contains the text `index`. Read the text inside `tabpanel "Pages"`.
- Do not click `New page`, `New folder`, or `Delete index`. Those actions write or remove project files. This journey only opens the panel and filters the list.
- The letter `P` does nothing useful while a text field is focused. Do not count that keypress as this feature.
