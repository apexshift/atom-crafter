# Keyboard shortcuts

Keyboard shortcuts lists the commands the editor offers in a dialog, with a filter. The dialog is part of the editor shell. The welcome screen does not have it.

## Sub-features

- `shortcuts-open` opens the dialog from the Keyboard Shortcuts button.
- `shortcuts-filter` narrows the list from the Filter shortcuts field.
- `shortcuts-close` dismisses the dialog with Escape.
- `shortcuts-rename-label` lists Rename Label under Structure, bound to F2.

## How to get to it (user POV)

- Run `open`, then choose the Keyboard Shortcuts button at the foot of the manager rail. That rail is on the left.
- With a project open, press Cmd+/ on macOS or Ctrl+/ on Windows and Linux. The registry binding is `CmdOrCtrl+/`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The shortcuts dialog is closed.

- **Button.** Choose Keyboard Shortcuts. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Keyboard Shortcuts"`. A dialog named `Keyboard Shortcuts` appears.
- **Filter.** Type into the filter. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Filter shortcuts" --value "Undo"`. The list still shows Undo and Redo. Redo stays because its description contains the word undone.
- **Rename Label.** Clear the filter and fill it with `Rename Label`. The Structure group lists Rename Label with F2.
- **Proof.** While the filtered dialog is open, run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/shortcuts/filtered.aria.txt` and `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/shortcuts/filtered.png`.
- **Close.** Press Escape. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "Escape"`. Snapshot `artifacts/shortcuts/closed.aria.txt`. The dialog named `Keyboard Shortcuts` is gone.

## Gotchas

- The button and the dialog share the accessible name `Keyboard Shortcuts`. `click` targets `role button`. The dialog's role is `dialog`.
- The welcome screen has no Keyboard Shortcuts button. Run `open` before this journey. A click that finds zero buttons means the editor did not open.
- Cmd+/ is delivered by the editor shortcut listener, including on the welcome screen. The dialog is not mounted there, but the open flag stays set, so the dialog can already be open on the next project open. Do not count a welcome-screen keypress as this feature's proof.
