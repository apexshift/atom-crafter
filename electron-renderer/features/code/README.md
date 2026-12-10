# Code

This directory owns the code dock, the unapplied edit draft, the rule for which files the dock can edit, the edit-target chip, and the local-import scan. The files are `CodeDock.tsx`, `CodeDock.css`, `codeDockBinding.ts`, `codeDockEditTarget.ts`, `dockDraft.ts`, and `useDockBuffer.ts`.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives and other features do not import this directory. `CodeEditor` calls `parseLocalImports` through `registerLocalImportParser`. `electron-renderer/app/App.tsx` registers the scan from `codeDockBinding.ts`. The page store does not import this directory. App passes `releaseDockDraft` through `OpenFileDeps`. `useIdeGlue` receives `releaseDockDraft` and `setDockDraft` from App.
