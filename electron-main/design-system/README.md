# electron-main/design-system/

This directory stores the design system files for a project and creates an entitled starter project. `framework.ts` reads and writes `.atomcrafter/design-system.json` and `src/styles/design-system.css`. It does not generate the CSS. The renderer sends the CSS string. Breakpoint values stay in `electron-main/style/breakpoints.ts`. On open, `designSystemMigrate.ts` moves legacy framework files onto those paths and does not write `.atomcrafter/project.json`.

## Files

- `framework.ts` registers the `design-system` handlers, writes the JSON and CSS the renderer sent, and on the first write inserts a CSS import into the base layout or returns `needsManualImport` when no layout exists. Remove strips the import in both its plain and its layered form.
- `designSystemRequests.ts` parses the entitled-path, empty, and write payloads.
- `designSystemProject.ts` scaffolds an Astro project with `designSystem` true in project meta, and writes the seed settings and CSS. `injectDesignSystemImport` adds the CSS import to a layout. When the layout's global style block opens with the order line, the import goes right after it, into `ac.framework`. Otherwise it is a plain import at the top of the block.
- `designSystemMigrate.ts` moves `atomcrafter.framework.json`, `atomcrafter.breakpoints.json`, and `framework.css` onto the design system paths, then rewrites layout imports.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerFramework` and calls `migrateDesignSystemFiles` from `setProjectRoot`. `electron-main/project/project.ts` calls `writeAtomDesignSystemProject` for `project:createAtomDesignSystem`. `designSystemProject.ts` reads project meta through `electron-main/documents/projectMeta.ts`, and `electron-main/project/scaffold.ts` writes it. If both a legacy file and the new file exist, migration deletes the legacy file and keeps the new one.
