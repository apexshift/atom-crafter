# Start a project

Start a project lets a person open the list of starters from the welcome screen. The list names Atom Design System, Start from Lumos, WordPress Headless, and Empty Astro.

## Sub-features

- `start-open` opens the starter menu from the chevron beside Atom Design System.
- `start-items` lists the four starters.
- `start-current` is the Atom Design System row in that menu. The button is marked current in the markup. The accessibility snapshot does not report that mark.

## How to get to it (user POV)

- On the welcome screen, choose the chevron beside Atom Design System. Its accessible name is Other ways to start.

## Driving it with control-atomcrafter

Preconditions:

- `doctor` reports `ok: true` and `welcomeButton: true`.
- The starter menu is closed.

- **Open the menu.** Choose the chevron. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Other ways to start"`. A menu named `Start a project` appears.
- **Items.** Read the menu. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/start-menu/menu.aria.txt`. The tree contains a `menu` named `Start a project` and menuitems named `Atom Design System`, `Start from Lumos`, `WordPress Headless`, and `Empty Astro`.
- **Current item.** Do not require a current property in the snapshot. A run on 25 Nov 2026 captured the four menuitems and no `current` property. `aria-current` is on the Atom Design System menuitem, not on the chevron.
- **Proof.** Capture the open menu. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/start-menu/menu.png`. The picture shows the four starter names.

## Gotchas

- Choosing any menuitem, or the Atom Design System face button, opens a native folder dialog. Stop after the menu is visible.
- The chevron's accessible name is `Other ways to start`, not the glyph on the button.
- Opening this menu does not open the Open a project menu. That chevron is a different button.
- Escape does not close this menu. Click `Other ways to start` again to close it.
