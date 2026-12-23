import { MSG } from '../../shared/canvasProtocol.ts';
import React, {
  useCallback,
  useRef,
} from "react";
import { useExternalSync, useSubscription } from "../framework";
import './Panel.css';
import './manager-views.css';
import '../features/style-panel/utilities.css';
import WelcomeScreen from "./welcome/WelcomeScreen.jsx";
import WpWizard from "../features/wordpress/WpWizard.tsx";
import { registeredFeatureIds } from "./loadFeatures.ts";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { useCanvasStore, useCanvasStoreEffects } from '../client/canvas/useCanvasStore';
import { useUndoShortcuts } from '../features/pages/useUndoShortcuts';
import { anchorId, selectAnchorId, useSelectionStore } from '../client/selection/useSelectionStore';
import { useGitStore } from "../client/git/useGitStore.ts";
import { useGitSync } from "../features/git/useGitSync.ts";
import { useIdeGlue } from "../features/ide/useIdeGlue.ts";
import { useCodeWindow } from "./useCodeWindow.ts";
import { useDevServer } from "./useDevServer.ts";
import { usePreviewRecovery } from "./usePreviewRecovery.ts";
import { routeToPath } from "./usePreviewMode.ts";
import { usePageModel, type EditorPageState } from "../features/pages/usePageModel";
import {
  usePageStore,
  usePageStoreEffects,
  selectProject,
  selectCurrentPage,
  selectDynamicPaths,
  selectDynamicIndex,
  filePathOf,
  type ProjectRef,
  type CurrentPage,
  type PageStore,
  type OpenFileDeps,
} from '../client/page/usePageStore';
import {
  loadProject as loadProjectUseCase,
  leaveProject as leaveProjectUseCase,
} from '../features/pages/use-cases/projectLifecycle.ts';
import { applyDockSource } from '../features/pages/use-cases/applyDockSource.ts';
import { classesUsedElsewhere, dropClassRules } from '../features/pages/use-cases/elementClassSheets.ts';
import { parseLocalImports } from '../features/code/codeDockBinding.ts';
import { registerDockDraftGate, releaseDockDraft, setDockDraft } from '../features/code/dockDraft.ts';
import { registerLocalImportParser } from '../primitives/ui/localImports.ts';
import { confirmDialog } from '../primitives/ui/ConfirmDialog.tsx';
import { tellCanvas } from './canvas/canvasQuery.js';
import { pageRepo } from '../platform/pageRepo';
import { styleRepo } from '../platform/styleRepo';
import { ipc } from "../platform/ipc";
import { registerWaveOneHandlers } from "./shortcuts/waveOneHandlers.ts";
import { invoke } from "./shortcuts/commandRegistry.ts";
import { INSPECTOR_MENU_IDS, MANAGER_MENU_IDS } from "../../shared/shortcuts/registry.ts";
import { EditorLayout } from "./EditorLayout.tsx";
import { BaseOverlays } from "./EditorOverlays.tsx";
import { useEditorSession } from "./useEditorSession.ts";

registerWaveOneHandlers();

type PageStateMirror = {
  currentPage: CurrentPage | null;
  pageState: EditorPageState;
};

type ShowToastFn = (msg: string, kind?: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

registerLocalImportParser(parseLocalImports);

const setSelectedId = (id: string | null) => useSelectionStore.getState().setSelectedId(id);
const setBusy = (msg: string | null) => useWorkspaceStore.getState().setBusy(msg);
const setInsertOpen = (open: boolean) => useWorkspaceStore.getState().setInsertOpen(open);

function useWriteReloadedSelection() {
  useSubscription(
    () =>
      usePageStore.subscribe((next, prev) => {
        if (next.reloadSelectedSeq !== prev.reloadSelectedSeq) setSelectedId(next.reloadSelectedId);
      }),
    [],
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function App() {
  const selectedId = useSelectionStore(selectAnchorId);
  const refreshKey = useCanvasStore((s) => s.refreshKey);
  const devUrl = useWorkspaceStore((s) => s.devUrl);
  const trailingSlash = useWorkspaceStore((s) => s.trailingSlash);
  const devStatus = useWorkspaceStore((s) => s.devStatus);

  const project = usePageStore(selectProject);
  const currentPage = usePageStore(selectCurrentPage);
  const dynamicPaths = usePageStore(selectDynamicPaths);
  const dynamicIndex = usePageStore(selectDynamicIndex);
  const scan = usePageStore((s) => s.scan);
  const previewInfo = useGitStore((s) => s.previewInfo);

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

  const projectRef = useRef<ProjectRef | null>(null);
  projectRef.current = project;

  // selectPage is defined below (after openFileDepsRef); capture in a ref so
  // useDevServer doesn't need to be called after selectPage exists.
  const selectPageForDevServerRef = useRef<(p: { path: string; name: string; route: string }) => Promise<void>>(
    async () => { /* will be set before first use */ },
  );

  const showToast = useCallback<ShowToastFn>((msg, kind = "info") => {
    const toastKind = kind === "error" || kind === "success" || kind === "info" ? kind : "info";
    useWorkspaceStore.getState().setToast({ msg, kind: toastKind });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => useWorkspaceStore.getState().setToast(null), 5000);
  }, []);

  const { startPreview, goToUrl } = useDevServer({
    showToast,
    selectPage: (page) => selectPageForDevServerRef.current(page),
  });
  usePreviewRecovery(livePathRef);

  const persistPage = usePageStore.getState().persistPage;
  const persistSource = usePageStore.getState().persistSource;
  const reloadFromDiskRef = useRef<() => Promise<void>>(async () => {});

  const {
    pageState,
    setPageState,
    setProp,
    setProps,
    moveNode,
    removeNode,
    removeNodes,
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
    historySteps,
    goTo,
    historyTick,
    bumpHistoryTick,
    pushCommand,
    flushSave,
    cancelPendingSave,
    dropPageHistory,
    applyMutation,
    setSource: setRawSource,
  } = usePageModel({
    insertables,
    showToast,
    persistPage,
    persistSource,
    reloadFromDisk: () => reloadFromDiskRef.current(),
    setSelectedId: useSelectionStore.getState().setSelectedId,
    dropClassRules: (gone) =>
      dropClassRules(styleRepo, classesUsedElsewhere(filePathOf(pageStateRef.current.currentPage)), projectRef.current?.path, gone),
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

  // Code-dock Apply: write raw + re-read on editable pages (#723).
  const applyDockSourceDeps = {
    getPageState: () => pageStateRef.current.pageState,
    setPageState,
    pageRepo,
    setSource: setRawSource,
    cancelPendingSave,
    pushCommand,
    bumpHistoryTick,
    patchCanvas: () => { tellCanvas({ type: MSG.patchNow }); },
    showToast,
  };
  const applyDockSourceDepsRef = useRef(applyDockSourceDeps);
  applyDockSourceDepsRef.current = applyDockSourceDeps;
  const onApplyDockSource = useCallback((src: string) => {
    void applyDockSource(applyDockSourceDepsRef.current, src);
  }, []);
  useSubscription(() => {
    registerDockDraftGate({
      liveSource: () => pageStateRef.current.pageState?.source,
      liveCanvasSeq: () => useCanvasStore.getState().canvasSeq,
      apply: (text) => applyDockSource(applyDockSourceDepsRef.current, text),
      ask: async (conflict) => {
        const answer = await confirmDialog({
          title: 'Apply code dock edits?',
          body: conflict
            ? 'The page changed since you started editing here. Apply anyway and overwrite it, discard the dock edits, or stay.'
            : 'The code dock has edits that are not applied yet.',
          confirmLabel: 'Apply',
          secondaryLabel: 'Discard',
          cancelLabel: 'Cancel',
          danger: conflict,
        });
        if (answer === true) return 'apply';
        if (answer === 'secondary') return 'discard';
        return 'cancel';
      },
    });
    return () => registerDockDraftGate(null);
  }, []);

  // Open-file deps ref — always current, used at call time by lifecycle use-cases.
  const openFileDeps: OpenFileDeps = {
    flushSave,
    setPageState,
    setSelectedId: useSelectionStore.getState().setSelectedId,
    dropPageHistory,
    setRefreshKey: (fn) => useCanvasStore.getState().setRefreshKey(fn),
    releaseDockDraft,
  };
  const openFileDepsRef = useRef<OpenFileDeps>(openFileDeps);
  openFileDepsRef.current = openFileDeps;

  const reloadFromDisk = useCallback(() =>
    usePageStore.getState().reloadFromDisk(openFileDepsRef.current),
  []);
  reloadFromDiskRef.current = reloadFromDisk;

  const {
    ideController,
    editorMode,
    ideMode,
    enterIdeMode,
    saveIdeBuffer,
    absToRel,
  } = useIdeGlue({ flushSave, showToast, reloadFromDisk, releaseDockDraft, setDockDraft });

  // Load-project deps ref
  const setManagerView = (panel: string, view: string) => {
    if (panel === 'manager' || panel === 'inspector') useWorkspaceStore.getState().setView(panel, view);
  };
  const loadProjectDeps = {
    showToast,
    setBusy,
    startPreview,
    showBaseBreakpoint: () => useCanvasStore.getState().showBaseBreakpoint(),
    setManagerView,
    onTrailingSlash: (s: string) => useWorkspaceStore.getState().setTrailingSlash(s),
  };
  const loadProjectDepsRef = useRef(loadProjectDeps);
  loadProjectDepsRef.current = loadProjectDeps;

  const loadProject = useCallback(async (projectPath: string) => {
    const firstPage = await loadProjectUseCase(projectPath, loadProjectDepsRef.current);
    if (firstPage) await usePageStore.getState().selectPage(firstPage, openFileDepsRef.current);
  }, []);

  const selectPage = useCallback((page: Parameters<PageStore['selectPage']>[0]) =>
    usePageStore.getState().selectPage(page, openFileDepsRef.current),
  []);

  const selectRoute = useCallback((entry: Parameters<PageStore['selectRoute']>[0]) =>
    usePageStore.getState().selectRoute(entry, openFileDepsRef.current),
  []);

  selectPageForDevServerRef.current = selectPage;

  usePageStoreEffects({
    setPageState,
    setSelectedId: useSelectionStore.getState().setSelectedId,
    pageStateRef,
    getSelectedId: () => anchorId(useSelectionStore.getState().selectedIds),
  });
  useWriteReloadedSelection();
  useCanvasStoreEffects({ projectPath: project?.path });

  // Named cross-store reaction: wire the canvas store once on mount.
  useExternalSync(() => {
    useCanvasStore.getState().wire({ pushCommand, showToast });
  }, []);

  // Reopen a project that was open when the window reloaded.
  const reopenedRef = useRef(false);
  useExternalSync(() => {
    if (reopenedRef.current) return;
    reopenedRef.current = true;
    ipc.project
      .pending()
      .then((r) => {
        if (r.ok && typeof r.value === "string") void loadProject(r.value);
      })
      .catch(() => {});
  }, [loadProject]);

  // Menu: inspector and manager panels. Tours already has its own listener.
  useSubscription(() => {
    const ids = [...MANAGER_MENU_IDS, ...INSPECTOR_MENU_IDS].filter((id) => id !== "showTours");
    const offs = ids.map((id) => ipc.menu.on(id, () => invoke(id)));
    return () => {
      for (const off of offs) off();
    };
  }, []);

  // Menu: open/close project.
  useSubscription(() => {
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
    removeNodes,
    setNodeText,
    renameProp,
    changeElementTag,
    setComment,
    toggleElseBranch,
    setFrontmatter,
    setExtraFrontmatter,
    setNodeContent,
    setNodeInline,
    historyTick,
    pushCommand,
    flushSave,
    applyMutation,
    setSource: setRawSource,
    ideController,
    enterIdeMode,
    saveIdeBuffer,
    absToRel,
    openAssetFile,
    openSymbolFile,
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
    setBusy,
    insertables,
    livePathRef,
    liveUrlRef,
  });

  useUndoShortcuts({
    undo,
    redo,
    removeNodes,
    duplicateNode: session.duplicateNode,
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
    requestConvertRef: session.requestConvertRef,
    canUnlinkNodeRef: { current: session.canUnlinkNode },
    unlinkNodeRef: { current: session.unlinkNode },
    openCodeDockRef: session.openCodeDockRef,
    setNodesHidden: session.setNodesHidden,
    moveStructure: session.moveStructure,
    wrapInDiv: session.wrapInDiv,
  });

  // The URL the canvas is on: the selected dynamic entry, else the page's
  // route, else "/" for a project with no pages yet.
  const patternRoute = session.view.patternRoute;
  const dynamicEntry = dynamicPaths[dynamicIndex] || null;
  const rootFallback = !patternRoute && !scan.pages.length && devStatus === "on" ? "/" : null;
  const pageRoute = dynamicEntry ? dynamicEntry.route : patternRoute || rootFallback;
  const pageUrlPath = pageRoute ? routeToPath(pageRoute, trailingSlash) : null;
  livePathRef.current = pageUrlPath;
  const liveUrl = devUrl && pageUrlPath ? devUrl + pageUrlPath : null;
  liveUrlRef.current = liveUrl;

  if (!project) {
    return (
      <div className="app welcome-mode">
        <div className="titlebar">
          <span className="titlebar__spacer" />
        </div>
        <WelcomeScreen
          onOpen={loadProject}
          setBusy={setBusy}
          showToast={showToast}
          registeredFeatureIds={registeredFeatureIds}
          WpWizard={WpWizard}
        />
        <BaseOverlays />
      </div>
    );
  }

  return (
    <EditorLayout
      session={session}
      project={project}
      pageState={pageState}
      insertables={insertables}
      editorMode={editorMode}
      ideMode={ideMode}
      ideController={ideController}
      saveIdeBuffer={saveIdeBuffer}
      liveUrl={liveUrl}
      pageUrlPath={pageUrlPath}
      oldVersionUrl={previewInfo && pageUrlPath ? previewInfo.url + pageUrlPath : null}
      goToUrl={goToUrl}
      startPreview={startPreview}
      exitCommitPreview={exitCommitPreview}
      selectPage={selectPage}
      pushCommand={pushCommand}
      history={{ steps: historySteps, undo, redo, goTo }}
      applyDockSource={onApplyDockSource}
      setNodeInline={setNodeInline}
      openImportFile={openImportFile}
      setAssetFileText={setAssetFileText}
      commitCodeWin={commitCodeWin}
      showToast={showToast}
      flushSave={flushSave}
      reloadFromDisk={reloadFromDisk}
      refreshGit={refreshGit}
      cancelPendingSave={cancelPendingSave}
      getPageState={() => pageStateRef.current.pageState}
      setPageState={setPageState}
      patchCanvas={() => { tellCanvas({ type: MSG.patchNow }); }}
    />
  );
}
