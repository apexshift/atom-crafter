# electron-main/parse/

This directory owns page files under `src/pages` and a few scans that other modules call. `pages.ts` reads, writes, creates, renames, and moves those files. The template grammar stays in `engine/astro`. Astro content collections stay in `electron-main/content`. Git commands stay in `electron-main/git`. `jsCollections.ts` accepts plain literals only, so a computed value stays source text or the collection is read-only.

## Files

- `pages.ts` registers the `page` and `pagefolder` handlers, writes through `projectFs`, and answers the synchronous `template:serializeNodes` and `template:parseTemplate` messages on `ipcMain`.
- `astroParser.ts` fills HTML chunk imports into a page model and maps a canvas node key to a file and line range.
- `pageLinkRewrite.ts` rewrites static `href` values on `a` and `Link`, plus relative import and export specifiers, and supplies no old routes when the route contains `[`.
- `jsCollections.ts` reads and replaces exported array and scalar literals in JavaScript and TypeScript source.
- `conflicts.ts` splits git conflict markers into choices and rebuilds the file from those choices.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerPages` and `locateSelection`. `electron-main/project/project.ts` calls `jsCollections.ts` for CMS collections. `electron-main/git/gitBranches.ts` calls `parseConflict` and `renderResolved`.
