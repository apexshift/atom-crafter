# Terminal

Terminal is a bottom dock opened from Show Terminal on the manager rail. It is closed when the editor first opens.

## Sub-features

- `terminal-open` shows the terminal dock.
- `terminal-close` hides it again.

## How to get to it (user POV)

- Run `open`, then choose Show Terminal on the manager rail. That rail is on the left. The button’s accessible name is `Show Terminal` when the dock is closed and `Hide Terminal` when it is open.
- With a project open, press `Cmd+J` or `Ctrl+J`, or Ctrl and the backtick key. The registry bindings are `CmdOrCtrl+J` and Ctrl plus the backtick key.

## Driving it with control-atomcrafter

Preconditions:

- `open` has finished and `doctor` reports `editorButton: true`.
- The rail button is `Show Terminal`.

- **Open.** Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Show Terminal"`. Snapshot `artifacts/terminal/open.aria.txt` and screenshot `artifacts/terminal/open.png`. The tree contains `button "New terminal"`, `textbox "Terminal input"`, and `button "Hide Terminal"`.
- **Close.** Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Hide Terminal" --index 1`. The rail button is `Show Terminal`.

## Gotchas

- An open dock leaves two controls named `Hide Terminal`. `--index 1` is the rail button. A click without an index stops.
- Show Terminal closes the Code dock. Do not leave the terminal open.
