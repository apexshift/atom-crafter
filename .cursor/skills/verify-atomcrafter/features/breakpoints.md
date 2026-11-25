# Breakpoints

Breakpoints are the width controls on the canvas toolbar. The buttons are Desktop, Tablet portrait, Mobile landscape, Mobile portrait, and All Breakpoints. Manage breakpoints opens the editor for the project's breakpoint list. Guides and Interaction sit beside that row and are not breakpoint actions.

## Sub-features

- `breakpoints-presets` pins the frame from Desktop, Tablet portrait, Mobile landscape, or Mobile portrait.
- `breakpoints-all` shows every breakpoint side by side.
- `breakpoints-manage` opens the manager from the gear button.

## How to get to it (user POV)

- Open a project.
- On the canvas toolbar, choose Desktop, Tablet portrait, Mobile landscape, Mobile portrait, or All Breakpoints.
- The gear's accessible name is Manage breakpoints. Guides and Interaction are on that same toolbar. Do not click Guides.

## Driving it with control-atomcrafter

Preconditions:

- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The canvas toolbar is showing.

- **Before.** Read `.cursor/skills/verify-atomcrafter/.run/site/.atomcrafter/breakpoints.json` if `open` created it. Record the bytes.
- **Tablet.** Choose Tablet portrait. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Tablet portrait"`, then snapshot `artifacts/breakpoints/tablet.aria.txt`. `textbox "Width"` shows `991`. The JSON bytes are unchanged.
- **All.** Choose All Breakpoints. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "All Breakpoints"`, then snapshot `artifacts/breakpoints/all.aria.txt` and screenshot `artifacts/breakpoints/all.png`. Width, Height, Zoom, and Lock width are gone. Interaction is disabled. The text `Viewing All · Editing Desktop` is present. Iframes are named `Desktop preview`, `Tablet portrait preview`, `Mobile landscape preview`, and `Mobile portrait preview`. A button named `Fit` is present.
- **Manage.** Choose the gear. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Manage breakpoints"`. A dialog named `Manage breakpoints` opens. The visible title is Breakpoints. Snapshot `artifacts/breakpoints/manager.aria.txt` and screenshot `artifacts/breakpoints/manager.png`. `textbox "Width for Tablet portrait"` shows `991`. Press Escape. The dialog closes. The JSON bytes are unchanged.

## Gotchas

- These buttons are on the canvas toolbar. They are absent on the welcome screen. Run `open` first.
- Guides and Interaction are buttons with those exact names. Do not address them by the icon alone.
- Opening the project creates `.atomcrafter/breakpoints.json` when the file is missing. Opening the gear does not write it. Editing a row does. This journey must not edit a row.
