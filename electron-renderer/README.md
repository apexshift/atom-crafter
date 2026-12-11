# electron-renderer/

This directory owns the editor window. It is a React app that edits an open Astro project against a live `astro dev` preview in an iframe. File access, processes, git, and native dialogs live in [electron-main/](../electron-main). The window reaches them only through the IPC bridge in [platform/ipc.ts](./platform/ipc.ts).

A file here does not import the `electron` package or `electron-main/`.

## Where a file goes

Every file sits in one of six directories. `scripts/legal-path.mjs` fails `pnpm lint` for a file anywhere else. This README is the one file allowed at the root.

- [app/](./app/README.md) composes the editor: `App.tsx`, `main.tsx`, the panel host, the canvas, shortcuts, the welcome screen, and the workspace chrome. Only `app` imports more than one feature.
- [features/](./features) holds one directory per product feature, such as `pages`, `style-panel`, `git`, `ide`, and `terminal`. A feature does not import another feature. `node scripts/new-feature.mjs <name>` scaffolds one and registers it in `app/loadFeatures.ts`.
- [client/](./client/README.md) holds the session slices: page, selection, workspace, canvas, git, tours, and the drag record. A store file does not import another store file.
- [primitives/](./primitives/README.md) holds visual pieces with no product knowledge: `ui`, `icons`, `tokens`, and the shortcut chips. It does not import `features`, `app`, or `electron-main`.
- [platform/](./platform/README.md) holds the IPC client, its test double, and the repositories that call it. It does not import `features` or `app`.
- [framework/](./framework/README.md) holds the hooks that wrap `useEffect`, DOM listeners, and timers. It is the only directory that calls `useEffect`. Raw timers are called only from `framework/schedule.ts`.

Pure models with no React live in [engine/](../engine). Types shared with the main process live in [shared/](../shared).

## The IPC bridge

`platform/ipc.ts` wraps each `window.bridge` call in `invoke()`, which returns `{ ok: true, value }` or `{ ok: false, error: { code, message } }` instead of throwing. The bridge type is `BridgeApi` in [shared/bridgeApi.ts](../shared/bridgeApi.ts). The channel list is [shared/ipcContracts.ts](../shared/ipcContracts.ts).

A new channel needs an entry in both shared files, a call in `platform/ipc.ts`, and a fake in `platform/ipcFake.ts`. Without the fake, a test that reaches the channel waits on a promise that never settles.

For the product feature list, see the root [README.md](../README.md). For the vocabulary, see [CONTEXT.md](../CONTEXT.md).
