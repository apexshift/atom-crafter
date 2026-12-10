# test/ipc/

These tests lock the renderer ipc client, the repos that call it, and two main-process channels the client wraps. The client is `electron-renderer/platform/ipc.ts`. The fakes are `electron-renderer/platform/ipcFake.ts`. This folder does not parse pages and does not own the other Electron handlers. Those are `test/electron/`.

## What these tests lock

- A successful invoke returns ok with the value. A thrown error returns a failure with a code and a message. Subscriptions return an unsubscribe function. The files cover page, assets, src, style, WordPress, CMS, content, CSS variables, project, git, preview, dev, terminal, recents, shell, native, settings, selection, the menu, fs events, and the platform constant. Each of those client files also locks its fake factory.
- `makePageRepo` in `electron-renderer/platform/pageRepo.ts` calls the page api it is given. An IPC failure passes through. A model that holds a node the decoder cannot represent comes back as a code page. `makeAssetRepo` passes list, delete, move, and `getFilePath` through. `makeStyleRepo` passes `listFiles`, `listAstroFiles`, `readFile`, and `writeFile` through, and forwards a write result unchanged.
- `electron-main/design-system/framework.ts` reads, writes, and removes the design-system files and injects the framework import on the first write. `electron-main/style/breakpoints.ts` reads, writes, and removes the breakpoints file, and lists model files. Both tests stub `ipcMain` and use a temporary directory.
- `electron-renderer/platform/welcomeBridge.ts` maps wizard options onto `window.bridge`. `directory` goes out as `dir`. Create-log chunks are forwarded. `electron-renderer/app/welcome/StarterWizard.tsx` and `electron-renderer/app/welcome/NewProjectWizard.tsx` call that bridge from the welcome screen.
- `drillInEntry` on `electron-renderer/client/page/usePageStore.ts` builds the component entry pushed on drill-in. From a page, focus comes from the host instance. From inside a component, the outer focus carries over. A layout host frames the whole page. `filePathOf` and `routeOf` switch on the entry kind. The edit stack starts empty. `selectPage` replaces it with one page entry. `closeComponent` pops the top when two or more entries are open, opens the new top file, and does nothing when the stack has one entry or none.
- `electron-renderer/features/cms/cmsPanelModel.ts` locks `groupOf`, `buildGroups`, and `buildWpRows` for the CMS panel.

## How it relates to neighbors

Client tests stub `window.bridge`. The design-system and breakpoints tests load the Electron modules with `ipcMain` stubbed, which is the same seam `test/electron/` uses for other channels. Welcome wizards are panels. They sit here because the seam they call is `welcomeBridge`.
