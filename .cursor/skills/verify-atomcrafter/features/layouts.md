# Layouts

Layouts lists Astro layout files from the open project’s `src/layouts/`. The disposable site starts with none. The panel is closed when the editor first opens. Navigator is the selected tab.

## Sub-features

- `layouts-open` shows the Layouts panel from its rail tab.
- `layouts-empty` shows an empty library for the generated site.

## How to get to it (user POV)

- Run `open`, then choose the Layouts tab on the manager rail. That rail is on the right. The tab’s accessible name is `Layouts`.
- With a project open and focus outside a text field, press `Shift+L`. The registry binding is `Shift+L`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Layouts tab is not selected. Navigator is selected after `open`.
- The page has finished loading. Snapshot until the Navigator tree is present, and until `Installing dependencies` is gone.

- **Open.** Choose the Layouts tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Layouts"`. The tab is selected and a heading `Layouts` appears.
- **Empty.** Confirm the generated site has no layouts. Snapshot `artifacts/layouts/open.aria.txt` and screenshot `artifacts/layouts/open.png`. The snapshot contains `tab "Layouts"` with `selected=true`, `heading "Layouts"`, the textbox `Search layouts`, and, inside `tabpanel "Layouts"`, the text `No layouts found in` and `src/layouts`.

## Gotchas

- The Layouts control is a `tab`, not a `button`. The heading inside the panel is also named `Layouts`. `click` targets `role tab`.
- The search field has no separate aria-label. Its accessible name is the placeholder `Search layouts`.
- Empty-library copy is `No layouts found in` / `src/layouts`. Search-miss copy `No layouts match` only appears when at least one layout exists; do not treat empty-library copy as a search miss.
- There is no New layout control. List or search of a named layout requires a seeded file under `src/layouts`.
- Insert is double-click or drag. The harness only supports `click`, `fill`, and `press` — do not attempt insert in this slice.
- Clicking the selected Layouts tab again collapses the panel. Do not click it a second time before the first snapshot.
- The shortcut is `Shift+L`. Do not count that keypress while a text field is focused.
- Do not confuse this with Style’s Layout section.
