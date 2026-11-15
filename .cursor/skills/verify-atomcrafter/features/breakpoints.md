# Breakpoints

Breakpoints are the width controls on the canvas toolbar. Manage breakpoints opens the editor for the project's breakpoint list. Guides and Interaction sit on that same toolbar.

## Sub-features

- `breakpoints-manage` opens the manager from the gear button.
- `breakpoints-guides` shows the Guides button.
- `breakpoints-interaction` shows the Interaction button.

## How to get to it (user POV)

- Open a project.
- On the canvas toolbar, choose the gear whose accessible name is Manage breakpoints.
- The Guides and Interaction buttons are on that toolbar.

## Driving it with control-atomcrafter

Preconditions:

- `doctor` reports `ok: true`.
- A disposable Astro project is open and the canvas toolbar is showing.

This seed does not meet the second precondition. `launch` stops on the welcome screen and provides no fixture project. Stop and report `breakpoints-manage` as failed. The unmet precondition is an open project with a canvas. Do not open a recent project from the developer's machine to make this pass.

When a disposable project is open, the commands are:

- **Manage.** Choose the gear. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Manage breakpoints"`. The breakpoint manager popover opens.
- **Neighbors.** Confirm the toolbar controls. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/breakpoints/toolbar.aria.txt`. The tree contains buttons named `Manage breakpoints`, `Guides`, and `Interaction`.
- **Proof.** Capture the open manager. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/breakpoints/manager.png`. The picture shows the manager and the toolbar.

## Gotchas

- These buttons are rendered by the canvas toolbar in `PreviewPane`. They are absent on the welcome screen.
- Guides and Interaction are real buttons with those exact aria-labels. Do not address them by the icon alone.
- Changing breakpoints writes `.atomcrafter/breakpoints.json` in the open project. This failed-closed journey must not write that file. A future run that opens the manager and edits a row has to read the file back and then restore it.
