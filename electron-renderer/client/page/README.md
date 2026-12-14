# Page

This directory owns the page session slice. `cssImport.ts` builds and adds a stylesheet import to a page's frontmatter.

A file here does not import another store file, `electron`, or `electron-main`. The page store imports page siblings, `ipc`, `platform`, `features/pages`, and `panels`. App passes `releaseDockDraft` in `OpenFileDeps`.
