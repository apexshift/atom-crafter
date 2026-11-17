# Layouts

Layouts lists Astro layout files from the open project’s `src/layouts/`. The disposable site seeds `src/layouts/VerifyLayout.astro`. The panel is closed when the editor first opens. Navigator is the selected tab.

## Sub-features

- `layouts-open` shows the Layouts panel from its rail tab.
- `layouts-list` lists the seeded `Verify Layout` for the generated site.
- `layouts-search` filters that library from the Search layouts field.

## How to get to it (user POV)

- Run `open`, then choose the Layouts tab on the manager rail. That rail is on the right. The tab’s accessible name is `Layouts`.
- With a project open and focus outside a text field, press `Shift+L`. The registry binding is `Shift+L`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Layouts tab is not selected. Navigator is selected after `open`.
- The page has finished loading. Snapshot until the Navigator tree is present, and until `Installing dependencies` is gone.
- `.run/site/src/layouts/VerifyLayout.astro` exists.

- **Open.** Choose the Layouts tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Layouts"`. The tab is selected and a heading `Layouts` appears.
- **List.** Confirm the seeded layout. Snapshot `artifacts/layouts/open.aria.txt` and screenshot `artifacts/layouts/open.png`. The snapshot contains `tab "Layouts"` with `selected=true`, `heading "Layouts"`, the textbox `Search layouts`, and the text `Verify Layout`. It does not contain `No layouts found in`. Prefer the disk path `.run/site/src/layouts/VerifyLayout.astro` as file proof. Layout rows have no useful role name; prove by text `Verify Layout`.
- **Search miss.** Type a query that matches nothing. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search layouts" --value "zzzz"`. Snapshot `artifacts/layouts/search-miss.aria.txt` and screenshot `artifacts/layouts/search-miss.png`. The tabpanel contains `No layouts match` and `zzzz`. That miss copy is not the empty-library text `No layouts found in`.
- **Search hit.** Replace the query with part of the layout name. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search layouts" --value "Verify"`. Snapshot `artifacts/layouts/search-hit.aria.txt` and screenshot `artifacts/layouts/search-hit.png`. The tabpanel contains `Verify Layout` and does not contain `No layouts match`.
- **Clear search.** Empty the field before later steps. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search layouts" --value ""`.

## Gotchas

- The Layouts control is a `tab`, not a `button`. The heading inside the panel is also named `Layouts`. `click` targets `role tab`.
- The search field has no separate aria-label. Its accessible name is the placeholder `Search layouts`.
- The file name is PascalCase `VerifyLayout.astro`; the list shows the pretty name `Verify Layout`.
- Empty-library copy is `No layouts found in` / `src/layouts` and only appears when no layouts exist. Search-miss copy is `No layouts match` with the query. Do not treat one as the other.
- There is no New layout control. The seeded file under `src/layouts` is required for list and search.
- Insert is double-click or drag. The harness only supports `click`, `fill`, and `press` — do not attempt insert in this slice.
- Clicking the selected Layouts tab again collapses the panel. Do not click it a second time before the first snapshot.
- The shortcut is `Shift+L`. Do not count that keypress while a text field is focused.
- Do not confuse this with Style’s Layout section.
