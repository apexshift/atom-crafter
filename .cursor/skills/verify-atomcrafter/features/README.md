# Atom Crafter verification map

This directory is the maintained source for verifying the user-facing behavior of Atom Crafter. Read the index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch with `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs launch` from the repo root.
- The launch uses Vite at `http://localhost:5174`, debug port `9223`, and a private user-data directory under `.cursor/skills/verify-atomcrafter/.run/user-data`. The developer's own `pnpm dev` stays on 5173 and 9222.
- That directory starts empty, so the window opens on the welcome screen and the Recent projects strip is absent.
- Run `doctor` and require `ok: true`, `viteUrl` of `http://localhost:5174`, and `userData` ending in `.run/user-data`.
- Welcome, the starter menu, and Open from GitHub start from that welcome screen. `welcomeButton` is true.
- Structure, Style, Settings, Keyboard shortcuts, breakpoints, Pages, Components, Assets, Variables, Layouts, Tours, and the Code dock start after `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open`. That command writes `.run/site`, reloads, and opens it. `editorButton` is then true. The Structure tab and the Show Style Panel tab are already selected. The Pages tab, the Components tab, the Assets tab, the Variables tab, the Layouts tab, the Tours tab, and the Show Settings Panel tab are not. The Code dock is closed (`Show Code`). Getting Started does not start on the welcome screen. It starts after `open`, once a page is open, and the first step anchors on the canvas. A fresh profile shows a `Dismiss tour` button. Click it before driving other editor journeys. Dismiss does not mark the tour complete, so the Tours row does not begin with `✓`.
- Never drive an Atom Crafter window that this verification run did not start. Never open a project outside `.run/site`.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer the accessibility role and name over a CSS selector or a coordinate.
- Treat every command as literal. Keep quoted names and the ellipsis character in `Open Project…`.
- Run window actions through `control-atomcrafter browser`.
- Restore nothing on the welcome screen. Welcome journeys do not write project files. Editor features that name a path under `.run/site` may write there; use that path as proof.
- Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof includes an accessibility snapshot and a screenshot. The snapshot's first lines are the window title `AtomCrafter` and the Vite URL.
- A native folder dialog is not a verification step. Report the in-app control that would open it, and stop before the dialog.
- Record the feature id and the entry point with every artifact, in the artifact path.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control-atomcrafter` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Welcome](./welcome.md) covers the empty-window home screen and its two face actions.
- [Start a project](./start-menu.md) covers the menu of starters behind Atom Design System.
- [New project](./new-project.md) covers a project made by `open --scaffold`: its layered layout, `cssLayers` meta, Create a stylesheet without a styles folder, and a hidden element whose element class sets `display: flex`.
- [Layer upgrade](./layer-upgrade.md) covers the cascade layer upgrade for an unlayered project: the banner, the ticked file checklist, apply with a file unticked, one-step Undo, and Never ask.
- [Open a project](./open-menu.md) covers the menu behind Open Project, including Open from GitHub.
- [Structure](./structure.md) covers the page tree that is already open after `open`.
- [Style](./style.md) covers the inspector that is already open after `open`, on the right of the canvas, including a class, flex sizing, position, display, padding, width, background color, border radius, opacity, a property, a deselected class chip, `:hover`, `::before`, `::after`, a custom property, a tablet color written into `src/styles/verify.css`, markup class suggestions in Add a selector, a nested selector, renaming a class from its chip with a preview, one Undo history row for a value burst, and the variable chooser.
- [Settings](./settings.md) covers the Show Settings Panel tab after `open`, including Layer label, class, attribute add, attribute delete, and Tag rename writes into the page file.
- [Pages](./pages.md) covers the Pages tab after `open`, including a new page and a new folder.
- [Components](./components.md) covers the Components tab after `open`, including an empty library, a new blank component file, and search.
- [Assets](./assets.md) covers the Assets tab after `open`, including both asset roots, seeded placeholder images, breadcrumb return, a new folder under `src`, and deleting a public asset.
- [Variables](./variables.md) covers the Variables tab after `open`, including the seeded `--verify-ink` custom property, sheet search, Escape cancel of a draft, an edit, New variable, and closing the sheet.
- [Layouts](./layouts.md) covers the Layouts tab after `open`, including the seeded `Verify Layout` and search.
- [Tours](./tours.md) covers the Tours footer tab after `open`, including dismiss of Getting Started and the tour list.
- [Code dock](./code-dock.md) covers Show Code / Hide Code after `open`, and the prompt before a dirty dock is left for IDE mode.
- [Keyboard shortcuts](./shortcuts.md) covers the shortcuts panel after `open`.
- [Breakpoints](./breakpoints.md) covers the canvas breakpoint controls after `open`.
- [CMS](./cms.md) covers the CMS tab after `open`. The seed site has no JSON data, content collections, or WordPress sources.
- [Data Sources](./data-sources.md) covers the Data Sources tab after `open`. The seed site has none.
- [History](./history.md) covers the History tab after `open`.
- [Terminal](./terminal.md) covers Show Terminal after `open`.
- [IDE mode](./ide-mode.md) covers the title-bar Code radio after `open`.
