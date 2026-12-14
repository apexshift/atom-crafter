# electron-main/project/

This directory owns the open project as a folder. It creates a site, installs dependencies, scans pages and components, and edits JSON and JavaScript CMS collections under `src`. Astro content collections stay in `electron-main/content`. Page reads and writes stay in `electron-main/parse`. Create, GitHub clone, and design-system create use the folder in the request, and scan, install, CMS, `src`, and component handlers use `projectRoot()`.

## Files

- `project.ts` registers create, install, scan, CMS, `src`, and component handlers, and loads `pages.ts` and `dev.ts` only inside `project:scan` so those modules do not cycle at startup.
- `projectRequests.ts` parses those IPC payloads.
- `watch.ts` watches `src` and `public`, ignores the app's own writes, and sends `page:maybe-changed`, `fs:changed`, `cms:changed`, `assets:changed`, and `css:changed`.
- `scaffold.ts` writes a small Astro project the builder can edit, including a layout, components, and `src/pages/index.astro`. The layout's global style block is layered. It holds the order line, the `ac.reset` block, and the starter rules inside `ac.shared`. It also writes project meta with the starter's name, its `designSystem` flag, and `cssLayers: 1`. The starter is `empty-astro` unless the caller names another.
- `layerUpgrade.ts` registers the `layer-upgrade` channels. Plan reads every `.css` and `.astro` file under `src` and the `cssLayers` marker, and calls the planner in `engine/css/layerUpgrade.ts`. The third-party wrapper is `src/styles/third-party.css`, or a numbered name when that file exists. Apply checks that every planned file still has its planned `before` text, writes them all, and sets `cssLayers: 1`. It returns the writes and the previous project meta text. Restore checks that every file still has its `after` text, writes the `before` text back, removes a file the upgrade created, and puts project meta back byte for byte. Decline sets `cssLayers: "declined"`. A file edited in between makes apply or restore throw before any write.
- `layerUpgradeRequests.ts` parses those payloads. A planned write must name a `.css` or `.astro` file under `src`.
- `starter.ts` runs `npm create` for the Lumos starter with `--no-install`, and runs `git init` only when the new folder has no `.git`.
- `githubOpen.ts` lists and clones repositories with the `gh` CLI.
- `nodeBin.ts` finds a Node binary and runs a `node_modules` CLI entry with it, so a Dock launch does not depend on the shim looking up `node` on `PATH`.
- `markupClasses.ts` collects class names from markup and `classList.add` under `src` and `public`, and leaves stylesheet class names out of this list. It can leave out one file. `project:classesUsedElsewhere` uses that to tell a delete which element classes a file other than the open page still uses.
- `injectedRoutes.ts` reads integration routes from `node_modules/.atom/routes.json` and skips routes whose origin is `project` or `internal`.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerProject`, `registerWatch`, and `registerLayerUpgrade`. `electron-main/preview/dev.ts` calls `install` and reads routes through `injectedRoutes.ts`.
