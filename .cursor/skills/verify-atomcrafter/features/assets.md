# Assets

Assets browses the open project’s `public/` and `src/` roots, enters folders, and can create a folder. The disposable site starts with `src/` and no `public/`. The panel is closed when the editor first opens. Navigator is the selected tab.

## Sub-features

- `assets-open` shows the Assets panel from its rail tab.
- `assets-roots` shows the `src` root for the generated site.
- `assets-enter-src` opens that `src` folder.
- `assets-new-folder` creates `verify-assets` under `src`.

## How to get to it (user POV)

- Run `open`, then choose the Assets tab on the manager rail. That rail is on the right. The tab’s accessible name is `Assets`.
- With a project open and focus outside a text field, press `J`. The registry binding is the bare letter `J`.
- New folder and Upload assets are the buttons in the Assets heading after a root is open.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Assets tab is not selected. Navigator is selected after `open`.
- The page has finished loading. Snapshot until the Navigator tree is present, and until `Installing dependencies` is gone.

- **Open.** Choose the Assets tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Assets"`. The tab is selected and a heading `Assets` appears.
- **Roots.** Confirm the generated roots. Snapshot `artifacts/assets/open.aria.txt` and screenshot `artifacts/assets/open.png`. The snapshot contains `tab "Assets"` with `selected=true`, `heading "Assets"`, and the button `src folder`. It does not contain `public folder`. At this breadcrumb, New folder is disabled; its accessible name is `Open public/ or src/ first`. Do not click Upload assets.
- **Enter src.** Open the `src` root. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "src folder"`. Snapshot `artifacts/assets/src.aria.txt` and screenshot `artifacts/assets/src.png`. The breadcrumb shows `src`. The button `New folder` is enabled. Upload assets is present; do not click it.
- **New folder.** Choose New folder. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "New folder"`. There is no dialog. A textbox named `New folder name` appears. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "New folder name" --value "verify-assets"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. The directory `.run/site/src/verify-assets` exists. Snapshot `artifacts/assets/folder.aria.txt` and screenshot `artifacts/assets/folder.png`. Prefer that directory path as proof. Empty folders under `src` may not reappear as a `verify-assets folder` row after refresh.

## Gotchas

- The Assets control is a `tab`, not a `button`. The heading inside the panel is also named `Assets`. `click` targets `role tab`.
- Folder rows use accessible names like `src folder`, not bare `src`.
- At the Assets breadcrumb root, New folder and Upload assets are disabled and both may be named `Open public/ or src/ first`. Enter `src` before New folder.
- The new-folder field’s accessible name is `New folder name`. Commit with Enter. This is not Pages’ instant `new-folder` create.
- Upload assets opens a native file dialog. Name that control and stop before clicking it.
- Empty directories under `src` can vanish from the media-only list after mkdir. Disk proof under `.run/site/src/verify-assets` is required.
- Clicking the selected Assets tab again collapses the panel. Do not click it a second time before the first snapshot.
- The letter `J` does nothing useful while a text field is focused. Do not count that keypress as this feature.
