# Components

Components is the library of Astro components in the open project. The disposable site starts with none. The panel is closed when the editor first opens. Navigator is the selected tab.

## Sub-features

- `components-open` shows the Components panel from its rail tab.
- `components-empty` shows an empty library for the generated site.
- `components-new` creates `VerifyCard` from the New component dialog.

## How to get to it (user POV)

- Run `open`, then choose the Components tab on the manager rail. That rail is on the right. The tab’s accessible name is `Components`.
- With a project open and focus outside a text field, press `Shift+A`. The registry binding is `Shift+A`.
- New component is the button in the Components heading.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Components tab is not selected. Navigator is selected after `open`.
- The page has finished loading. Snapshot until the Navigator tree is present, and until `Installing dependencies` is gone.

- **Open.** Choose the Components tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Components"`. The tab is selected and a heading `Components` appears.
- **Empty.** Confirm the generated site has no components. Snapshot `artifacts/components/open.aria.txt` and screenshot `artifacts/components/open.png`. The snapshot contains `tab "Components"` with `selected=true`, `heading "Components"`, the textbox `Search components`, and, inside `tabpanel "Components"`, the text `No components found in` and `src/components`.
- **New component.** Choose New component. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "New component"`. A dialog named `New component` appears. The name field is a textbox named `Card`. Create is disabled until that field has text. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Card" --value "VerifyCard"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Create"`. The dialog closes. The file `.run/site/src/components/VerifyCard.astro` exists. Snapshot `artifacts/components/created.aria.txt` and screenshot `artifacts/components/created.png`. Prefer that file path as proof. Creating a blank component may insert it on the page and open the component file; do not require the Components list to stay visible.

## Gotchas

- The Components control is a `tab`, not a `button`. The heading inside the panel is also named `Components`. `click` targets `role tab`.
- The search field has no separate aria-label. Its accessible name is the placeholder `Search components`.
- The new-component name field has no separate aria-label. Its accessible name is the placeholder `Card`. The file name is PascalCase `VerifyCard.astro`; the list may show a pretty name like `Verify Card`.
- The create button is named `Create`, not `Create Page`.
- The shortcut is `Shift+A`. Bare `A` opens the Props inspector, not Components. Do not count a bare `A` as this feature.
- Clicking the selected Components tab again collapses the panel. Do not click it a second time before the first snapshot.
- Do not click Convert to component or any Delete control for a component. Those change selection or remove project files.
- The letter keys do nothing useful while a text field is focused. Do not count those keypresses as this feature.
