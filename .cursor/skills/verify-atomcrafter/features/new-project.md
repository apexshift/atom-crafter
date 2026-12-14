# New project

A project made by the Empty Astro starter starts layered. The layout's global style block opens with the layer order line. `ac.reset` holds one rule, `[hidden] { display: none !important; }`, and the starter rules sit inside `ac.shared`. Project meta holds `cssLayers: 1`. An element with `hidden` stays hidden when its element class sets `display: flex`.

## Sub-features

- `new-project-layers` shows the order line, `ac.reset`, and `ac.shared` in `src/layouts/BaseLayout.astro`, and `cssLayers: 1` in `.atomcrafter/project.json`.
- `new-project-stylesheet` creates `src/styles/styles.css` from Create a stylesheet, although a new project has no `src/styles` folder.
- `new-project-hidden-wins` hides an element whose element class sets `display: flex`.

## How to get to it (user POV)

- On the welcome screen, choose Other ways to start, then Empty Astro. That opens a native folder dialog, so the CLI uses `open --scaffold` instead. It runs the same scaffolder.

## Driving it with control-atomcrafter

Preconditions:

- A fresh `launch`. `open --scaffold` deletes `.run/site`, so do not run it while a project is open.
- Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open --scaffold`. Snapshot until `Installing dependencies` is gone. Click `Dismiss tour`.

- **Layers on disk.** `.run/site/.atomcrafter/project.json` has `"cssLayers": 1` and `"starter": "empty-astro"`. The `<style is:global>` block in `.run/site/src/layouts/BaseLayout.astro` starts with `@layer ac.reset, ac.framework, ac.theme, ac.shared;`, then `@layer ac.reset {` with only the `[hidden]` rule, then `@layer ac.shared {` with the `*` and `body` rules.
- **An element to style.** The starter page holds only components. Add `<section><p>Card one</p><p>Card two</p></section>` as the first child of `<BaseLayout title="Home">` in `.run/site/src/pages/index.astro` and wait five seconds. Do not click the Structure tab, because it is already selected and a second click collapses it. `BaseLayout` is a root, so it is already open. Click the `section` row, then the tab `Show Style Panel`. Read its `treeitem` name from a snapshot.
- **Create a stylesheet.** The panel says the page has no stylesheet and no style block (#1401). Click `Create a stylesheet`. `.run/site/src/styles/styles.css` exists and the page frontmatter imports it.
- **Flex.** Click `Expand Layout`, then the radio `Flex`. The page has `<section class="ace-xxxxxxxx">`, and `src/styles/elements.css` has `.ace-xxxxxxxx { display: flex; }`. The two cards sit side by side.
- **Hide.** Click the tab `Show Settings Panel`, then `Add attribute`. Fill the textbox `data-attribute` with `hidden` and press Enter. The page has `<section class="ace-xxxxxxxx" hidden>`. The section is gone from the canvas, and the Structure row shows the hidden icon. Screenshot `artifacts/new-project-layers/3-hidden.png`.
- **Computed proof.** The CLI cannot read the canvas, so connect to the `http://127.0.0.1:4321` target on port 9223 and evaluate `getComputedStyle(section).display`. It is `none`, and the height is 0. As a control, delete the `ac.reset` layer rule from `document.styleSheets` in that target. The same section reads `display: flex` and shows again.

## Gotchas

- Do not prove the control by editing `BaseLayout.astro` on disk. Vite's client style module for the layout kept the old CSS after an outside edit, even after Reload Preview, while the server HTML was fresh.
- The Settings `class` field is empty for an element whose only class is its element class. Read the page file for the class.
- Before Create a stylesheet, Style offers no sections, so `Expand Layout` is absent.
