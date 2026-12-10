# Platform

This directory owns the renderer IPC client and the page, style, and asset repositories that call it. `ipc.ts` wraps `window.bridge`. `ipcFake.ts` is the test double. `welcomeBridge.ts` maps the welcome wizards onto those calls. `pageRepo.ts`, `styleRepo.ts`, and `assetRepo.ts` are the production singletons. `writeDigest.ts` parses a write digest.

A file here does not import `electron-renderer/features`, `electron-renderer/app`, `electron`, or `electron-main`.
