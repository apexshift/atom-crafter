# Code dock

The Code dock shows the open page source in a bottom dock. The rail trigger sits above Tours and Keyboard Shortcuts. The dock is closed when the editor first opens.

## Sub-features

- `code-dock-open` opens the dock from Show Code.
- `code-dock-close` closes the dock from Hide Code.
- `code-dock-leave` asks before an unapplied edit is left behind.

## How to get to it (user POV)

- Run `open`, then choose Show Code on the manager rail. That rail is on the right. The control’s accessible name is `Show Code` when closed and `Hide Code` when open.
- With a project open, press `Cmd+Shift+J` on macOS or `Ctrl+Shift+J` on Windows and Linux. The registry binding is `CmdOrCtrl+Shift+J`.
- With the dock showing `Code •`, choose the `Code` radio in the title bar `Editor mode` group. Switching to another page asks the same question. This recipe drives the radio.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until the Navigator tree is present, and until `Installing dependencies` is gone.
- If `Dismiss tour` is present, click it before opening the dock.
- The Code dock is closed. The rail shows `Show Code`.

- **Open.** Choose Show Code. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Show Code"`. The rail control becomes `Hide Code`. The dock bar shows the text `Code` and a button named `Full Screen`.
- **Open proof.** Snapshot `artifacts/code-dock/open.aria.txt` and screenshot `artifacts/code-dock/open.png`. The snapshot contains at least two buttons named `Hide Code` (rail and dock bar), the button `Full Screen`, and the static text `Code`. It does not contain `Show Code`. The editor is a textbox with an empty name. Do not require a named textbox in this proof.
- **Close.** Choose Hide Code on the rail. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Hide Code" --index 1`. The dock closes.
- **Close proof.** Snapshot `artifacts/code-dock/closed.aria.txt` and screenshot `artifacts/code-dock/closed.png`. The rail button is `Show Code`. The dock stays mounted, so `Hide Code` and `Full Screen` can remain in the tree.
- **Dirty.** Click the dock editor. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role textbox --name ""`. It is the only textbox with an empty name. Then run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "x"`. The dock title becomes `Code •` and a button named `Apply` is shown.
- **Ask.** Choose the `Code` radio. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role radio --name "Code"`. An alertdialog named `Apply code dock edits?` appears. Its text is `The code dock has edits that are not applied yet.` The buttons are `Cancel`, `Discard`, and `Apply`. The `Visual` radio stays checked.
- **Ask proof.** Snapshot `artifacts/code-dock/leave-prompt.aria.txt` and screenshot `artifacts/code-dock/leave-prompt.png`.
- **Cancel.** Choose `Cancel`. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Cancel"`. The dialog is gone. `Visual` stays checked. `Code •` stays.
- **Cancel proof.** Snapshot `artifacts/code-dock/leave-cancel.aria.txt` and screenshot `artifacts/code-dock/leave-cancel.png`.

## Gotchas

- Show Code and Hide Code are `button`s, not tabs. The dock title `Code` is static text, not a heading.
- When the dock is open there are two `Hide Code` buttons. Prefer `--index 1` for the rail. Index `2` is the dock-bar chevron.
- Opening Terminal closes the Code dock. Do not click Show Terminal during this journey.
- Apply appears only after an edit. Do not require Apply in the open or close proof. A clean open shows the static text `Code`.
- Do not `fill` the dock textbox. The command reports success and does not mark the dock dirty. Click it, then press a key.
- When the leave dialog is open there are two buttons named `Apply` (the dock bar and the dialog). `Cancel` and `Discard` are unique. This recipe uses `Cancel`.
- Fresh user-data can show Getting Started. Dismiss with `Dismiss tour` when that button is present.
- The shortcut is `CmdOrCtrl+Shift+J`. Do not count that keypress as this feature while a text field is focused.
