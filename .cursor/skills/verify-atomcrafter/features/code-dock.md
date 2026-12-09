# Code dock

The Code dock shows the open page source in a bottom dock. The rail trigger sits above Tours and Keyboard Shortcuts. The dock is closed when the editor first opens.

## Sub-features

- `code-dock-open` opens the dock from Show Code.
- `code-dock-close` closes the dock from Hide Code.
- `code-dock-leave` asks before an unapplied edit is left behind.

## How to get to it (user POV)

- Run `open`, then choose Show Code on the manager rail. That rail is on the left. The control’s accessible name is `Show Code` when closed and `Hide Code` when open.
- With a project open, press `Cmd+Shift+J` on macOS or `Ctrl+Shift+J` on Windows and Linux. The registry binding is `CmdOrCtrl+Shift+J`.
- With the dock showing `Code •`, choose the `Code` radio in the title bar `Editor mode` group. Switching to another page asks the same question. This recipe drives the radio.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until the Structure tree is present, and until `Installing dependencies` is gone.
- If `Dismiss tour` is present, click it before opening the dock.
- The Code dock is closed. The rail shows `Show Code`.

- **Open.** Choose Show Code. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Show Code"`. The rail control becomes `Hide Code`. The dock bar shows the text `Code` and a button named `Full Screen`.
- **Open proof.** Snapshot `artifacts/code-dock/open.aria.txt` and screenshot `artifacts/code-dock/open.png`. The snapshot contains at least two buttons named `Hide Code` (rail and dock bar), the button `Full Screen`, and the static text `Code`. It does not contain `Show Code`. The editor is a textbox with an empty name. Do not require a named textbox in this proof.
- **Close.** Choose Hide Code on the rail. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Hide Code" --index 1`. The dock closes.
- **Close proof.** Snapshot `artifacts/code-dock/closed.aria.txt` and screenshot `artifacts/code-dock/closed.png`. The rail button is `Show Code`. The dock stays mounted, so `Hide Code` and `Full Screen` can remain in the tree.
- **Dirty.** Open the dock again with Show Code. Click the dock editor, which is an unnamed textbox. The Style panel's read-only CSS output is also an unnamed textbox, including when nothing is selected. After `open` a node is already selected, so count the unnamed textboxes and use the dock's index. That index is `2` while the CSS output is first: run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role textbox --name "" --index 2`. Then run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "x"`. The dock bar text becomes `Code •` and a button named `Apply` appears. Snapshot `artifacts/code-dock/dirty.aria.txt`.
- **Leave prompt.** With the dock dirty, run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role radio --name "Code"`. An `alertdialog "Apply code dock edits?"` opens with the buttons `Cancel`, `Discard`, and `Apply`. Snapshot `artifacts/code-dock/leave-prompt.aria.txt` and screenshot `artifacts/code-dock/leave-prompt.png`. Click `Cancel`. The dialog closes, `radio "Visual"` stays checked, and the dock still shows `Code •`. Choose `Code` again and click `Discard`. IDE mode opens and `.run/site/src/pages/index.astro` is unchanged. Return with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role radio --name "Visual"`.
- **IDE without a dirty dock.** Choosing the `Code` radio with a clean dock enters IDE mode with no prompt. `radio "Code"` is checked and the Keyboard Shortcuts button is gone, so `doctor` reports `editorButton: false`. Return with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role radio --name "Visual"`. `editorButton` is true again. Entering IDE mode closes the Code dock, so the rail shows `Show Code` afterwards.

## Gotchas

- Show Code and Hide Code are `button`s, not tabs. The dock title `Code` is static text, not a heading.
- When the dock is open there are two `Hide Code` buttons. Prefer `--index 1` for the rail. Index `2` is the dock-bar chevron.
- Opening Terminal closes the Code dock. Do not click Show Terminal during this journey.
- Apply appears only after an edit. Do not require Apply in the open or close proof. A clean open shows the static text `Code`.
- Do not `fill` the dock textbox. Click it and use `press`. A click on the wrong unnamed textbox leaves focus where it was, and the key goes nowhere. Count the unnamed textboxes in a snapshot before you pick an index.
- When the leave dialog is open there are two buttons named `Apply` (the dock bar and the dialog). `Cancel` and `Discard` are unique. This recipe uses `Cancel`.
- Fresh user-data can show Getting Started. Dismiss with `Dismiss tour` when that button is present.
- The shortcut is `CmdOrCtrl+Shift+J`. Do not count that keypress as this feature while a text field is focused.
