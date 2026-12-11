# electron-main/design-system/

This directory stores the design system files for a project and creates an entitled starter project. `framework.ts` reads and writes `.atomcrafter/design-system.json` and `src/styles/design-system.css`. It does not generate the CSS. The renderer sends the CSS string. Breakpoint values stay in `electron-main/style/breakpoints.ts`. On open, `designSystemMigrate.ts` moves legacy framework files onto those paths and does not write `.atomcrafter/project.json`.

## Files

- `framework.ts` registers the `design-system` handlers, writes the JSON and CSS the renderer sent, and on the first write inserts a CSS import into the base layout or returns `needsManualImport` when no layout exists.
- `designSystemRequests.ts` parses the entitled-path, empty, and write payloads.
- `designSystemProject.ts` scaffolds an Astro project, sets `designSystem` to true in project meta, and writes the seed settings and CSS.
- `designSystemMigrate.ts` moves `atomcrafter.framework.json`, `atomcrafter.breakpoints.json`, and `framework.css` onto the design system paths, then rewrites layout imports.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerFramework` and calls `migrateDesignSystemFiles` from `setProjectRoot`. `electron-main/project/project.ts` calls `writeAtomDesignSystemProject` for `project:createAtomDesignSystem`. `designSystemProject.ts` is the module that imports `electron-main/documents/projectMeta.ts`. If both a legacy file and the new file exist, migration deletes the legacy file and keeps the new one.
