# Welcome

Welcome is the window a person sees before a project is open. It offers two face actions, Open Project… and Atom Design System, and it hides the recent-project strip when there are no recents.

## Sub-features

- `welcome-identity` shows the tagline Visual Builder for Astro and the window title AtomCrafter.
- `welcome-open` shows the Open Project… button.
- `welcome-start` shows the Atom Design System button.
- `welcome-empty` shows no Recent projects strip when the user-data directory has no recents.

## How to get to it (user POV)

- Launch Atom Crafter with no previously opened project.

## Driving it with control-atomcrafter

Preconditions:

- `doctor` reports `ok: true`, `welcomeButton: true`, and `userData` under `.run/user-data`.
- No project has been opened in this window.

- **Identity.** Look at the window. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/welcome/home.aria.txt`. The snapshot title is `AtomCrafter` and the tree contains the text `Visual Builder for Astro`.
- **Open.** Find the open action. The same snapshot contains one `button` named `Open Project…`.
- **Start.** Find the start action. The same snapshot contains one `button` named `Atom Design System`.
- **Empty recents.** Confirm the strip is absent. The snapshot does not contain `Recent projects`.
- **Proof.** Capture the screen that matches the snapshot. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/welcome/home.png`. The picture shows the tagline and both face buttons.

## Gotchas

- The face buttons have no separate aria-label. Their accessible names are the visible strings, including the ellipsis in `Open Project…`.
- Clicking `Open Project…` opens the native folder dialog. Clicking `Atom Design System` opens a different native folder dialog and then an in-app wizard. This journey only checks that the buttons are present.
- A user-data directory that already has recents shows a Recent projects strip. That is a different state. The verification launch deletes and recreates its user-data directory so this journey starts empty.
- `pnpm dev` shares the developer's real user-data directory. Do not use it for this proof.
- Saving a file that Vite is serving reloads the window. Finish the snapshot and the screenshot before editing the repo.
