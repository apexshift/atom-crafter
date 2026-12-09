# electron-main/fs/

This directory is the only place under `electron-main/` that writes bytes. `projectFs` writes, moves, and removes files inside a project, and records a digest so a later write can refuse a stale base. Other modules call `projectText.ts` instead of the Node write functions. Host files that are not part of a project go through `hostFs.ts`. `confine` resolves the real path and rejects `..`. `assertInProject` only checks a string prefix.

## Files

- `projectFs.ts` writes a project file by digest, moves and removes paths inside the root, and deletes leftover `.acwrite-` temp files.
- `projectText.ts` turns those operations into throwing helpers for text, moves, and deletes.
- `atomicWrite.ts` writes a temp file in the same directory, fsyncs it, and renames it onto the target.
- `confine.ts` turns a relative path into a project path, or returns `outside-project` when the real path leaves the root.
- `inProject.ts` resolves an absolute path and throws when it is not under the open project root string.
- `ownWrite.ts` remembers digests, deletions, and new directories so `electron-main/project/watch.ts` can ignore the app's own edits.
- `writeBase.ts` requires a `baseDigest` on a write payload and builds the conflict payload from the bytes now on disk.
- `hostFs.ts` writes and removes a file under a host root such as user data, the thumbnail cache, or the terminal clipboard directory.

## How it relates to neighbors

`electron-main/app/main.ts` calls `projectFs.sweepStaleTemps` when a project opens, and it uses `hostFs.ts` for the dev reopen file. `electron-main/settings.ts`, `electron-main/recents.ts`, `electron-main/preview/thumbs.ts`, and `electron-main/preview/terminal.ts` are the other `hostFs.ts` callers. A project write that skips `projectFs` does not record the digest `watch.ts` compares.
