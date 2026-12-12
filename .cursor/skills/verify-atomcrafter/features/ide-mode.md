# IDE mode

IDE mode replaces the visual canvas with the file tree and the code editor. The title-bar control is the Editor mode radio group. Visual is selected after `open`.

## Sub-features

- `ide-enter` switches to Code from the title bar.
- `ide-leave` switches back to Visual.

## How to get to it (user POV)

- Run `open`. The title bar has a radio group named `Editor mode`, with `Visual` and `Code`.
- Choose `Code` to enter IDE mode. Choose `Visual` to leave it.
- `Cmd+\` on macOS and `Ctrl+\` on Windows and Linux (`CmdOrCtrl+\`) runs the same enter and leave path.

## Driving it with control-atomcrafter

Preconditions:

- `open` has finished and `doctor` reports `editorButton: true`.
- The code dock is clean. A dirty dock asks before leaving Visual. This journey does not dirty the dock.

- **Enter.** Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role radio --name "Code"`. Snapshot `artifacts/ide-mode/enter.aria.txt`. `radio "Code"` is checked. The tree contains `region "IDE"`, `navigation "File tree"`, and `tablist "Open files"` with a selected tab for `index.astro`. The File tree lists `button "public"` and `button "src"`, though the site has no `.git`. A tree that says "No files in this project." fails this step. The Code dock and Terminal are closed. `doctor` reports `editorButton: false` because the Keyboard Shortcuts button is not mounted.
- **Leave.** Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role radio --name "Visual"`. Snapshot `artifacts/ide-mode/leave.aria.txt`. `radio "Visual"` is checked and `button "Keyboard Shortcuts"` is back. `doctor` can still report `editorButton: false` in the same breath as the click. Snapshot first, then `doctor` again. `editorButton` is true once that button is in the tree.

## Gotchas

- `editorButton` is true when the tree contains exactly one button named `Keyboard Shortcuts`. After `open`, choosing Code unmounts that button, so the flag becomes false. The same false value is also the welcome screen, where that rail is absent.
- Do not enter Code while the code dock shows `Code •`. That path asks `Apply code dock edits?` first. The Code dock feature drives that prompt.
- The site that `open` writes has no `.git` and sits inside this repo's ignored `.run/` folder. The File tree lists it from disk, so every file shows with no git status.
