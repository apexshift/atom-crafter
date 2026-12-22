# Layer upgrade

Opening an existing project whose `cssLayers` is unset shows a dismissible banner. Project settings offers the same upgrade. The checklist lists every project stylesheet, style block, and detected third-party CSS, all ticked. Applying wraps the chosen files as one undo step and records `cssLayers` as `1`. Declining records `declined`. Dismissing does not write `cssLayers`.

## Sub-features

- `layer-upgrade-banner` shows the dismissible banner after `open` on the disposable site, which has no `cssLayers`.
- `layer-upgrade-settings` opens Project settings from the title bar gear and offers Upgrade styles to layers.
- `layer-upgrade-checklist` lists stylesheets, scoped and global style blocks, and third-party CSS, all ticked, with no canvas error overlay.
- `layer-upgrade-apply` wraps ticked files, leaves an unticked file unlayered, writes `cssLayers` as `1`, and records one Undo history row.
- `layer-upgrade-undo` restores files, unsets `cssLayers`, and brings the banner back.
- `layer-upgrade-dismiss` hides the banner without writing `cssLayers`.
- `layer-upgrade-decline` stores `cssLayers` as `declined` and hides the banner.
- `layer-upgrade-already` a layered project keeps files and `project.json` unchanged. Project settings states that and has no Upgrade button.

## How to get to it (user POV)

- Run `open`. The banner sits under the title bar. The title-bar gear is `Project settings`. Both open the checklist.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until `tree "Page structure"` is present, and until `Installing dependencies` is gone. Click `Dismiss tour` if that button is present.
- The disposable site has no `.atomcrafter/project.json` `cssLayers` key.

Seed after `open`, before the checklist, so the canvas has no missing-import overlay:

- Write `src/styles/keep.css` with `.keep { color: green; }`.
- Write `src/styles/design-system.css` with `:root { --ds-ink: #111; }`.
- Write `node_modules/demo-css/package.json` as `{ "name": "demo-css", "style": "index.css" }` and `node_modules/demo-css/index.css` with `body { font-family: sans-serif; }`.
- Append `@import 'demo-css';` to `src/styles/verify.css`.
- Add both `<style>.card { color: blue; }</style>` and `<style is:global>.page { margin: 0; }</style>` to `src/layouts/VerifyLayout.astro`.

- **Banner and settings.** Snapshot until `button "Upgrade styles to layers"` is present. Click `button "Project settings"`. Snapshot `artifacts/layer-upgrade/banner-settings.aria.txt` and screenshot `artifacts/layer-upgrade/banner-settings.png`. The snapshot contains `status` text `This project can use cascade layers`, `button "Upgrade styles to layers"`, `button "Don't upgrade"`, `button "Dismiss layer upgrade"`, and `dialog "Project settings"` with `button "Upgrade styles to layers"`.
- **Dismiss.** Press `Escape` or click `Close` on Project settings. Click `button "Dismiss layer upgrade"`. Snapshot `artifacts/layer-upgrade/dismiss.aria.txt` and screenshot `artifacts/layer-upgrade/dismiss.png`. The snapshot has no banner `Upgrade styles to layers`. `.run/site/.atomcrafter/project.json` either does not exist or has no `cssLayers` key.
- **Checklist.** Click `button "Project settings"`, then `button "Upgrade styles to layers"`. Snapshot `artifacts/layer-upgrade/checklist.aria.txt` and screenshot `artifacts/layer-upgrade/checklist.png`. The snapshot contains checked `src/styles/verify.css`, `src/styles/keep.css`, `src/styles/design-system.css`, `src/layouts/VerifyLayout.astro scoped style 1`, `src/layouts/VerifyLayout.astro global style 2`, and `demo-css in src/styles/verify.css`. The screenshot has no Astro or PostCSS error overlay.
- **Apply with one file unticked.** Click the `src/styles/keep.css` checkbox to clear it. Click `button "Apply upgrade"`. `.run/site/src/styles/verify.css` starts with `@layer ac.reset, ac.framework, ac.theme, ac.shared;` and contains `@layer ac.shared`. `.run/site/src/styles/keep.css` has no `@layer`. `.run/site/src/styles/design-system.css` contains `@layer ac.framework`. `.run/site/src/styles/ac-third-party.css` contains `@import 'demo-css' layer(ac.framework)`. `.run/site/.atomcrafter/project.json` has `"cssLayers": 1`. Click `button "Undo history"`. The menu lists `Upgrade to cascade layers`.
- **Undo.** Click `menuitem "Upgrade to cascade layers"` or the toolbar Undo. The banner returns. `project.json` has no `cssLayers` key. `verify.css` is unlayered again.
- **Already layered.** Apply once more. Click `button "Project settings"`. The dialog says `This project already uses cascade layers` and has no `Upgrade styles to layers` button. Files and `cssLayers` stay `1`.
- **Decline.** This path needs a fresh `open` (or undo the apply and restore an unset `cssLayers`). Click `button "Don't upgrade"`. Snapshot `artifacts/layer-upgrade/declined.aria.txt` and screenshot `artifacts/layer-upgrade/declined.png`. The banner is gone. `.run/site/.atomcrafter/project.json` has `"cssLayers": "declined"`.

## Gotchas

- Do not click `Open Project…`. `open` is the entry that yields an unset `cssLayers`.
- The banner button and the Project settings button share the name `Upgrade styles to layers`. When both are visible, pass `--index`. Closing settings first leaves one.
- `Don't upgrade` is the accessible name; the apostrophe is a straight quote in the snapshot.
- Adding a style block to `src/pages/index.astro` used to fight the open page model. Apply now reloads that page. Extra checklist blocks still go on `VerifyLayout.astro` so the open page is not required for the list.
- `Dismiss tour` can appear on a fresh profile. Dismiss it before the banner snapshot if it covers the banner.
- The upgrade never runs by itself. Opening the project is not Apply.
- A third-party spec must resolve (`node_modules/demo-css`). `@import 'open-props/style'` paints an ENOENT overlay.
