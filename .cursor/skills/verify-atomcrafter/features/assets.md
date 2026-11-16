# Assets

Assets browses the open project’s `public/` and `src/` roots, enters folders, and can create a folder. The disposable site starts with both roots and one placeholder PNG in each: `public/verify-public.png` and `src/assets/verify-src.png`. The panel is closed when the editor first opens. Navigator is the selected tab.

## Sub-features

- `assets-open` shows the Assets panel from its rail tab.
- `assets-roots` shows the `public` and `src` roots for the generated site.
- `assets-enter-public` opens `public` and shows `verify-public.png`.
- `assets-enter-src` opens `src` and shows the `assets` folder.
- `assets-enter-assets` opens `src/assets` and shows `verify-src.png`.
- `assets-crumb-root` returns to the roots listing from the breadcrumb.
- `assets-new-folder` creates `verify-assets` under `src`.
- `assets-delete` deletes `public/verify-public.png` from the Options menu.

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
- The disposable site includes `.run/site/public/verify-public.png` and `.run/site/src/assets/verify-src.png`.

- **Open.** Choose the Assets tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Assets"`. The tab is selected and a heading `Assets` appears.
- **Roots.** Confirm the generated roots. Snapshot `artifacts/assets/open.aria.txt` and screenshot `artifacts/assets/open.png`. The snapshot contains `tab "Assets"` with `selected=true`, `heading "Assets"`, the button `public folder`, and the button `src folder`. At this breadcrumb, New folder is disabled; its accessible name is `Open public/ or src/ first`. Do not click Upload assets.
- **Enter public.** Open the `public` root. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "public folder"`. Snapshot `artifacts/assets/public.aria.txt` and screenshot `artifacts/assets/public.png`. The breadcrumb shows `public`. The snapshot contains the text `verify-public.png` or the button `Options for verify-public.png`. File tiles have no useful role name; do not invent one.
- **Crumb root.** Return to the roots listing. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Assets"`. Target `role button`, not `role tab`. Snapshot `artifacts/assets/crumb-root.aria.txt`. The buttons `public folder` and `src folder` are back. New folder is again named `Open public/ or src/ first`.
- **Enter src.** Open the `src` root. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "src folder"`. Snapshot `artifacts/assets/src.aria.txt` and screenshot `artifacts/assets/src.png`. The breadcrumb shows `src`. The button `assets folder` is present. `pages` and `styles` do not appear as asset folders. The button `New folder` is enabled. Upload assets is present; do not click it.
- **Enter assets.** Open `src/assets`. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "assets folder"`. Snapshot `artifacts/assets/src-assets.aria.txt` and screenshot `artifacts/assets/src-assets.png`. The snapshot contains the text `verify-src.png` or the button `Options for verify-src.png`.
- **New folder.** Return to `src` with the breadcrumb button `src`, or reopen Assets and enter `src` again. Choose New folder. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "New folder"`. There is no dialog. A textbox named `New folder name` appears. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "New folder name" --value "verify-assets"`, then `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key Enter`. The directory `.run/site/src/verify-assets` exists. Snapshot `artifacts/assets/folder.aria.txt` and screenshot `artifacts/assets/folder.png`. Prefer that directory path as proof. Empty folders under `src` may not reappear as a `verify-assets folder` row after refresh.
- **Delete.** Run this last among Assets steps that need `verify-public.png`. Return to `public` (crumb button `Assets`, then `public folder`, or reopen Assets and enter `public`). Click Options with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Options for verify-public.png"`. Choose Delete with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role menuitem --name "Delete"`. An alertdialog titled `Delete verify-public.png?` appears. Confirm with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Delete"`. Snapshot `artifacts/assets/delete.aria.txt` and screenshot `artifacts/assets/delete.png`. The file `.run/site/public/verify-public.png` is gone. The file `.run/site/src/assets/verify-src.png` still exists. Do not delete `verify-src.png`.

## Gotchas

- The Assets control is a `tab`, not a `button`. The heading inside the panel is also named `Assets`. The breadcrumb root control is a `button` named `Assets`. `click` for the rail targets `role tab`; crumb-root targets `role button`. Re-clicking the selected tab collapses the panel.
- Folder rows use accessible names like `public folder`, `src folder`, and `assets folder`, not bare names.
- At the Assets breadcrumb root, New folder and Upload assets are disabled and both may be named `Open public/ or src/ first`. Enter a root before New folder.
- The new-folder field’s accessible name is `New folder name`. Commit with Enter. This is not Pages’ instant `new-folder` create.
- Upload assets opens a native file dialog. Name that control and stop before clicking it.
- Under `src`, the list is media-only. `pages` and `styles` stay off the list. Empty directories under `src` can vanish after mkdir. Disk proof under `.run/site/src/verify-assets` is required for New folder.
- File tiles are not named buttons. Prove a file with its filename text or `Options for <filename>`.
- Delete uses the Options menu, then a menuitem named `Delete`, then a dialog button also named `Delete`. The dialog moves the file to the Bin; prove absence under `.run/site`, not permanent unlink. Run Delete after browse proofs that need `verify-public.png`. Keep `verify-src.png`.
- The letter `J` does nothing useful while a text field is focused. Do not count that keypress as this feature.
