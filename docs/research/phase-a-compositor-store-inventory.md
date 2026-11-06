# Phase A: compositor store-field inventory

Research for [#691](https://github.com/apexshift/atom-crafter/issues/691), part of spec [#685](https://github.com/apexshift/atom-crafter/issues/685).  
Branch: `refactor/a-stop-bleeding`  
Audited commit: `7adbd0a` (`origin/main` at branch creation).  
Primary source: compositor module `src/App.tsx` (default export, JSX `return` at line 3687), plus compositor-owned hooks it calls.

Findings only. No subscription change and **no unused-field cleanup** in this slice. Named selectors land in [#692](https://github.com/apexshift/atom-crafter/issues/692); compositor conversion in [#693](https://github.com/apexshift/atom-crafter/issues/693).

## Question

Which fields of the page, selection, canvas, workspace, and git stores does the compositor take, and is each **render**, **call-time**, or **unused**?

## Method

Enumerate every top-level key on the five store interfaces. Classify how the compositor (and hooks it invokes: `useGitSync`, `usePageStoreEffects`, `useCanvasStoreEffects`) uses that key.

| Class | Meaning | Conversion (#693) |
| --- | --- | --- |
| **render** | Current value is needed to paint UI or to re-run an effect/memo that keeps that UI correct. | Named selector (default Zustand `===`). **Subscriber** is the compositor unless the hitch table says **child**. |
| **call-time** | Needed only when a click, key, IPC callback, or one-shot effect runs. Includes stable store **actions**, even when passed as JSX callbacks today. | `useXxxStore.getState()` inside the handler (canvas action-handler pattern). Do not subscribe “just in case.” |
| **unused** | Compositor never references the field. | Leave in place this phase. Do not delete in the same commit as selector conversion. |

**render** answers “is the value needed for UI?”, not “must the compositor be the React subscriber.” Hitch fields (#685 toast / navigator hover / class report) are **render / child**: #692 still adds named selectors; #693 must not put those selectors on the compositor, or the hitch stays.

Today every `useXxxStore()` destructure (no selector) still re-renders the compositor on **any** field change in that store. Classes below are the **desired** subscription width, not the current hook behaviour.

Already-narrow subscriptions in the compositor (keep): `useWorkspaceStore(selectPanelView('manager'))` as `leftTab`; `useWorkspaceStore((s) => s.setView)` as `setManagerView`.

## Counts

| Store | render | call-time | unused | Total keys |
| --- | ---: | ---: | ---: | ---: |
| selection | 8 | 7 | 0 | 15 |
| canvas | 8 | 13 | 2 | 23 |
| workspace | 29 | 33 | 1 | 63 |
| page | 11 | 15 | 8 | 34 |
| git | 7 | 7 | 0 | 14 |
| **five stores** | **63** | **75** | **11** | **149** |

Of the 63 **render** keys, **58** are compositor subscribers and **5** are hitch / child (next section). #692 covers all 63 with named selectors (landed beside each store). #693’s compositor selected slice is the 58.

### Named selectors (#692)

Each is `(s) => s.field` — primitive or the store’s own reference. No shallow compare. The compositor is still on whole-store destructures until #693.

| Store | Selectors |
| --- | --- |
| selection | `selectSelectedId`, `selectClassesForId` (`_classesForId`), `selectSelectedClasses`, `selectClassesTick`, `selectHoverNodeId`, `selectRevealTick`, `selectClassFocus`, `selectContentFocus` |
| canvas | `selectDevice`, `selectBreakpoints`, `selectRenderedPaths`, `selectNodeStates`, `selectNodeClasses`, `selectSpacingHover`, `selectRefreshKey`, `selectCanvasSeq` |
| workspace | `selectManager` (field; compositor already uses `selectPanelView('manager')` for the view primitive), `selectDevUrl`, `selectTrailingSlash`, `selectDevStatus`, `selectDevLog`, `selectDevDiag`, `selectCmsRel`, `selectContentName`, `selectCmsTick`, `selectCmsSettings`, `selectInPreview`, `selectPreviewSrc`, `selectDockHeight`, `selectBusy`, `selectToast`, `selectCodeOpen`, `selectCodeFullscreen`, `selectCodeWin`, `selectCodeWinBuffer`, `selectFileText`, `selectTermOpen`, `selectInsertOpen`, `selectShortcutsOpen`, `selectCommandPaletteOpen`, `selectUrlDraft`, `selectCreateRequest`, `selectAssetPick`, `selectWpCollectionMeta`, `selectVarsGroup` |
| page | `selectProject`, `selectScan`, `selectProjectClasses`, `selectCurrentPage`, `selectEditStack`, `selectDynamicPaths`, `selectInjectedRoutes`, `selectCollectionSamples`, `selectCollections`, `selectDynamicIndex`, `selectDynamicError` |
| git | `selectGitInfo`, `selectPreviewRef`, `selectPreviewInfo`, `selectCommitRequest`, `selectMergeConflict`, `selectBranchSwitch`, `selectBranchSwitchBusy` |

## Hitch fields (toast, hover, class-tick)

These stay **render** (UI still needs the value). Subscriber is **child**, not the compositor.

| Field | Store | Why the compositor reads it now | If the compositor stays the subscriber |
| --- | --- | --- | --- |
| `toast` | workspace | `{toast && <Toast toast={toast} />}` (welcome + project shells) | A toast still re-renders the whole compositor, including always-mounted `Panel.View`s. |
| `hoverNodeId` | selection | `navHoverPath={pathFor(hoverNodeId)}` on the canvas | Navigator hover still re-renders the compositor. |
| `selectedClasses` | selection | `renderedClasses={selectedClasses}` on Style/Props | A class report still re-renders the compositor. |
| `classesTick` | selection | Stale-classes `useEffect` deps | Canvas `receiveClasses` still re-renders the compositor. |
| `_classesForId` | selection | Same stale-classes guard (`classesForId === selectedId`) | Same. |

#693 can meet spec #685’s profiler bar (“compositor did not commit on toast, hover, or class-tick unless its selected slice changed”) only if those five leave the compositor’s selected slice: a child (or the existing canvas/style pane) subscribes, and/or the stale-classes effect moves off the compositor. That is conversion wiring, not unused cleanup. #692 still adds named selectors so the child can use them.

## Extra compositor-tree subscriptions

Hooks **called from the compositor** subscribe in the same React tree. Whole-store hooks here re-render the compositor even after the destructures go.

| Hook | Current subscribe | Notes for #693 |
| --- | --- | --- |
| `useGitSync` (`src/git/useGitSync.ts`) | `useGitStore()` with no selector (only to take `setGitInfo` / `setPreviewRef` / `setPreviewInfo`) | Must become `getState()` or action selectors. Otherwise git ticks still re-render the compositor. |
| `usePageStoreEffects` | `usePageStore((s) => s.project?.path)` | Already a selector; overlaps `project` (render). |
| `useCanvasStoreEffects` | none (takes `projectPath` from the compositor) | Fine. |
| `Panel` | `selectPanelView` + `toggleView` | Already selector-narrow. `inspector.view` does **not** need a compositor subscription. |

---

## selection (`src/selection/useSelectionStore.ts`)

| Field | Class | Evidence |
| --- | --- | --- |
| `selectedId` | **render** | JSX (`selectedId`, crumbs, layout/frontmatter sentinels), `selectedIdRef`, many derived values. |
| `_classesForId` | **render** | Stale-classes effect (`classesForId`). Hitch — subscriber **child**. |
| `selectedClasses` | **render** | `renderedClasses={selectedClasses}`. Hitch — subscriber **child**. |
| `classesTick` | **render** | Stale-classes effect deps. Hitch — subscriber **child**. |
| `hoverNodeId` | **render** | `navHoverPath={pathFor(hoverNodeId)}`. Hitch — subscriber **child**. |
| `revealTick` | **render** | `revealTick={revealTick}` on navigator. |
| `classFocus` | **render** | `focusClass={classFocus}` on Props/Style. |
| `contentFocus` | **render** | `focusContent={contentFocus}`. |
| `setSelectedId` | **call-time** | JSX `onSelect` / crumbs; also `getState().setSelectedId` when wiring page store. Stable action. |
| `setSelectedClasses` | **call-time** | Already `getState()` in the stale-classes timer. |
| `setHoverNodeId` | **call-time** | `onHoverNode={setHoverNodeId}`. |
| `setRevealTick` | **call-time** | Asset-pick `endAssetPick`. |
| `setClassFocus` | **call-time** | Passed into shortcut/tour wiring. |
| `setContentFocus` | **call-time** | Inline-edit JSX handler. |
| `receiveClasses` | **call-time** | `onSelectedClasses={receiveClasses}`. |

## canvas (`src/canvas/useCanvasStore.ts`)

| Field | Class | Evidence |
| --- | --- | --- |
| `device` | **render** | `device={device}` on canvas and Style. |
| `breakpoints` | **render** | `breakpoints={breakpoints}`. |
| `renderedPaths` | **render** | `emptyNodeIds` `useMemo`. |
| `nodeStates` | **render** | `stateIds` `useMemo`. |
| `nodeClasses` | **render** | `liveClassesById` `useMemo`. |
| `spacingHover` | **render** | `spacingHover={spacingHover}` on canvas. |
| `refreshKey` | **render** | `refreshKey={refreshKey}` on canvas; passed into `useGitSync`. |
| `canvasSeq` | **render** | `canvasSeq={canvasSeq}` on code dock. |
| `_deps` | **unused** | Injection slot; compositor never reads it. |
| `wire` | **call-time** | `useCanvasStore.getState().wire({ pushCommand, showToast })`. |
| `setDevice` | **call-time** | `onDevice={setDevice}`; also injected via `getState()` into page `wire`. |
| `setBreakpoints` | **unused** | Compositor uses `updateBreakpoints`. |
| `updateBreakpoints` | **call-time** | `onBreakpointsChange={updateBreakpoints}`. |
| `setRenderedPaths` | **call-time** | Canvas report handlers in JSX. |
| `setNodeStates` | **call-time** | Same. |
| `setNodeClasses` | **call-time** | Same. |
| `clearReports` | **call-time** | Effect on `model` change. |
| `setSpacingHover` | **call-time** | `onSpacingHover={setSpacingHover}`. |
| `setRefreshKey` | **call-time** | Recover/refresh clicks; page `wire` uses `getState()`. |
| `bumpCanvasSeq` | **call-time** | Effect after model change (`codeOpen` already `getState()`). |
| `setBaseBreakpointAction` | **call-time** | `onBreakpointSetBase`. |
| `pauseBreakpointAction` | **call-time** | `onBreakpointPause`. |
| `deleteBreakpointAction` | **call-time** | `onBreakpointDelete`. |

## workspace (`src/workspace/useWorkspaceStore.ts`)

| Field | Class | Evidence |
| --- | --- | --- |
| `manager` | **render** | `manager.view` as `leftTab` (already `selectPanelView('manager')`): CMS/variables overlays, `cmsOpen`, prop-schema gate. |
| `inspector` | **call-time** | `getState().inspector.view` when routing Settings/Props. `Panel` already selects `inspector.view`. |
| `toggleView` | **unused** | `Panel` calls it; the compositor never does. |
| `setView` | **call-time** | Already a selector + several `getState().setView` paths. |
| `devUrl` | **render** | Live URL, preview iframe, canvas/dev props, dynamic-path fetch deps. |
| `trailingSlash` | **render** | `routeToPath` → `pageUrlPath` / `liveUrl`. |
| `devStatus` | **render** | Status dot, canvas `devStatus`, collection-sample effect. |
| `devLog` | **render** | `devLog={devLog}` on canvas offline pane. |
| `devDiag` | **render** | `devDiag={devDiag}`. |
| `setDevUrl` | **call-time** | Dev-server start/stop effect. |
| `setTrailingSlash` | **call-time** | Same + page `onTrailingSlash`. |
| `setDevStatus` | **call-time** | Same. |
| `setDevLog` | **call-time** | Same. |
| `appendDevLog` | **call-time** | Same. |
| `setDevDiag` | **call-time** | Diagnose + start effect. |
| `cmsRel` | **render** | CMS overlay + `cmsOpen`. |
| `contentName` | **render** | Content overlay + `cmsOpen`. |
| `cmsTick` | **render** | `refreshKey={cmsTick}` on CMS list. |
| `cmsSettings` | **render** | CMS settings overlay. |
| `setCmsRel` | **call-time** | Overlay open/close handlers. |
| `setContentName` | **call-time** | Same. |
| `bumpCmsTick` | **call-time** | `onSaved`. |
| `setCmsSettings` | **call-time** | Overlay handlers. |
| `inPreview` | **render** | Titlebar preview chrome, `appMode`, iframe branch. |
| `previewSrc` | **render** | Preview iframe `src`. |
| `dockHeight` | **render** | Code/terminal dock height. |
| `setInPreview` | **call-time** | Enter/leave preview. |
| `setPreviewSrc` | **call-time** | Same. |
| `setDockHeight` | **call-time** | Dock resize. |
| `busy` | **render** | `{busy && <BusyOverlay />}`. |
| `setBusy` | **call-time** | Welcome + git preview. |
| `toast` | **render** | `{toast && <Toast />}`. Hitch — subscriber **child**. |
| `setToast` | **call-time** | `showToast` helper. |
| `codeOpen` | **render** | `app` class, titlebar, dock `open`, `appMode`. |
| `codeFullscreen` | **render** | `app code-fullscreen`, dock, `appMode`. |
| `codeWin` | **render** | Floating file window. |
| `codeWinBuffer` | **render** | Staged buffer vs `fileText`. |
| `fileText` | **render** | `codeWinValue` derived for the window. |
| `openCode` | **call-time** | Shortcut/titlebar already mix in `getState()`. |
| `closeCode` | **call-time** | Same. |
| `toggleCodeFullscreen` | **call-time** | Same. |
| `setCodeWin` | **call-time** | Open/close file window. |
| `setCodeWinBuffer` | **call-time** | Same. |
| `setFileText` | **call-time** | Load/save file window. |
| `termOpen` | **render** | Titlebar + terminal dock. |
| `openTerminal` | **call-time** | Titlebar already `getState()`. |
| `closeTerminal` | **call-time** | Same. |
| `insertOpen` | **render** | `{insertOpen && <InsertPalette />}`, tour sync. |
| `setInsertOpen` | **call-time** | Shortcuts + tour. |
| `shortcutsOpen` | **render** | `{shortcutsOpen && <ShortcutsPanel />}`. |
| `setShortcutsOpen` | **call-time** | Already `getState()` in shortcut handlers. |
| `commandPaletteOpen` | **render** | `{commandPaletteOpen && <CommandPalette />}`. |
| `setCommandPaletteOpen` | **call-time** | Already `getState()` in shortcut handler. |
| `urlDraft` | **render** | URL bar `value={urlDraft ?? liveUrl}`. |
| `setUrlDraft` | **call-time** | URL bar change/blur. |
| `createRequest` | **render** | `createRequest={createRequest}` on palette. |
| `bumpCreateRequest` | **call-time** | After jumping to Components tab. |
| `assetPick` | **render** | `pick={assetPick}` on assets pane. |
| `setAssetPick` | **call-time** | `endAssetPick` / `onAssetRequest`. |
| `wpCollectionMeta` | **render** | WP CMS overlay + `cmsOpen`. |
| `setWpCollectionMeta` | **call-time** | Overlay handlers. |
| `varsGroup` | **render** | Variables overlay gated on `leftTab`. |
| `setVarsGroup` | **call-time** | Overlay select/close. |

## page (`src/page/usePageStore.ts`)

| Field | Class | Evidence |
| --- | --- | --- |
| `project` | **render** | Welcome vs project shell (`if (!project)`), path for docks/IPC, `useGitSync`. |
| `scan` | **render** | `insertables` memo (`scan.components` / `scan.layouts`), pages lists, empty-canvas fallback. |
| `projectClasses` | **render** | Passed into Props/Style. |
| `currentPage` | **render** | Crumbs, bind context, file path, canvas namespace. |
| `editStack` | **render** | Drill-in chrome, `appMode.drilledIn`, `editedRel`. |
| `dynamicPaths` | **render** | Entry switcher + `dynamicEntry` → live URL. |
| `injectedRoutes` | **render** | Pages panel props. |
| `collectionSamples` | **render** | Bind-context `collectionSamples`; sample-fetch effect. |
| `collections` | **render** | Bind-context `collections`. |
| `dynamicIndex` | **render** | Entry switcher + `dynamicEntry`. |
| `dynamicError` | **render** | Entry switcher `error`. |
| `_deps` | **unused** | Injection slot. |
| `wire` | **call-time** | `usePageStore.getState().wire({…})`. |
| `setProject` | **unused** | Lifecycle actions write this. |
| `setScan` | **unused** | `rescan` writes this. |
| `setProjectClasses` | **unused** | `rescan` writes this. |
| `setCurrentPage` | **unused** | `openFile` / select paths write this. |
| `setDynamicPaths` | **call-time** | Dynamic-paths effect. |
| `setInjectedRoutes` | **call-time** | Injected-routes effect. |
| `setCollectionSamples` | **unused** | Destructured; writes go through `usePageStore.setState`. |
| `setCollections` | **unused** | `usePageStoreEffects` writes via `setState`. |
| `setDynamicIndex` | **call-time** | Entry switcher `onPick` / wrap. |
| `setDynamicError` | **call-time** | Dynamic-paths effect. |
| `rescan` | **call-time** | Already `getState().rescan` (menu, watchers, pages `onRescan`). |
| `loadProject` | **call-time** | Welcome `onOpen`; menu uses `getState()`. |
| `leaveProject` | **call-time** | Already `getState()`; destructure identifier unused. |
| `openFile` | **call-time** | Already `getState()`. |
| `selectPage` | **call-time** | Pages/navigator `onSelect`. |
| `selectRoute` | **call-time** | `onSelectRoute`. |
| `reloadFromDisk` | **call-time** | Git/worktree handlers. |
| `closeComponent` | **call-time** | Local wrapper already `getState().closeComponent()`. |
| `persistPage` | **call-time** | Already `getState()` when constructing page-model deps. |
| `persistSource` | **call-time** | Same. |
| `getInsertables` | **unused** | The compositor memos `[...scan.components, ...scan.layouts]` itself. |

## git (`src/git/useGitStore.ts`)

| Field | Class | Evidence |
| --- | --- | --- |
| `gitInfo` | **render** | Git chip + branch-switch copy. |
| `previewRef` | **render** | Titlebar preview-on, `appMode.preview`. |
| `previewInfo` | **render** | Old-version banner (`oldVersionUrl`). |
| `commitRequest` | **render** | `commitRequest={commitRequest}` on git UI. |
| `mergeConflict` | **render** | `{mergeConflict && <…>}`. |
| `branchSwitch` | **render** | `{branchSwitch && <…>}`. |
| `branchSwitchBusy` | **render** | Switch dialog `busy`. |
| `setGitInfo` | **call-time** | `useGitSync` only. Convert that hook off whole-store `useGitStore()`. |
| `setPreviewRef` | **call-time** | Same. |
| `setPreviewInfo` | **call-time** | Same. |
| `bumpCommitRequest` | **call-time** | Menu/shortcut path in the compositor; also `waveOneHandlers` via `getState()`. |
| `setMergeConflict` | **call-time** | Merge dialog handlers. |
| `setBranchSwitch` | **call-time** | Branch-switch dialog. |
| `setBranchSwitchBusy` | **call-time** | Same. |

## Out of scope (this slice)

- Changing any `useXxxStore()` call.
- Deleting unused keys (`toggleView` on the compositor, page setters, `getInsertables`, canvas `setBreakpoints` / `_deps`).
- Style store host callbacks (later Phase A slice).
- Extracting compositor JSX (Phase B). Hitch-field child subscribers in #693 are conversion wiring inside the existing compositor tree, not a Phase B extract.
