# electron-main/style/

This directory owns CSS custom properties, stylesheet files, the breakpoint list, and column guide settings. Page markup stays in `electron-main/parse`. `styles.ts` sends `css:changed` after a custom-property write, after a class rename, and after `style:writeFile`, because that is the signal `VariablesPanel.tsx` listens for. The Astro file list includes a file only when it contains `<style is:global>`.

## Files

- `styles.ts` lists stylesheets and global Astro style blocks, and registers the `css` and `style` handlers.
- `stylesRequests.ts` parses `style:readFile` and `style:writeFile` payloads, including the required `baseDigest`, and the class rename payloads.
- `classRename.ts` renames a class across the project. `css:previewClassRename` checks the new name and lists the sites it will rewrite and the sites it cannot, with the reason. `css:renameClass` rewrites every stylesheet, markup file, and `<style>` block that uses the class, except the files in `skip`. It never writes a script string, a class expression, or a stylesheet under `node_modules`. It reads every file before it writes any.
- `cssVars.ts` groups custom properties from the file, the rule, and shared name prefixes, and applies a rename to every matching file before it writes any of them.
- `breakpoints.ts` reads, writes, and removes `.atomcrafter/breakpoints.json`, and creates the default list the first time it is missing.
- `breakpointsRequests.ts` rejects a breakpoint list that is empty, has no single base, or uses a reserved id.
- `columnGuides.ts` reads and writes `.atomcrafter/column-guides.json`, and returns defaults when the file is missing or invalid without rewriting it.
- `columnGuidesRequests.ts` accepts a write only when the payload matches column guide settings.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerStyles`, `registerBreakpoints`, and `registerColumnGuides`. `cssVars.ts` edits CSS text through `electron-main/documents/projectText.ts`. `breakpoints.ts` takes the breakpoints path from `electron-main/design-system/designSystemMigrate.ts`.
