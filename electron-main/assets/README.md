# electron-main/assets/

This directory lists and edits files under `public/` and `src/` in the open project. `public/` is every file, because the site serves it by URL. `src/` is media files only, because those are imported by the build. The `atomcrafter-asset` scheme stays in `electron-main/app/main.ts`. File watching stays in `electron-main/project/watch.ts`. A move between `public/` and `src/` throws, because the reference style changes and this directory does not rewrite those references.

## Files

- `assets.ts` registers list, upload, move, rename, trash, text read and write, mkdir, and image-dimension handlers, and sends `assets:changed` after a change.
- `assetsRequests.ts` parses the asset IPC payloads into a project path plus the relative path fields each handler needs.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerAssets`. Writes and moves go through `electron-main/documents/projectText.ts`. Delete calls `shell.trashItem` after recording the tree as an own write. Image width and height are read from the start of the file for PNG, GIF, WebP, JPEG, and SVG.
