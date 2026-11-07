import React, {
  useCallback,
  useEffect,
  useRef,
} from "react";
import './panels/Panel.css';
import './panels/manager-views.css';
import WelcomeScreen from "./panels/WelcomeScreen.jsx";
import { BusyOverlay, Toast, StaleClassesGuard } from "./workspace/WorkspaceOverlays.jsx";
import { ConfirmHost } from "./ui/ConfirmDialog.jsx";
import {
  useWorkspaceStore,
  selectBusy,
  selectDevUrl,
  selectTrailingSlash,
  selectDevStatus,
  selectDevLog,
  selectDevDiag,
  selectCmsRel,
  selectContentName,
  selectCmsTick,
  selectCmsSettings,
  selectInPreview,
  selectPreviewSrc,
  selectDockHeight,
  selectCodeOpen,
  selectCodeFullscreen,
  selectCodeWin,
  selectCodeWinBuffer,
  selectFileText,
  selectTermOpen,
  selectInsertOpen,
  selectShortcutsOpen,
  selectCommandPaletteOpen,
  selectCreateRequest,
  selectAssetPick,
  selectWpCollectionMeta,
  selectVarsGroup,
  type WorkspaceStore,
} from "./workspace/useWorkspaceStore.ts";
import {
  useCanvasStore,
  useCanvasStoreEffects,
  selectDevice,
  selectBreakpoints,
  selectSpacingHover,
  selectRefreshKey,
  selectCanvasSeq,
  type CanvasStore,
} from './canvas/useCanvasStore';
import { useUndoShortcuts } from './page/useUndoShortcuts';
import {
  useSelectionStore,
  selectSelectedId,
  type SelectionStore,
} from './selection/useSelectionStore';
import {
  useGitStore,
  selectPreviewRef,
  selectPreviewInfo,
  selectCommitRequest,
  selectMergeConflict,
  selectBranchSwitch,
  selectBranchSwitchBusy,
  type GitStore,
} from "./git/useGitStore.ts";
import { useGitSync } from "./git/useGitSync.ts";
import { useIdeGlue } from "./ide/useIdeGlue.ts";
import { useCodeWindow } from "./workspace/useCodeWindow.ts";
import { useDevServer } from "./shell/useDevServer.ts";
import { usePreviewRecovery } from "./shell/usePreviewRecovery.ts";
import { usePageModel, type EditorPageState } from "./page/usePageModel";
import {
  usePageStore,
  usePageStoreEffects,
  useCollectionSamplesReset,
  selectProject,
  selectCurrentPage,
  selectEditStack,
  selectDynamicPaths,
  selectDynamicIndex,
  selectDynamicError,
  selectReloadSelectedId,
  selectReloadSelectedSeq,
  type ProjectRef,
  type CurrentPage,
  type PageStore,
  type OpenFileDeps,
} from './page/usePageStore';
import {
  loadProject as loadProjectUseCase,
  leaveProject as leaveProjectUseCase,
} from './page/use-cases/projectLifecycle.ts';
import {
  removeDeadQueries,
  type Insertable,
  type PageModel,
} from "./page/pageModel";
import { ipc } from "./ipc/ipc";
import { registerWaveOneHandlers } from "./shortcuts/waveOneHandlers.ts";
import { EditorLayout } from "./shell/EditorLayout.tsx";
import { useEditorSession } from "./shell/useEditorSession.ts";
import type { CodeWin } from "./workspace/useWorkspaceStore.ts";

registerWaveOneHandlers();

// ---------------------------------------------------------------------------
// App-local types
// ---------------------------------------------------------------------------

type PageStateMirror = {
  currentPage: CurrentPage | null;
  pageState: EditorPageState;
};

type ShowToastFn = (msg: string, kind?: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

// ---------------------------------------------------------------------------
// Module-level store action proxy functions — stay at module scope so the
// compositor does not subscribe to action identity.
// ---------------------------------------------------------------------------

const setSelectedId: SelectionStore['setSelectedId'] = (id) =>
  useSelectionStore.getState().setSelectedId(id);
const setRevealTick: SelectionStore['setRevealTick'] = (fn) =>
  useSelectionStore.getState().setRevealTick(fn);
const setClassFocus: SelectionStore['setClassFocus'] = (fn) =>
  useSelectionStore.getState().setClassFocus(fn);
const setContentFocus: SelectionStore['setContentFocus'] = (fn) =>
  useSelectionStore.getState().setContentFocus(fn);
const receiveClasses: SelectionStore['receiveClasses'] = (list) =>
  useSelectionStore.getState().receiveClasses(list);

const setDevice: CanvasStore['setDevice'] = (d) => useCanvasStore.getState().setDevice(d);
const updateBreakpoints: CanvasStore['updateBreakpoints'] = (next) =>
  useCanvasStore.getState().updateBreakpoints(next);
const setRenderedPaths: CanvasStore['setRenderedPaths'] = (paths) =>
  useCanvasStore.getState().setRenderedPaths(paths);
const setNodeStates: CanvasStore['setNodeStates'] = (states) =>
  useCanvasStore.getState().setNodeStates(states);
const setNodeClasses: CanvasStore['setNodeClasses'] = (classes) =>
  useCanvasStore.getState().setNodeClasses(classes);
const clearReports: CanvasStore['clearReports'] = () => useCanvasStore.getState().clearReports();
const setSpacingHover: CanvasStore['setSpacingHover'] = (hover) =>
  useCanvasStore.getState().setSpacingHover(hover);
const setRefreshKey: CanvasStore['setRefreshKey'] = (fn) =>
  useCanvasStore.getState().setRefreshKey(fn);
const bumpCanvasSeq: CanvasStore['bumpCanvasSeq'] = () => useCanvasStore.getState().bumpCanvasSeq();
const handleBreakpointSetBase: CanvasStore['setBaseBreakpointAction'] = (id) =>
  useCanvasStore.getState().setBaseBreakpointAction(id);
const handleBreakpointPause: CanvasStore['pauseBreakpointAction'] = (id, paused) =>
  useCanvasStore.getState().pauseBreakpointAction(id, paused);
const handleBreakpointDelete: CanvasStore['deleteBreakpointAction'] = (id) =>
  useCanvasStore.getState().deleteBreakpointAction(id);

const setTrailingSlash: WorkspaceStore['setTrailingSlash'] = (s) =>
  useWorkspaceStore.getState().setTrailingSlash(s);
const setCmsRel: WorkspaceStore['setCmsRel'] = (rel) => useWorkspaceStore.getState().setCmsRel(rel);
const setContentName: WorkspaceStore['setContentName'] = (name) =>
  useWorkspaceStore.getState().setContentName(name);
const bumpCmsTick: WorkspaceStore['bumpCmsTick'] = () =>
  useWorkspaceStore.getState().bumpCmsTick();
const setCmsSettings: WorkspaceStore['setCmsSettings'] = (open) =>
  useWorkspaceStore.getState().setCmsSettings(open);
const setInPreview: WorkspaceStore['setInPreview'] = (v) =>
  useWorkspaceStore.getState().setInPreview(v);
const setPreviewSrc: WorkspaceStore['setPreviewSrc'] = (src) =>
  useWorkspaceStore.getState().setPreviewSrc(src);
const setSharedDockHeight: WorkspaceStore['setDockHeight'] = (height) =>
  useWorkspaceStore.getState().setDockHeight(height);
const setBusy: WorkspaceStore['setBusy'] = (msg) => useWorkspaceStore.getState().setBusy(msg);
const setToast: WorkspaceStore['setToast'] = (t) => useWorkspaceStore.getState().setToast(t);
const openCode: WorkspaceStore['openCode'] = () => useWorkspaceStore.getState().openCode();
const closeCode: WorkspaceStore['closeCode'] = () => useWorkspaceStore.getState().closeCode();
const toggleCodeFullscreen: WorkspaceStore['toggleCodeFullscreen'] = () =>
  useWorkspaceStore.getState().toggleCodeFullscreen();
const setCodeWin: WorkspaceStore['setCodeWin'] = (win) =>
  useWorkspaceStore.getState().setCodeWin(win);
const setCodeWinBuffer: WorkspaceStore['setCodeWinBuffer'] = (buf) =>
  useWorkspaceStore.getState().setCodeWinBuffer(buf);
const openTerminal: WorkspaceStore['openTerminal'] = () =>
  useWorkspaceStore.getState().openTerminal();
const closeTerminal: WorkspaceStore['closeTerminal'] = () =>
  useWorkspaceStore.getState().closeTerminal();
const setInsertOpen: WorkspaceStore['setInsertOpen'] = (open) =>
  useWorkspaceStore.getState().setInsertOpen(open);
const setShortcutsOpen: WorkspaceStore['setShortcutsOpen'] = (open) =>
  useWorkspaceStore.getState().setShortcutsOpen(open);
const setCommandPaletteOpen: WorkspaceStore['setCommandPaletteOpen'] = (open) =>
  useWorkspaceStore.getState().setCommandPaletteOpen(open);
const bumpCreateRequest: WorkspaceStore['bumpCreateRequest'] = () =>
  useWorkspaceStore.getState().bumpCreateRequest();
const setAssetPick: WorkspaceStore['setAssetPick'] = (req) =>
  useWorkspaceStore.getState().setAssetPick(req);
const setWpCollectionMeta: WorkspaceStore['setWpCollectionMeta'] = (meta) =>
  useWorkspaceStore.getState().setWpCollectionMeta(meta);
const setVarsGroup: WorkspaceStore['setVarsGroup'] = (group) =>
  useWorkspaceStore.getState().setVarsGroup(group);
const setManagerView: WorkspaceStore['setView'] = (panel, view) =>
  useWorkspaceStore.getState().setView(panel, view);

const setDynamicPaths: PageStore['setDynamicPaths'] = (paths) =>
  usePageStore.getState().setDynamicPaths(paths);
const setInjectedRoutes: PageStore['setInjectedRoutes'] = (routes) =>
  usePageStore.getState().setInjectedRoutes(routes);
const setDynamicIndex: PageStore['setDynamicIndex'] = (fn) =>
  usePageStore.getState().setDynamicIndex(fn);
const setDynamicError: PageStore['setDynamicError'] = (err) =>
  usePageStore.getState().setDynamicError(err);

const setMergeConflict: GitStore['setMergeConflict'] = (conflict) =>
  useGitStore.getState().setMergeConflict(conflict);
const setBranchSwitch: GitStore['setBranchSwitch'] = (sw) =>
  useGitStore.getState().setBranchSwitch(sw);
const setBranchSwitchBusy: GitStore['setBranchSwitchBusy'] = (name) =>
  useGitStore.getState().setBranchSwitchBusy(name);
const bumpCommitRequest: GitStore['bumpCommitRequest'] = () =>
  useGitStore.getState().bumpCommitRequest();

function useWriteReloadedSelection(seq: number, id: string | null) {
  useEffect(() => {
    if (seq === 0) return;
    setSelectedId(id);
  }, [seq, id]);
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function App() {
  const selectedId = useSelectionStore(selectSelectedId);

  const device = useCanvasStore(selectDevice);
  const breakpoints = useCanvasStore(selectBreakpoints);
  const spacingHover = useCanvasStore(selectSpacingHover);
  const refreshKey = useCanvasStore(selectRefreshKey);
  const canvasSeq = useCanvasStore(selectCanvasSeq);

  const devUrl = useWorkspaceStore(selectDevUrl);
  const trailingSlash = useWorkspaceStore(selectTrailingSlash);
  const devStatus = useWorkspaceStore(selectDevStatus);
  const devLog = useWorkspaceStore(selectDevLog);
  const devDiag = useWorkspaceStore(selectDevDiag);
  const cmsRel = useWorkspaceStore(selectCmsRel);
  const contentName = useWorkspaceStore(selectContentName);
  const cmsTick = useWorkspaceStore(selectCmsTick);
  const cmsSettings = useWorkspaceStore(selectCmsSettings);
  const inPreview = useWorkspaceStore(selectInPreview);
  const previewSrc = useWorkspaceStore(selectPreviewSrc);
  const dockHeight = useWorkspaceStore(selectDockHeight);
  const busy = useWorkspaceStore(selectBusy);
  const codeOpen = useWorkspaceStore(selectCodeOpen);
  const codeFullscreen = useWorkspaceStore(selectCodeFullscreen);
  const codeWin = useWorkspaceStore(selectCodeWin);
  const codeWinBuffer = useWorkspaceStore(selectCodeWinBuffer);
  const fileText = useWorkspaceStore(selectFileText);
  const termOpen = useWorkspaceStore(selectTermOpen);
  const insertOpen = useWorkspaceStore(selectInsertOpen);
  const shortcutsOpen = useWorkspaceStore(selectShortcutsOpen);
  const commandPaletteOpen = useWorkspaceStore(selectCommandPaletteOpen);
  const createRequest = useWorkspaceStore(selectCreateRequest);
  const assetPick = useWorkspaceStore(selectAssetPick);
  const wpCollectionMeta = useWorkspaceStore(selectWpCollectionMeta);
  const varsGroup = useWorkspaceStore(selectVarsGroup);
  const leftTab = useWorkspaceStore((s) => s.manager.view);

  const project = usePageStore(selectProject);
  const currentPage = usePageStore(selectCurrentPage);
  const editStack = usePageStore(selectEditStack);
  const dynamicPaths = usePageStore(selectDynamicPaths);
  const dynamicIndex = usePageStore(selectDynamicIndex);
  const dynamicError = usePageStore(selectDynamicError);
  const reloadSelectedId = usePageStore(selectReloadSelectedId);
  const reloadSelectedSeq = usePageStore(selectReloadSelectedSeq);
  const scan = usePageStore((s) => s.scan);

  const previewRef = useGitStore(selectPreviewRef);
  const previewInfo = useGitStore(selectPreviewInfo);
  const commitRequest = useGitStore(selectCommitRequest);
  const mergeConflict = useGitStore(selectMergeConflict);
  const branchSwitch = useGitStore(selectBranchSwitch);
  const branchSwitchBusy = useGitStore(selectBranchSwitchBusy);

  const insertables = React.useMemo(
    () => [...scan.components, ...scan.layouts],
    [scan.components, scan.layouts],
  );

  // The path the canvas is on, kept where the preview toggle can read it.
  const livePathRef = useRef<string | null>(null);
  const liveUrlRef = useRef<string | null>(null);

  const pageStateRef = useRef<PageStateMirror>({
    currentPage: null,
    pageState: null,
  });
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const inPreviewRef = useRef(false);
  inPreviewRef.current = inPreview;

  const projectRef = useRef<ProjectRef | null>(null);
  projectRef.current = project;

  // selectPage is defined below (after openFileDepsRef); capture in a ref so
  // useDevServer doesn't need to be called after selectPage exists.
  const selectPageForDevServerRef = useRef<(p: { path: string; name: string; route: string }) => Promise<void>>(
    async () => { /* will be set before first use */ },
  );

  const showToast = useCallback<ShowToastFn>((msg, kind = "info") => {
    const toastKind = kind === "error" || kind === "success" || kind === "info" ? kind : "info";
    setToast({ msg, kind: toastKind as "error" | "success" | "info" });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const { startPreview, goToUrl } = useDevServer({
    showToast,
    selectPage: (page) => selectPageForDevServerRef.current(page),
  });
  usePreviewRecovery(livePathRef);

  const persistPage = usePageStore.getState().persistPage;
  const persistSource = usePageStore.getState().persistSource;

  const {
    pageState,
    setPageState,
    setProp,
    setProps,
    moveNode,
    removeNode,
    duplicateNode,
    setNodeText,
    renameProp,
    changeElementTag,
    setComment,
    toggleElseBranch,
    setFrontmatter,
    setExtraFrontmatter,
    setNodeContent,
    setNodeInline,
    undo,
    redo,
    historyTick,
    bumpHistoryTick,
    pushCommand,
    flushSave,
    dropPageHistory,
    applyMutation,
    setSource: setRawSource,
  } = usePageModel({
    insertables,
    showToast,
    persistPage,
    persistSource,
    setSelectedId: useSelectionStore.getState().setSelectedId,
  });

  pageStateRef.current = { currentPage, pageState };
  selectedIdRef.current = selectedId;

  const {
    openAssetFile,
    openSymbolFile,
    openImportFile,
    setAssetFileText,
    commitCodeWin,
  } = useCodeWindow({ showToast, pushCommand, bumpHistoryTick });

  // Open-file deps ref — always current, used at call time by lifecycle use-cases.
  const openFileDepsRef = useRef<OpenFileDeps>({
    flushSave,
    setPageState,
    setSelectedId: useSelectionStore.getState().setSelectedId,
    dropPageHistory,
    setRefreshKey: (fn) => useCanvasStore.getState().setRefreshKey(fn),
  });
  openFileDepsRef.current = {
    flushSave,
    setPageState,
    setSelectedId: useSelectionStore.getState().setSelectedId,
    dropPageHistory,
    setRefreshKey: (fn) => useCanvasStore.getState().setRefreshKey(fn),
  };

  const reloadFromDisk = useCallback(() =>
    usePageStore.getState().reloadFromDisk(openFileDepsRef.current),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  []);

  const {
    ideController,
    editorMode,
    ideMode,
    enterIdeMode,
    saveIdeBuffer,
    absToRel,
  } = useIdeGlue({ flushSave, showToast, reloadFromDisk });

  // Load-project deps ref
  const loadProjectDepsRef = useRef({
    showToast,
    setBusy,
    startPreview,
    setDevice: (d: string) => useCanvasStore.getState().setDevice(d),
    setManagerView: (panel: string, view: string) => useWorkspaceStore.getState().setView(panel as 'manager' | 'inspector', view),
    onTrailingSlash: (s: string) => setTrailingSlash(s),
  });
  loadProjectDepsRef.current = {
    showToast,
    setBusy,
    startPreview,
    setDevice: (d: string) => useCanvasStore.getState().setDevice(d),
    setManagerView: (panel: string, view: string) => useWorkspaceStore.getState().setView(panel as 'manager' | 'inspector', view),
    onTrailingSlash: (s: string) => setTrailingSlash(s),
  };

  const loadProject = useCallback(async (projectPath: string) => {
    const firstPage = await loadProjectUseCase(projectPath, loadProjectDepsRef.current);
    if (firstPage) await usePageStore.getState().selectPage(firstPage, openFileDepsRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectPage = useCallback((page: Parameters<PageStore['selectPage']>[0]) =>
    usePageStore.getState().selectPage(page, openFileDepsRef.current),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  []);

  const selectRoute = useCallback((entry: Parameters<PageStore['selectRoute']>[0]) =>
    usePageStore.getState().selectRoute(entry, openFileDepsRef.current),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  []);

  selectPageForDevServerRef.current = selectPage;

  usePageStoreEffects({
    setPageState,
    setSelectedId: useSelectionStore.getState().setSelectedId,
    pageStateRef,
    getSelectedId: () => useSelectionStore.getState().selectedId,
  });
  useWriteReloadedSelection(reloadSelectedSeq, reloadSelectedId);
  useCollectionSamplesReset();
  useCanvasStoreEffects({ projectPath: project?.path });

  // Named cross-store reaction: wire the canvas store once on mount.
  useEffect(() => {
    useCanvasStore.getState().wire({ pushCommand, showToast });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reopen a project that was open when the window reloaded.
  const reopenedRef = useRef(false);
  useEffect(() => {
    if (reopenedRef.current) return;
    reopenedRef.current = true;
    ipc.project
      .pending()
      .then((r) => {
        if (r.ok && typeof r.value === "string") void loadProject(r.value);
      })
      .catch(() => {});
  }, [loadProject]);

  // Menu: open/close project.
  useEffect(() => {
    const offClose = ipc.menu.on("closeProject", () => {
      if (usePageStore.getState().project) {
        void leaveProjectUseCase(null, { flushSave });
      }
    });
    const offOpen = ipc.menu.on("openProject", async () => {
      const openResult = await ipc.project.openDialog();
      const picked =
        openResult.ok && isRecord(openResult.value) ? openResult.value : null;
      const nextRaw = picked?.['projectPath'] || picked?.['path'] || null;
      const next = typeof nextRaw === "string" ? nextRaw : null;
      if (!next) return;
      if (!usePageStore.getState().project) {
        void loadProject(next);
        return;
      }
      void leaveProjectUseCase(next, { flushSave });
    });
    return () => {
      offClose?.();
      offOpen?.();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadProject]);

  const { refreshGit, previewCommit, exitCommitPreview } = useGitSync({
    project,
    refreshKey,
    showToast,
    setBusy,
  });

  // ---------------------------------------------------------------------------
  // useEditorSession — all callbacks, effects and panelCtx assembly
  // ---------------------------------------------------------------------------
  const session = useEditorSession({
    pageState,
    setPageState,
    setProp,
    setProps,
    moveNode,
    removeNode,
    duplicateNode,
    setNodeText,
    renameProp,
    changeElementTag,
    setComment,
    toggleElseBranch,
    setFrontmatter,
    setExtraFrontmatter,
    setNodeContent,
    setNodeInline,
    undo,
    redo,
    historyTick,
    bumpHistoryTick,
    pushCommand,
    flushSave,
    dropPageHistory,
    applyMutation,
    setSource: setRawSource,
    ideController,
    editorMode,
    ideMode,
    enterIdeMode,
    saveIdeBuffer,
    absToRel,
    openAssetFile,
    openSymbolFile,
    openImportFile,
    setAssetFileText,
    commitCodeWin,
    startPreview,
    goToUrl,
    refreshGit,
    previewCommit,
    exitCommitPreview,
    openFileDepsRef,
    pageStateRef,
    selectedIdRef,
    projectRef,
    showToast,
    reloadFromDisk,
    selectPage,
    selectRoute,
    loadProject,
    setBusy,
    insertables,
    liveUrlRef,
  });

  useUndoShortcuts({
    undo,
    redo,
    removeNode,
    duplicateNode,
    copyNode: session.copyNode,
    pasteNode: session.pasteNode,
    flushSave,
    showToast,
    pageStateRef,
    selectedIdRef,
    appModeRef: session.appModeRef,
    nodeClipboardRef: session.nodeClipboardRef,
    cmsOpenRef: session.cmsOpenRef,
    selectionKeysRef: session.selectionKeysRef,
    projectRef,
    setInsertOpen,
    requestConvertRef: { current: () => useWorkspaceStore.getState().setView("manager", "components") },
    canUnlinkNodeRef: { current: session.canUnlinkNode },
    unlinkNodeRef: { current: session.unlinkNode },
    openCodeDockRef: session.openCodeDockRef,
    setClassFocus,
  });

  // Welcome screen early return.
  if (!project) {
    return (
      <div className="app welcome-mode">
        <div className="titlebar">
          <span className="spacer" />
        </div>
        <WelcomeScreen
          onOpen={loadProject}
          setBusy={setBusy}
          showToast={showToast}
        />
        {busy && <BusyOverlay message={busy} />}
        <Toast />
        <StaleClassesGuard />
        <ConfirmHost />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Derived values for EditorLayout (computed here using session results)
  // ---------------------------------------------------------------------------

  function routeToPath(route: string | null | undefined, ts: string): string {
    if (!route || route === "/") return route || "/";
    if (ts === "always") return /\.[^/]+$/.test(route) ? route : route + "/";
    if (ts === "never") return route.replace(/\/$/, "");
    return route;
  }

  const { pageEntry, patternRoute, focusPath, focusOcc, focusWhole } = session;
  const dynamicEntry = dynamicPaths[dynamicIndex] || null;
  const rootFallback =
    !patternRoute && !scan.pages.length && devStatus === "on" ? "/" : null;
  const pageRoute = dynamicEntry
    ? dynamicEntry.route
    : patternRoute || rootFallback;
  const pageUrlPath = pageRoute ? routeToPath(pageRoute, trailingSlash) : null;
  livePathRef.current = pageUrlPath;
  const liveUrl = devUrl && pageUrlPath ? devUrl + pageUrlPath : null;
  liveUrlRef.current = liveUrl;
  const oldVersionUrl = previewInfo && pageUrlPath ? previewInfo.url + pageUrlPath : null;

  const isFileWin = codeWin?.kind === "file";
  // eslint-disable-next-line local/no-unvalidated-assertion
  const isStagedWin = isFileWin && !!(codeWin as CodeWin & { staged?: boolean })?.staged;
  const codeWinValue = isFileWin ? (isStagedWin ? (codeWinBuffer ?? fileText) : fileText) : null;

  return (
    <EditorLayout
      appMode={session.appMode}
      project={project}
      editorMode={editorMode}
      ideMode={ideMode}
      requestEditorMode={session.requestEditorMode}
      ideController={ideController}
      saveIdeBuffer={saveIdeBuffer}
      editStack={editStack}
      currentPage={currentPage}
      scan={scan}
      selectPage={selectPage}
      closeComponent={session.closeComponent}
      liveUrl={liveUrl}
      goToUrl={goToUrl}
      patternRoute={patternRoute}
      dynamicPaths={dynamicPaths}
      dynamicIndex={dynamicIndex}
      setDynamicIndex={setDynamicIndex}
      dynamicError={dynamicError}
      devUrl={devUrl}
      devStatus={devStatus}
      devLog={devLog}
      devDiag={devDiag}
      inPreview={inPreview}
      previewRef={previewRef}
      previewSrc={previewSrc}
      previewIframeRef={session.previewIframeRef}
      enterPreview={session.enterPreview}
      exitPreview={session.exitPreview}
      exitCommitPreview={exitCommitPreview}
      previewInfo={previewInfo}
      oldVersionUrl={oldVersionUrl}
      refreshKey={refreshKey}
      compassButtonRef={session.compassButtonRef}
      toursOpen={session.toursOpen}
      tourRunning={session.tourRunning}
      completedTourIds={session.completedTourIds}
      tourResolved={session.tourResolved}
      openTours={session.openTours}
      closeTours={session.closeTours}
      startTour={session.startTour}
      dismissTour={session.dismissTour}
      handleTourPrev={session.handleTourPrev}
      handleTourNext={session.handleTourNext}
      resetTours={session.resetTours}
      codeOpen={codeOpen}
      codeFullscreen={codeFullscreen}
      termOpen={termOpen}
      dockHeight={dockHeight}
      setSharedDockHeight={setSharedDockHeight}
      canvasSeq={canvasSeq}
      setRawSource={setRawSource}
      openImportFile={openImportFile}
      isFileWin={isFileWin}
      codeWin={codeWin}
      codeWinValue={codeWinValue}
      isStagedWin={isStagedWin}
      codeWinBuffer={codeWinBuffer}
      setAssetFileText={setAssetFileText}
      commitCodeWin={commitCodeWin}
      insertOpen={insertOpen}
      insertables={insertables}
      shortcutsOpen={shortcutsOpen}
      commandPaletteOpen={commandPaletteOpen}
      panelCtx={session.panelCtx}
      managerGroups={session.managerGroups}
      selectsComponentOrLayout={session.selectsComponentOrLayout}
      pageState={pageState}
      spacingHover={spacingHover}
      pageUrlPath={pageUrlPath}
      crumbs={session.crumbs}
      startPreview={startPreview}
      editedRel={session.editedRel}
      pathFor={session.pathFor}
      overlayInfo={session.overlayInfo}
      focusPath={focusPath}
      focusOcc={focusOcc}
      focusWhole={focusWhole}
      device={device}
      breakpoints={breakpoints}
      canvasHandlers={session.canvasHandlers}
      model={session.model}
      layoutNode={session.layoutNode}
      openComponent={session.openComponent}
      selectedId={selectedId}
      leftTab={leftTab}
      varsGroup={varsGroup}
      pushCommand={pushCommand}
      contentName={contentName}
      wpCollectionMeta={wpCollectionMeta}
      cmsRel={cmsRel}
      cmsSettings={cmsSettings}
      bumpCmsTick={bumpCmsTick}
      commitRequest={commitRequest}
      reloadFromDisk={reloadFromDisk}
      refreshGit={refreshGit}
      showToast={showToast}
      flushSave={flushSave}
      mergeConflict={mergeConflict}
      branchSwitch={branchSwitch}
      branchSwitchBusy={branchSwitchBusy}
      busy={busy}
      nodeInlineSet={setNodeInline}
    />
  );
}
