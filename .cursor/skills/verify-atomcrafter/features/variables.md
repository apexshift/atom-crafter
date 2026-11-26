# Variables

Variables lists CSS custom properties from the open project’s stylesheets and opens a sheet to edit them. The disposable site seeds `:root { --verify-ink: #111; }` in `src/styles/verify.css`. The panel is closed when the editor first opens. Structure is the selected tab.

## Sub-features

- `variables-open` shows the Variables panel from its rail tab.
- `variables-list` lists `verify.css` with the seeded variable.
- `variables-sheet` opens that stylesheet’s `:root` group in the Variables sheet.
- `variables-search` filters that sheet from the Search variables field.
- `variables-escape-cancel` presses Escape on the visible value field and leaves `verify.css` unchanged. The visible field does not restore its text on Escape.
- `variables-edit` changes `--verify-ink` and writes the new value into `verify.css`.
- `variables-new` adds `--verify-accent` from New variable and writes it into `verify.css`.
- `variables-close` dismisses the Variables sheet with Close and returns to the stylesheet list.

## How to get to it (user POV)

- Run `open`, then choose the Variables tab on the manager rail. That rail is on the left. The tab’s accessible name is `Variables`.
- With a project open and focus outside a text field, press `Alt+V`. The registry binding is `Alt+V`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Variables tab is not selected. Structure is selected after `open`.
- The page has finished loading. Snapshot until the Structure tree is present, and until `Installing dependencies` is gone.
- `.run/site/src/styles/verify.css` contains `--verify-ink: #111`.

- **Open.** Choose the Variables tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Variables"`. The tab is selected and a heading `Variables` appears.
- **List.** Confirm the seeded stylesheet. Snapshot `artifacts/variables/open.aria.txt` and screenshot `artifacts/variables/open.png`. The snapshot contains `tab "Variables"` with `selected=true`, `heading "Variables"`, and the button `verify.css 1 variable`. It does not contain `No CSS custom properties found in this project's stylesheets.`
- **Open sheet.** Open the only group for that file. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "verify.css 1 variable"`. Snapshot `artifacts/variables/sheet.aria.txt` and screenshot `artifacts/variables/sheet.png`. The sheet shows `:root`, `src/styles/verify.css`, the textbox `Search variables`, the button `New variable`, the text `verify-ink`, and the textbox `Connect to variable`.
- **Search miss.** Type a query that matches nothing. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search variables" --value "zzzz"`. Snapshot `artifacts/variables/search-miss.aria.txt` and screenshot `artifacts/variables/search-miss.png`. The sheet contains `Nothing matches the search.` and does not contain `verify-ink`.
- **Search hit.** Replace the query with part of the variable name. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search variables" --value "ink"`. Snapshot `artifacts/variables/search-hit.aria.txt` and screenshot `artifacts/variables/search-hit.png`. The sheet contains `verify-ink` and the textbox `Connect to variable`, and does not contain `Nothing matches the search.`
- **Clear search.** Empty the field before editing. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search variables" --value ""`.
- **Escape cancel.** Draft a new value in the visible field. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Connect to variable" --value "#0f0"`. Do not press Enter. Snapshot `artifacts/variables/escape-draft.aria.txt` and screenshot `artifacts/variables/escape-draft.png`. Then run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Escape`. Snapshot `artifacts/variables/escape-cancel.aria.txt` and screenshot `artifacts/variables/escape-cancel.png`. The file `.run/site/src/styles/verify.css` still contains `--verify-ink: #111`. Prefer that file path as proof. Escape does not put the visible text back. Run this before Edit.
- **Edit.** Change the seeded value. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Connect to variable" --value "#c00"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. Snapshot `artifacts/variables/edited.aria.txt` and screenshot `artifacts/variables/edited.png`. The file `.run/site/src/styles/verify.css` contains `--verify-ink: #c00`. Prefer that file path as proof.
- **New variable.** Stay on the sheet. Click New variable with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "New variable"`. The name field is a textbox named `name`. The stem `--` is already shown; type only the suffix. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "name" --value "verify-accent"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. Snapshot `artifacts/variables/new.aria.txt` and screenshot `artifacts/variables/new.png`. The file `.run/site/src/styles/verify.css` contains `--verify-accent` (empty value is fine) and still contains `--verify-ink`. Prefer that file path as proof. If you leave and reopen the list later, the stylesheet button becomes `verify.css 2 variables`.
- **Close sheet.** Dismiss the sheet without collapsing the Variables panel. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Close"`. Target the sheet’s Close control, not `Close Project` and not the Variables tab. Snapshot `artifacts/variables/closed.aria.txt` and screenshot `artifacts/variables/closed.png`. The snapshot still has `tab "Variables"` with `selected=true`. Sheet chrome is gone: no textbox `Search variables`, no button `New variable`. The stylesheet list button is present (`verify.css 1 variable` before New, or `verify.css 2 variables` after New).

## Gotchas

- The Variables control is a `tab`, not a `button`. The heading inside the panel is also named `Variables`. `click` targets `role tab`.
- Stylesheets with no custom properties are omitted from the list. Empty-library copy is `No CSS custom properties found in this project's stylesheets.`
- A stylesheet with one group opens the Variables sheet immediately. `Back to all stylesheets` appears only after drilling a multi-group file.
- The visible value field is a textbox named `Connect to variable`. Commit with Enter. Escape on that textbox does not write the file and does not restore the previous text. A hidden input still carries the title `--verify-ink: #111`. Do not fill that hidden input. Do not click away after fill before Escape. Blur commits.
- The search field’s accessible name is the placeholder `Search variables`. Miss copy is `Nothing matches the search.` Run search before edit so the value title stays `--verify-ink: #111`.
- Clicking the selected Variables tab again collapses the panel. Do not click it a second time before the first snapshot. To leave the sheet, use button `Close`, not the Variables tab.
- Sheet Close comes from `title="Close"`. Do not click `Close Project` in the titlebar.
- `Alt+V` does nothing useful while a text field is focused. Do not count that keypress as this feature.
- New variable’s name field accessible name is the placeholder `name`. Do not type a leading `--`; the stem is already `--` for the seeded `:root` list.
- Do not drive Delete, rename, or the color picker for this slice.
