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

- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The canvas toolbar is showing.

- **Before.** Read `.cursor/skills/verify-atomcrafter/.run/site/.atomcrafter/breakpoints.json` if `open` created it. Record the bytes.
- **Manage.** Choose the gear. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Manage breakpoints"`. A dialog named `Manage breakpoints` opens. The visible title is Breakpoints.
- **Neighbors.** Confirm the toolbar controls. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/breakpoints/toolbar.aria.txt`. The tree contains buttons named `Manage breakpoints`, `Guides`, and `Interaction`, and a dialog named `Manage breakpoints`.
- **Unchanged file.** Read the JSON again. The gear click does not change it.
- **Proof.** Capture the open manager. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/breakpoints/manager.png`. The picture shows the manager and the toolbar.

## Gotchas

- These buttons are on the canvas toolbar. They are absent on the welcome screen. Run `open` first.
- Guides and Interaction are buttons with those exact names. Do not address them by the icon alone.
- Opening the project creates `.atomcrafter/breakpoints.json` when the file is missing. Opening the gear does not write it. Editing a row does. This journey must not edit a row.
