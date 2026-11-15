# Keyboard shortcuts

Keyboard shortcuts lists every registered command in a dialog, with a filter. The dialog is part of the editor shell. The welcome screen does not have it.

## Sub-features

- `shortcuts-open` opens the dialog from the Keyboard Shortcuts button.
- `shortcuts-filter` narrows the list from the Filter shortcuts field.
- `shortcuts-close` dismisses the dialog with Escape.

## How to get to it (user POV)

- Open a project, then choose the Keyboard Shortcuts button at the foot of the left rail.
- With a project open, press Cmd+/ on macOS or Ctrl+/ on Windows and Linux. The registry binding is `CmdOrCtrl+/`.

## Driving it with control-atomcrafter

Preconditions:

- `doctor` reports `ok: true`.
- A disposable Astro project is open and the editor shell is showing.
- The shortcuts dialog is closed.

This seed does not meet the second precondition. `launch` creates an empty user-data directory and stops on the welcome screen. There is no fixture project. Stop and report `shortcuts-open` as failed. The unmet precondition is an open project. Do not open a project from the developer's real recents to make this pass.

When a disposable project is open, the commands are:

- **Button.** Choose Keyboard Shortcuts. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Keyboard Shortcuts"`. A dialog named `Keyboard Shortcuts` appears.
- **Filter.** Type into the filter. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Filter shortcuts" --value "Undo"`. The list still shows the Undo command and hides commands whose labels do not match.
- **Close.** Press Escape. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "Escape"`. The dialog named `Keyboard Shortcuts` is gone.
- **Proof.** While the filtered dialog is open, run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/shortcuts/filtered.aria.txt` and `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/shortcuts/filtered.png`.

## Gotchas

- The button and the dialog share the accessible name `Keyboard Shortcuts`. `click` targets `role button`. The dialog's role is `dialog`.
- The welcome screen has no Keyboard Shortcuts button. A click that finds zero buttons is this missing project, not a renamed control.
- Cmd+/ is delivered by the editor shortcut listener. It does nothing useful on the welcome screen. Do not count a welcome-screen keypress as this feature.
