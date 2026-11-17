# Code dock

The Code dock shows the open page source in a bottom dock. The rail trigger sits above Tours and Keyboard Shortcuts. The dock is closed when the editor first opens.

## Sub-features

- `code-dock-open` opens the dock from Show Code.
- `code-dock-close` closes the dock from Hide Code.

## How to get to it (user POV)

- Run `open`, then choose Show Code on the manager rail. That rail is on the right. The control’s accessible name is `Show Code` when closed and `Hide Code` when open.
- With a project open, press `Cmd+Shift+J` on macOS or `Ctrl+Shift+J` on Windows and Linux. The registry binding is `CmdOrCtrl+Shift+J`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until the Navigator tree is present, and until `Installing dependencies` is gone.
- If `Dismiss tour` is present, click it before opening the dock.
- The Code dock is closed. The rail shows `Show Code`.

- **Open.** Choose Show Code. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Show Code"`. The rail control becomes `Hide Code`. The dock bar shows the text `Code` and a button named `Full Screen`.
- **Open proof.** Snapshot `artifacts/code-dock/open.aria.txt` and screenshot `artifacts/code-dock/open.png`. The snapshot contains at least two buttons named `Hide Code` (rail and dock bar), the button `Full Screen`, and the static text `Code`. It does not contain `Show Code`. Do not require a named textbox for the editor; CodeMirror has no stable accessible name in this slice.
- **Close.** Choose Hide Code on the rail. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Hide Code" --index 1`. The dock closes.
- **Close proof.** Snapshot `artifacts/code-dock/closed.aria.txt` and screenshot `artifacts/code-dock/closed.png`. The snapshot contains one button named `Show Code` and does not contain `Hide Code` or `Full Screen`.

## Gotchas

- Show Code and Hide Code are `button`s, not tabs. The dock title `Code` is static text, not a heading.
- When the dock is open there are two `Hide Code` buttons. Prefer `--index 1` for the rail. Index `2` is the dock-bar chevron.
- Opening Terminal closes the Code dock. Do not click Show Terminal during this journey.
- Apply appears only after an edit. Do not require Apply in this open/close slice.
- Do not attempt to `fill` the CodeMirror host; it lacks a stable aria-label from the dock.
- Fresh user-data can show Getting Started. Dismiss with `Dismiss tour` when that button is present.
- The shortcut is `CmdOrCtrl+Shift+J`. Do not count that keypress as this feature while a text field is focused.
