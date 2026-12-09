# electron-main/project/

This directory owns the open project as a folder. It creates a site, installs dependencies, scans pages and components, and edits JSON and JavaScript CMS collections under `src`. Astro content collections stay in `electron-main/content`. Page reads and writes stay in `electron-main/parse`. Create, GitHub clone, and design-system create use the folder in the request, and scan, install, CMS, `src`, and component handlers use `projectRoot()`.

## Files

- `project.ts` registers create, install, scan, CMS, `src`, and component handlers, and loads `pages.ts` and `dev.ts` only inside `project:scan` so those modules do not cycle at startup.
- `projectRequests.ts` parses those IPC payloads.
- `watch.ts` watches `src` and `public`, ignores the app's own writes, and sends `page:maybe-changed`, `fs:changed`, `cms:changed`, `assets:changed`, and `css:changed`.
- `scaffold.ts` writes a small Astro project the builder can edit, including a layout, components, and `src/pages/index.astro`.
- `starter.ts` runs `npm create` for the Lumos starter with `--no-install`, and runs `git init` only when the new folder has no `.git`.
- `githubOpen.ts` lists and clones repositories with the `gh` CLI.
- `nodeBin.ts` finds a Node binary and runs a `node_modules` CLI entry with it, so a Dock launch does not depend on the shim looking up `node` on `PATH`.
- `markupClasses.ts` collects class names from markup and `classList.add` under `src` and `public`, and leaves stylesheet class names out of this list.
- `injectedRoutes.ts` reads integration routes from `node_modules/.atom/routes.json` and skips routes whose origin is `project` or `internal`.
- `projectMeta.ts` reads and writes `.atomcrafter/project.json`.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerProject` and `registerWatch`. `electron-main/preview/dev.ts` calls `install` and reads routes through `injectedRoutes.ts`. `electron-main/design-system/designSystemProject.ts` is the module that calls `writeProjectMeta`.
