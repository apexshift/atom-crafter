# Layer upgrade

Opening an existing project whose `cssLayers` is unset shows a dismissible banner. Project settings offers the same upgrade. The checklist lists every project stylesheet, style block, and detected third-party CSS, all ticked. Applying wraps the chosen files as one undo step and records `cssLayers` as `1`. Declining records `declined`. Dismissing does not write `cssLayers`.

## Sub-features

- `layer-upgrade-banner` shows the dismissible banner after `open` on the disposable site, which has no `cssLayers`.
- `layer-upgrade-settings` opens Project settings from the title bar gear and offers Upgrade styles to layers.
- `layer-upgrade-checklist` lists stylesheets, style blocks, and third-party CSS, all ticked.
- `layer-upgrade-apply` wraps ticked files, leaves an unticked file unlayered, writes `cssLayers` as `1`, and records one Undo history row.
- `layer-upgrade-dismiss` hides the banner without writing `cssLayers`.
- `layer-upgrade-decline` stores `cssLayers` as `declined` and hides the banner.
- `layer-upgrade-already` applying again on a layered project changes nothing.

## How to get to it (user POV)

- Run `open`. The banner sits under the title bar. The title-bar gear is `Project settings`. Both open the checklist.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until `tree "Page structure"` is present, and until `Installing dependencies` is gone. Click `Dismiss tour` if that button is present.
- The disposable site has no `.atomcrafter/project.json` `cssLayers` key.

- **Banner and settings.** Snapshot until `button "Upgrade styles to layers"` is present. Click `button "Project settings"`. Snapshot `artifacts/layer-upgrade/banner-settings.aria.txt` and screenshot `artifacts/layer-upgrade/banner-settings.png`. The snapshot contains `status` text `This project can use cascade layers`, `button "Upgrade styles to layers"`, `button "Don't upgrade"`, `button "Dismiss layer upgrade"`, and `dialog "Project settings"` with `button "Upgrade styles to layers"`.
- **Dismiss.** Press `Escape` or click `Close` on Project settings. Click `button "Dismiss layer upgrade"`. Snapshot `artifacts/layer-upgrade/dismiss.aria.txt` and screenshot `artifacts/layer-upgrade/dismiss.png`. The snapshot has no `Upgrade styles to layers` on the banner. `.run/site/.atomcrafter/project.json` either does not exist or has no `cssLayers` key.
- **Checklist.** Write `src/styles/keep.css` with `.keep { color: green; }`, append `@import 'open-props/style';` to `src/styles/verify.css`, and add `<style>.card { color: blue; }</style>` to `src/layouts/VerifyLayout.astro`. Click `button "Project settings"`, then `button "Upgrade styles to layers"`. Snapshot `artifacts/layer-upgrade/checklist.aria.txt` and screenshot `artifacts/layer-upgrade/checklist.png`. The snapshot contains checked `src/styles/verify.css`, `src/styles/keep.css`, `src/layouts/VerifyLayout.astro scoped style 1`, and `open-props/style in src/styles/verify.css`.
- **Apply with one file unticked.** Click the `src/styles/keep.css` checkbox to clear it. Click `button "Apply upgrade"`. Snapshot `artifacts/layer-upgrade/applied.aria.txt` and screenshot `artifacts/layer-upgrade/applied.png`. `.run/site/src/styles/verify.css` starts with `@layer ac.reset, ac.framework, ac.theme, ac.shared;` and contains `@layer ac.shared`. `.run/site/src/styles/keep.css` has no `@layer`. `.run/site/.atomcrafter/project.json` has `"cssLayers": 1`. Click `button "Undo history"`. The menu lists `Upgrade to cascade layers`.
- **Already layered.** Click `button "Project settings"`, then `button "Upgrade styles to layers"`, then `button "Apply upgrade"`. `.run/site/src/styles/keep.css` is still unlayered. `cssLayers` stays `1`.
- **Decline.** This path needs a fresh `open` (or undo the apply and restore an unset `cssLayers`). Click `button "Don't upgrade"`. Snapshot `artifacts/layer-upgrade/declined.aria.txt` and screenshot `artifacts/layer-upgrade/declined.png`. The banner is gone. `.run/site/.atomcrafter/project.json` has `"cssLayers": "declined"`.

## Gotchas

- Do not click `Open Project…`. `open` is the entry that yields an unset `cssLayers`.
- The banner button and the Project settings button share the name `Upgrade styles to layers`. When both are visible, pass `--index`. Closing settings first leaves one.
- `Don't upgrade` is the accessible name; the apostrophe is a straight quote in the snapshot.
- Adding a style block to `src/pages/index.astro` fights the open page model. Put the extra block on `VerifyLayout.astro`.
- `Dismiss tour` can appear on a fresh profile. Dismiss it before the banner snapshot if it covers the banner.
- The upgrade never runs by itself. Opening the project is not Apply.
