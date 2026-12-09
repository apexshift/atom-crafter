# electron-main/app/

This directory owns the Electron process. `main.ts` opens the window, builds the menu, serves open-project files on the `atomcrafter-asset` scheme, and calls `register` on the other main-process modules. Page edits, the dev server, and project bytes stay in `electron-main/parse`, `electron-main/preview`, and `electron-main/fs`. The asset scheme answers 403 for any path outside the open project. A development relaunch exits with code 42 so `scripts/dev-electron.mjs` starts this process again without stopping Vite.

## Files

- `main.ts` creates the window, serves project files on `atomcrafter-asset`, and handles recents, settings, update checks, project dialogs, native clipboard undo, and selection copy.
- `appPaths.ts` walks up from this module to `package.json` and returns that directory, plus the built preload and morph client paths.
- `windowBounds.ts` opens the window on the display work area, at least 1024 wide and 640 tall.
- `menuTemplate.ts` returns the native menu template, and each command item calls the `send` function the caller passes in.
- `autoUpdateSupport.ts` checks a Mac bundle with `codesign --verify` and holds the text shown when that check fails.

## How it relates to neighbors

`main.ts` is the module that calls `register` and `cleanup` on the other modules under `electron-main/`. Settings and recents stay in `electron-main/settings.ts` and `electron-main/recents.ts`. Project writes stay in `electron-main/fs/`.
