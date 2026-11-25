# IDE mode

IDE mode replaces the visual canvas with the file tree and the code editor. The title-bar control is the Editor mode radio group. Visual is selected after `open`.

## Sub-features

- `ide-enter` switches to Code from the title bar.
- `ide-leave` switches back to Visual.

## How to get to it (user POV)

- Run `open`. The title bar has a radio group named `Editor mode`, with `Visual` and `Code`.
- Choose `Code` to enter IDE mode. Choose `Visual` to leave it.

## Driving it with control-atomcrafter

Preconditions:

- `open` has finished and `doctor` reports `editorButton: true`.
- The code dock is clean. A dirty dock asks before leaving Visual. This journey does not dirty the dock.

- **Enter.** Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role radio --name "Code"`. Snapshot `artifacts/code-dock/leave-prompt.aria.txt`. `radio "Code"` is checked. The file tree is showing. `doctor` reports `editorButton: false` because the Keyboard Shortcuts button is not mounted.
- **Leave.** Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role radio --name "Visual"`. Snapshot `artifacts/code-dock/back-visual.aria.txt`. `radio "Visual"` is checked. `doctor` reports `editorButton: true`.

## Gotchas

- `editorButton` means the visual editor, not IDE mode. A false value here is the IDE shell.
- Do not enter Code while the code dock shows `Code •`. That path asks `Apply code dock edits?`. This CLI has not produced that dirty dock.
