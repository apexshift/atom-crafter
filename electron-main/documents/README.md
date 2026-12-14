# electron-main/documents/

This directory is the only file writer under `electron-main/`. `projectFs` writes, moves, and removes files inside a project, and records a digest so a later write can refuse a stale base. Other modules call `projectText.ts` instead of the Node write functions. `projectMeta.ts` is the one writer of `.atomcrafter/project.json`. Host files that are not part of a project go through `hostFs.ts`. `confine` resolves the real path and rejects `..`. `assertInProject` only checks a string prefix.

A file here imports only Node, `shared/`, and other files in this directory. It must not import another `electron-main/` directory, `electron-renderer/`, `frame/`, or `electron`.

## Files

- `projectFs.ts` writes a project file by digest, moves and removes paths inside the root, and deletes leftover `.acwrite-` temp files.
- `projectText.ts` turns those operations into throwing helpers for text, moves, and deletes.
- `projectMeta.ts` reads and writes `.atomcrafter/project.json` through `projectText.ts`. It reads the `cssLayers` marker, writes a new marker while keeping the other keys, and puts back the exact previous text, or removes the file when there was none. A project with no meta gets `version: 1`, `starter: "existing"`, and `designSystem: false` beside the marker.
- `atomicWrite.ts` writes a temp file in the same directory, fsyncs it, and renames it onto the target.
- `confine.ts` turns a relative path into a project path, or returns `outside-project` when the real path leaves the root.
- `inProject.ts` resolves an absolute path and throws when it is not under the open project root string.
- `ownWrite.ts` remembers digests, deletions, and new directories so `electron-main/project/watch.ts` can ignore the app's own edits.
- `writeBase.ts` requires a `baseDigest` on a write payload and builds the conflict payload from the bytes now on disk.
- `hostFs.ts` writes and removes a file under a host root such as user data, the thumbnail cache, or the terminal clipboard directory.

## How it relates to neighbors

`electron-main/app/main.ts` calls `projectFs.sweepStaleTemps` when a project opens, and it uses `hostFs.ts` for the dev reopen file. `electron-main/app/settings.ts`, `electron-main/app/recents.ts`, `electron-main/preview/thumbs.ts`, and `electron-main/preview/terminal.ts` are the other `hostFs.ts` callers. `electron-main/project/scaffold.ts`, `electron-main/project/layerUpgrade.ts`, and `electron-main/design-system/designSystemProject.ts` are the modules that import `projectMeta.ts`. A project write that skips `projectFs` does not record the digest `watch.ts` compares.

The fs-write check fails a direct `writeFile`, `rename`, `unlink`, or `rm` call anywhere under `electron-main/` outside this directory.
