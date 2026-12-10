# Platform

This directory owns the renderer IPC client. `ipc.ts` wraps `window.bridge`. `ipcFake.ts` is the test double. `welcomeBridge.ts` maps the welcome wizards onto those calls.

A file here does not import `electron-renderer/features`, `electron`, or `electron-main`.
