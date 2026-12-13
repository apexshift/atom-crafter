# Components

Components is the library of Astro components in the open project. The disposable site starts with none. The panel is closed when the editor first opens. Structure is the selected tab.

## Sub-features

- `components-open` shows the Components panel from its rail tab.
- `components-empty` shows an empty library for the generated site.
- `components-new` creates `VerifyCard` from the New component dialog.
- `components-prop-on-instance` adds a prop inside `VerifyCard` and shows it on the page instance's Props inspector.
- `components-search` filters that library from the Search components field.
- `components-convert-shortcut` opens Convert to component from `Meta+Shift+A`, and opens it again after Cancel.

## How to get to it (user POV)

- Run `open`, then choose the Components tab on the manager rail. That rail is on the left. The tab’s accessible name is `Components`.
- With a project open and focus outside a text field, press `Shift+A`. The registry binding is `Shift+A`.
- New component is the button in the Components heading.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Components tab is not selected. Structure is selected after `open`.
- The page has finished loading. Snapshot until the Structure tree is present, and until `Installing dependencies` is gone.

- **Open.** Choose the Components tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Components"`. The tab is selected and a heading `Components` appears.
- **Empty.** Confirm the generated site has no components. Snapshot `artifacts/components/open.aria.txt` and screenshot `artifacts/components/open.png`. The snapshot contains `tab "Components"` with `selected=true`, `heading "Components"`, the textbox `Search components`, and a button named `components 0`. `No components found in` is absent on an empty search. It appears only when the library is still empty and the query matches nothing. After a component exists, a miss says `No components match`.
- **Convert shortcut.** With an element selected in Structure (press `ArrowDown` after `open` to select `head`), run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "Meta+Shift+a"`. Snapshot `artifacts/components/convert-shortcut.aria.txt`. A dialog named `Convert to component` is present, and its textbox `Card` has `focused=true`. Click `Cancel`. The dialog is gone. Press `Meta+Shift+a` again. The dialog is back. Click `Cancel`. No file is written under `.run/site/src/components`.
- **New component.** Choose New component. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "New component"`. A dialog named `New component` appears. The name field is a textbox named `Card`. Create is disabled until that field has text. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Card" --value "VerifyCard"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Create"`. The dialog closes. The file `.run/site/src/components/VerifyCard.astro` exists. Snapshot `artifacts/components/created.aria.txt` and screenshot `artifacts/components/created.png`. Prefer that file path as proof. Creating a blank component may insert it on the page and open the component file; do not require the Components list to stay visible.
- **Back out.** If create drilled into the component, leave it. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Back Out of Component"`. Snapshot until `tab "Components"` is `selected=true` and `Search components` is present. Do not click the Components tab again. That second click collapses the library. The tabpanel lists `Verify Card`.
- **Prop on instance.** Run this before Back out, while create has the component drilled in. Click `Add property`, fill the textbox named `Name A valid JavaScript identifier used in JSX, e.g. title, imageUrl, or isVisible.` with `heading`, and click `Save property`. `.run/site/src/components/VerifyCard.astro` contains `heading?: string;`. Back out, click the `Structure` tab, click `Expand html`, then `Expand head`, then `browser click --role treeitem --name "VerifyCard"`. Convert shortcut left `head` selected, so New component inserts the instance inside `head`, not `body`. Snapshot `artifacts/components/prop-on-instance.aria.txt` and screenshot `artifacts/components/prop-on-instance.png`. The `tabpanel "Show Props Panel"` contains `heading`. It does not contain `This component declares no props`. After this step, click the `Components` tab once to return to the library before Search.
- **Search miss.** Type a query that matches nothing. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search components" --value "zzzz"`. Snapshot `artifacts/components/search-miss.aria.txt` and screenshot `artifacts/components/search-miss.png`. The tabpanel contains `No components match` and `zzzz`. That miss copy is not the empty-library text `No components found in`.
- **Search hit.** Replace the query with part of the component name. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search components" --value "Verify"`. Snapshot `artifacts/components/search-hit.aria.txt` and screenshot `artifacts/components/search-hit.png`. The tabpanel contains `Verify Card` and does not contain `No components match`.
- **Clear search.** Empty the field before later steps. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Search components" --value ""`.

## Gotchas

- The Components control is a `tab`, not a `button`. The heading inside the panel is also named `Components`. `click` targets `role tab`.
- The search field’s accessible name is `Search components`, from its aria-label. The placeholder is the same text.
- The new-component name field has no separate aria-label. Its accessible name is the placeholder `Card`. The file name is PascalCase `VerifyCard.astro`; the list shows the pretty name `Verify Card`.
- Search miss copy is `No components match` with the query. An empty library with an empty search shows the folder button `components 0`, not `No components found in`.
- After New component, the titlebar may show `Back Out of Component`. Back Out restores the Components tab. Do not click that tab again before the snapshot. A second click collapses the panel.
- The create button is named `Create`, not `Create Page`.
- The shortcut is `Shift+A`. Bare `A` opens the Props inspector, not Components. Do not count a bare `A` as this feature.
- Clicking the selected Components tab again collapses the panel. Do not click it a second time before the first snapshot.
- Do not click Convert to component or any Delete control for a component. Those change selection or remove project files.
- The letter keys do nothing useful while a text field is focused. Do not count those keypresses as this feature.
