# Layer upgrade

A project with no cascade layers is offered a one-time upgrade. A banner names it on open. The dialog lists every file it would change, all ticked. Applying wraps each ticked file's rules in `ac.shared` after the layer order line and writes `cssLayers: 1` to project meta, as one undo row. An unticked file is not touched. Never ask writes `cssLayers: "declined"`.

## Sub-features

- `layer-upgrade-banner` shows the region `Cascade layers upgrade` with `Upgrade styles…`, `Not now` and `Don't upgrade`.
- `layer-upgrade-apply` applies with one file unticked and leaves that file byte for byte.
- `layer-upgrade-undo` restores every file and the meta in one Undo.
- `layer-upgrade-decline` writes the declined marker from the Data Sources button.

## How to get to it (user POV)

- Open a project whose stylesheets have no layer order line. The banner sits under the titlebar.
- The Data Sources panel has `Upgrade styles to cascade layers…` under its source list.

## Driving it with control-atomcrafter

Preconditions:

- `launch`, then `open`. The seed site's `src/styles/verify.css` is unlayered, so the banner shows.
- `open` rewrites `.run/site`, so add fixture files after it. Write `src/styles/extra.css` with `.card { padding: 8px; }` and `src/pages/about.astro` that imports it and has a scoped `<style>` with `.title { color: rebeccapurple; }`. The dialog plans from disk each time it opens, so it picks them up. Copy `.run/site/src` aside to diff later.

- **Banner.** Snapshot. The region `Cascade layers upgrade` is present. Screenshot `artifacts/layer-upgrade/1-banner.png`.
- **Checklist.** Click `Upgrade styles…`. The dialog `Upgrade styles to cascade layers` lists the checkboxes `src/pages/about.astro`, `src/styles/extra.css` and `src/styles/verify.css`, all checked.
- **Untick and apply.** Click the checkbox `src/styles/extra.css`, then `Apply`. `verify.css` starts with `@layer ac.reset, ac.framework, ac.theme, ac.shared;` and its rules sit in `@layer ac.shared {`. The `<style>` in `about.astro` holds the same order line and block. `extra.css` matches the copy. `.atomcrafter/project.json` has `"cssLayers": 1`.
- **Undo.** `Undo history` lists `Upgrade styles to cascade layers`. Press Escape, click `Undo`. `diff -r` of `.run/site/src` against the copy is empty, and `project.json` is gone because the upgrade created it.
- **Decline.** Click the tab `Data Sources`, then `Upgrade styles to cascade layers…`, then `Never ask`. `project.json` has `"cssLayers": "declined"` and `src` is unchanged.

## Gotchas

- `Not now` in the banner or the dialog hides the banner only until the app quits.
- The tour popover stays open over the canvas. It does not block these clicks.
