# test/helpers/

These files build fixtures for other tests. They do not assert, and they do not lock a production behavior on their own. A helper that throws does so because the test asked for an element or a node that was not there.

## What these tests lock

- `breakpoints.ts` casts a plain string to `ProjectBreakpointId` from `shared/breakpoints.ts`.
- `columnGuideCanvas.tsx` renders `electron-renderer/app/canvas/PreviewPane.tsx` with a fake bridge and column-guide settings, and reads the guides, the button, and the dialog.
- `columnGuideFrame.ts` arms the frame overlay from `frame/columnGuidesOverlay.ts` and reads one column band.
- `dom.ts` exports `queryAs`. It returns the element when the selector matches the type you pass, and throws with the constructor name when it does not.
- `fakeHostReader.ts` is a `HostReader` from `electron-renderer/features/style-panel/lib/host-reader.ts`. `set` merges state and notifies subscribers.
- `ideModeController.ts` builds `createIdeModeController` from `electron-renderer/features/ide/ideModeController.ts` with fake I/O on every dependency.
- `ipcResult.ts` builds the `Result` values `electron-renderer/platform/ipc.ts` returns, `ipcOk` and `ipcErr`.
- `nodes.ts` exports `kindOf`. It returns the node when `isKind` matches, and throws with the kind that was there when it does not.
- `pageModel.ts` exports `page`. It fills a `PageModel` so a new required field fails to compile here.
- `pageStore.ts` holds the mocked `ipc` refs, `makeLoadDeps`, `makeOpenFileDeps`, and `resetPageStore` for `electron-renderer/client/page/usePageStore.ts`.
- `pageStoreIpcMock.ts` is the `vi.mock` factory for `electron-renderer/platform/ipc`. It does not import that module.
- `stylePanel.ts` builds a `StylePanelContextValue` and a `ResolvedProp` for style-panel section tests.

## How it relates to neighbors

Callers live in other `test/` folders. `pageStore.ts` must be imported after the caller registers `vi.mock` of `electron-renderer/platform/ipc` with `pageStoreIpcMock`. The mock factory is a separate file so it can load while that mock is still being built.
