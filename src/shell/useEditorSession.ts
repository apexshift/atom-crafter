// consumer: compositor hook — editor session callbacks, effects, and panelCtx assembly (#705)
/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useCallback, useEffect, useMemo, useRef } from "react";
import {
  isInlineRun,
  noteText,
} from "../drag/treeSelection.js";
import { checkEditable } from "../canvas/checkEditable.js";
import {
  liveClassesById as classesByNodeId,
  rendersOwnElement,
} from "../class/liveClasses.js";
import {
  PROP_SCHEMA_TAB,
  onPropSchemaGateEnter,
  onPropSchemaGateLeave,
} from "../panels/propSchemaGate.ts";
import {
  mergeBranchAction,
  deleteBranchAction,
} from "../git/gitActions.js";
import { confirmDialog } from "../ui/ConfirmDialog.jsx";
import { railGroups } from "../ui/managerGroups.ts";
import {
  useWorkspaceStore,
  selectPanelView,
} from "../workspace/useWorkspaceStore.ts";
import {
  usePageStore,
  type OpenFileDeps,
  type CurrentPage,
  type DynamicEntry,
} from "../page/usePageStore";
import { useCanvasStore } from "../canvas/useCanvasStore";
import { useSelectionStore } from "../selection/useSelectionStore";
import {
  useGitStore,
  selectGitInfo,
} from "../git/useGitStore.ts";
import { useCanvasActionHandlers } from "../canvas/useCanvasActionHandlers.js";
import { propsForExtraction } from "../component-model/extractProps.js";
import { cleanError } from "./cleanError.js";
import type { EditorPageState, MutationResult } from "../page/usePageModel";
import {
  removeDeadQueries,
  ensureCollectionQuery as ensureCollectionQueryModel,
  serializeImportLines,
  type Node,
  type PageModel,
  type Insertable,
  type ImportPaths,
  type MoveTarget,
  type PropValue,
} from "../page/pageModel";
import { ipc } from "../ipc/ipc";
import { pageRepo } from "../repos/pageRepo";
import { elementLabel } from "../class/classNames.js";
import {
  canConvertNode as nodeCanConvert,
  canUnlinkNode as nodeCanUnlink,
} from "../page/use-cases/eligibility.ts";
import { convertToComponent } from "../page/use-cases/convertToComponent.ts";
import { unlinkComponentInstance } from "../page/use-cases/unlinkComponent.ts";
import {
  createPage as createPageUseCase,
  deletePage as deletePageUseCase,
  movePage as movePageUseCase,
} from "../page/use-cases/pageCrud.ts";
import {
  createFolder as createFolderUseCase,
  renameFolder as renameFolderUseCase,
  deleteFolder as deleteFolderUseCase,
} from "../page/use-cases/folderCrud.ts";
import {
  addClassToNode as addClassToNodeUseCase,
  setAssetProp as setAssetPropUseCase,
  insertComponent as insertComponentUseCase,
  copyNode as copyNodeUseCase,
  pasteNode as pasteNodeUseCase,
  changeNodeKind as changeNodeKindUseCase,
  changeLayout as changeLayoutUseCase,
  type NodeClipboard,
} from "../page/use-cases/structureEdits.ts";
import {
  autoQueryName,
  collectionsInScope,
  namesInScope,
  referencesInScope,
  QUERY_MARK,
} from "../page/dataSuggest.js";
import {
  ASTRO_ASSETS,
  astroAsset as astroAssetDef,
} from "../asset/astroAssets.js";
import { thenBranch } from "../git/branches.js";
import { namesIn } from "../class/classAttr.js";
import { toComponentName } from "../component-model/componentName.js";
import { useInstanceProps } from "../selection/useInstanceProps.js";
import { isDataBound } from "../component-model/bindings.js";
import { clientDirectiveOf } from "../panels/astroMeta.ts";
import { asPageNode } from "../panels/panelAdapters.ts";
import {
  getElementSchema,
  HTML_TAGS,
} from "../schema/elementSchemas.js";
import {
  findParentList,
  findParentNode,
  loopVarsAt,
  holdsInlineText,
} from "../page/pageModelQueries.js";
import { type EditorPanelContextValue } from "../panels/editorPanelContext.tsx";
import {
  MODAL_SELECTOR,
  matchEvent,
} from "../shortcuts/matcher";
import { BY_ID as TOUR_BY_ID } from "../../shared/tours/tours.ts";
import { resolveStep } from "../tours/tourEngine.ts";
import { useTourStore, _tourCompletionStore } from "../tours/useTourStore.ts";
import { useTourSync } from "../tours/useTourSync.ts";
import { onAssetRequest, clearAssetRequest } from "../asset/assetPick.js";
import { setSoundEnabled } from "../ui/sound.js";
import { commandIsActive } from "../shortcuts/matcher";
import { isInlineOnly } from "../ui/RichContent.jsx";
import type { CollectionInfo } from "../page/dataSuggest.js";
import type {
  PaletteComponent,
  ComponentUsageResult,
} from "../panels/PalettePanel.tsx";
import type { ScanPage } from "../panels/PagesPanel.tsx";
import type {
  WireConflictResult,
  WireMergeClash,
  ConflictChoices,
} from "../panels/gitConflictModel.ts";
import type { MergeConflictPayload } from "../git/gitActions.js";
import type { GitResolveMergeRequest } from "../ipc/ipc";
import type { AppSpacingHover } from "../canvas/useCanvasStore";
import type { TourResolved } from "../tours/useTourStore.ts";

// ---------------------------------------------------------------------------
// Local type aliases (mirrors from App.tsx)
// ---------------------------------------------------------------------------

type ScanComponent = PaletteComponent &
  Insertable & {
    props?: unknown;
    rest?: boolean;
    htmlBase?: string;
    [key: string]: unknown;
  };

type ComponentUsage = ComponentUsageResult;

type CreatedComponent = {
  path: string;
  rel?: string;
  name?: string;
  [key: string]: unknown;
};

type PageStateMirror = {
  currentPage: CurrentPage | null;
  pageState: EditorPageState;
};

type ShowToastFn = (msg: string, kind?: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

function isWireMergeClash(value: unknown): value is WireMergeClash {
  if (!value || typeof value !== "object") return false;
  return typeof Reflect.get(value, "path") === "string";
}

function asWireConflict(value: MergeConflictPayload): WireConflictResult | null {
  if (value.conflicted !== true) return null;
  if (typeof value.branch !== "string" || typeof value.from !== "string") return null;
  const filesUnknown: unknown = Reflect.get(value, "files");
  if (!Array.isArray(filesUnknown)) return null;
  const files: WireMergeClash[] = [];
  for (const item of filesUnknown) {
    if (!isWireMergeClash(item)) return null;
    files.push(item);
  }
  const result: WireConflictResult = {
    ok: false,
    conflicted: true,
    branch: value.branch,
    from: value.from,
    files,
  };
  if (value.deleteAfter === true) result.deleteAfter = true;
  return result;
}

// ---------------------------------------------------------------------------
// Tree helpers (duplicated from App.tsx for self-containedness)
// ---------------------------------------------------------------------------

function findNodeById(nodes: Node[] | null | undefined, id: string): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (Array.isArray(node.children)) {
      const found: Node | null = findNodeById(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

function pathOfNode(nodes: Node[], id: string, trail: number[] = []): number[] | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    if (n.id === id) return [...trail, i];
    if (Array.isArray(n.children)) {
      const p: number[] | null = pathOfNode(n.children, id, [...trail, i]);
      if (p) return p;
    }
  }
  return null;
}

function ancestorChain(nodes: Node[], id: string, trail: Node[] = []): Node[] | null {
  for (const node of nodes) {
    if (node.id === id) return [...trail, node];
    if (Array.isArray(node.children)) {
      const r: Node[] | null = ancestorChain(node.children, id, [...trail, node]);
      if (r) return r;
    }
  }
  return null;
}

function nodeAtPath(nodes: Node[] | null | undefined, trail: number[]): Node | null {
  let list: Node[] | null | undefined = nodes;
  let node: Node | null = null;
  for (const i of trail) {
    node = list?.[i] ?? null;
    if (!node) return null;
    list = Array.isArray(node.children) ? node.children : [];
  }
  return node;
}

function definitionOf(model: PageModel, node: Node, insertables: Insertable[]): Insertable | null {
  const byName = insertables.find((c: Insertable) => c.name === node.name);
  if (byName) return byName;
  const imp = (model.imports || []).find((i) => i.name === node.name);
  const base = imp?.path.split("/").pop()?.replace(/\.astro$/i, "");
  return (base && insertables.find((c: Insertable) => c.name === base)) || null;
}

// ---------------------------------------------------------------------------
// Dep / result types
// ---------------------------------------------------------------------------

export type EditorSessionDeps = {
  // from usePageModel
  pageState: EditorPageState;
  setPageState: (s: EditorPageState) => void;
  setProp: (nodeId: string, propName: string, value: PropValue | undefined, immediate?: boolean | "live") => void;
  setProps: (nodeId: string, patch: Record<string, PropValue | undefined>, immediate?: boolean | "live") => void;
  moveNode: (nodeId: string, target: MoveTarget) => void;
  removeNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  setNodeText: (nodeId: string, value: string, renames?: { from: string; to: string }[], immediate?: boolean | "live") => void;
  renameProp: (nodeId: string, oldName: string, newName: string) => void;
  changeElementTag: (nodeId: string, newTag: string) => void;
  setComment: (nodeId: string, text: string) => void;
  toggleElseBranch: (nodeId: string, want: boolean) => void;
  setFrontmatter: (val: string) => void;
  setExtraFrontmatter: (val: string) => void;
  setNodeContent: (nodeId: string, value: string) => void;
  setNodeInline: (nodeId: string, kids: Node[]) => void;
  undo: () => void;
  redo: () => void;
  historyTick: number;
  bumpHistoryTick: () => void;
  pushCommand: (cmd: any) => void;
  flushSave: () => Promise<void>;
  dropPageHistory: () => void;
  applyMutation: (fn: (m: PageModel) => MutationResult) => void;
  setSource: (src: string) => void;
  // from useIdeGlue
  ideController: any;
  editorMode: string;
  ideMode: boolean;
  enterIdeMode: () => Promise<void>;
  saveIdeBuffer: () => Promise<void>;
  absToRel: (abs: string) => string;
  // from useCodeWindow
  openAssetFile: (params: { rel: string; name: string }) => Promise<void>;
  openSymbolFile: (name: string, frontmatter: string) => Promise<boolean>;
  openImportFile: (spec: string) => Promise<void>;
  setAssetFileText: (text: string) => void;
  commitCodeWin: (typed?: string) => void;
  // from useDevServer
  startPreview: any;
  goToUrl: (typed: string) => void;
  // from useGitSync
  refreshGit: () => Promise<any>;
  previewCommit: (commit: any) => Promise<void>;
  exitCommitPreview: () => void;
  // refs / stable callbacks from App
  openFileDepsRef: React.RefObject<OpenFileDeps>;
  pageStateRef: React.RefObject<PageStateMirror>;
  selectedIdRef: React.RefObject<string | null>;
  projectRef: React.RefObject<{ path: string } | null>;
  showToast: ShowToastFn;
  reloadFromDisk: () => Promise<void>;
  selectPage: (page: Parameters<ReturnType<typeof usePageStore.getState>['selectPage']>[0]) => Promise<void>;
  selectRoute: (entry: Parameters<ReturnType<typeof usePageStore.getState>['selectRoute']>[0]) => Promise<void>;
  loadProject: (projectPath: string) => Promise<void>;
  setBusy: (msg: string | null) => void;
  // store values
  insertables: (Insertable & { hasRest?: boolean })[];
  /** Live dev-server URL of the current page; the compositor keeps it current. */
  liveUrlRef: React.RefObject<string | null>;
};

export type EditorSessionResult = {
  // canvas handlers
  canvasHandlers: ReturnType<typeof useCanvasActionHandlers>;
  // panelCtx
  panelCtx: EditorPanelContextValue;
  // manager rail groups
  managerGroups: ReturnType<typeof railGroups>;
  // selectsComponentOrLayout
  selectsComponentOrLayout: boolean;
  // tour state
  toursOpen: boolean;
  completedTourIds: ReadonlySet<string>;
  tourRunning: boolean;
  activeTourId: string | null;
  tourStepIndex: number;
  tourResolved: TourResolved | null;
  openTours: () => void;
  closeTours: () => void;
  startTour: (id: string) => void;
  dismissTour: () => void;
  handleTourPrev: () => void;
  handleTourNext: ReturnType<typeof useTourSync>["handleTourNext"];
  resetTours: () => void;
  compassButtonRef: React.RefObject<HTMLButtonElement | null>;
  // appMode
  appMode: { preview: boolean; cms: boolean; codeDock: boolean; codeFullscreen: boolean; drilledIn: boolean };
  appModeRef: React.RefObject<{ preview: boolean; cms: boolean; codeDock: boolean; codeFullscreen: boolean; drilledIn: boolean }>;
  // openCodeDock ref
  openCodeDockRef: React.RefObject<(() => boolean) | null>;
  // selectionKeysRef
  selectionKeysRef: React.RefObject<string[]>;
  nodeClipboardRef: React.RefObject<NodeClipboard | null>;
  cmsOpenRef: React.RefObject<boolean>;
  // computed values
  model: PageModel | null | undefined;
  frontmatterCode: string;
  liveClassesById: Map<string, string[]> | null;
  editedRel: string | null;
  openFileSrcRel: string | null;
  crumbs: { id: string; label: string }[];
  emptyNodeIds: Set<string> | null;
  stateIds: { hidden: Set<string>; inert: Set<string> };
  selectedNode: Node | null;
  selectedSchema: { name: string; [key: string]: unknown }[];
  slotOptions: string[] | null;
  loopContext: { frontmatter: string; imports: { name: string; path: string }[]; ancestorHeads: string[] } | null;
  bindContext: unknown;
  linkContext: unknown;
  tagOptions: { name: string; kind?: string }[];
  createFrom: { name?: string; label?: string; props?: unknown[]; reason?: string } | null;
  currentLayoutName: string;
  layoutNode: Node | null;
  nestedTrail: { definitionLabel: string; instanceLabel: string } | null;
  openNestedSchema: () => void;
  pageEntry: CurrentPage | null;
  patternRoute: string | null | undefined;
  focusPath: string | null | undefined;
  focusOcc: number;
  focusWhole: boolean;
  // callbacks
  leaveIdeMode: () => Promise<void>;
  requestEditorMode: (next: string) => Promise<void>;
  toggleIdeMode: () => Promise<void>;
  openComponent: (name: string, hostPath?: string | null, hostOcc?: number, filePath?: string | null) => Promise<void>;
  closeComponent: () => Promise<void>;
  endAssetPick: (picked?: boolean | Event) => void;
  enterPreview: () => void;
  exitPreview: () => void;
  createPage: (name: string, layoutName?: string | null) => Promise<void>;
  deletePage: (page: ScanPage) => Promise<void>;
  movePageTo: (page: { path: string; name: string }, to: string) => Promise<void>;
  createPageFolder: () => Promise<string | null | undefined>;
  renamePageFolder: (from: string, to: string) => Promise<void>;
  deletePageFolder: (dir: string, pageCount: number) => Promise<void>;
  addComponent: (name: string, target: MoveTarget) => Promise<void>;
  resolveImportPath: (targetPath: string) => Promise<ImportPaths>;
  copyNode: (nodeId: string) => void;
  pasteNode: () => Promise<void>;
  addClassToNode: (nodeId: string, className: string) => void;
  changeNodeKind: (nodeId: string, newTag: string) => Promise<boolean>;
  changeLayout: (layoutName: string) => Promise<void>;
  deleteComponent: (comp: ScanComponent) => Promise<void>;
  componentUsage: (comp: PaletteComponent) => Promise<ComponentUsageResult>;
  pageInstancesOf: (name: string) => { id: string }[];
  canConvertNode: (nodeId: string) => boolean;
  convertNode: (nodeId: string) => void;
  canUnlinkNode: (nodeId: string) => boolean;
  unlinkNode: (nodeId: string) => Promise<void>;
  propsNeededFor: (model: PageModel, node: Node) => unknown[];
  pathFor: (id: string | null | undefined) => string | null;
  overlayInfo: (p: string) => unknown;
  openCodeDock: () => boolean;
  previewIframeRef: React.RefObject<HTMLIFrameElement | null>;
};

// ---------------------------------------------------------------------------
// The hook
// ---------------------------------------------------------------------------

export function useEditorSession(deps: EditorSessionDeps): EditorSessionResult {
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
  } = deps;

  // ---------------------------------------------------------------------------
  // Store subscriptions needed locally
  // ---------------------------------------------------------------------------
  const selectedId = useSelectionStore((s) => s.selectedId);
  const leftTab = useWorkspaceStore(selectPanelView("manager"));
  const devUrl = useWorkspaceStore((s) => s.devUrl);
  const devStatus = useWorkspaceStore((s) => s.devStatus);
  const inPreview = useWorkspaceStore((s) => s.inPreview);
  const previewSrc = useWorkspaceStore((s) => s.previewSrc);
  const codeOpen = useWorkspaceStore((s) => s.codeOpen);
  const codeFullscreen = useWorkspaceStore((s) => s.codeFullscreen);
  const trailingSlash = useWorkspaceStore((s) => s.trailingSlash);
  const cmsRel = useWorkspaceStore((s) => s.cmsRel);
  const contentName = useWorkspaceStore((s) => s.contentName);
  const wpCollectionMeta = useWorkspaceStore((s) => s.wpCollectionMeta);

  const scan = usePageStore((s) => s.scan);
  const project = usePageStore((s) => s.project);
  const currentPage = usePageStore((s) => s.currentPage);
  const editStack = usePageStore((s) => s.editStack);
  const dynamicPaths = usePageStore((s) => s.dynamicPaths);
  const dynamicIndex = usePageStore((s) => s.dynamicIndex);
  const collectionSamples = usePageStore((s) => s.collectionSamples);
  const collections = usePageStore((s) => s.collections);

  const previewRef = useGitStore((s) => s.previewRef);
  const gitInfo = useGitStore(selectGitInfo);

  const nodeClasses = useCanvasStore((s) => s.nodeClasses);
  const nodeStates = useCanvasStore((s) => s.nodeStates);
  const renderedPaths = useCanvasStore((s) => s.renderedPaths);

  // ---------------------------------------------------------------------------
  // Refs
  // ---------------------------------------------------------------------------
  const leftTabRef = useRef<string | null>(leftTab);
  leftTabRef.current = leftTab;
  const propSchemaRestoreRef = useRef<string | null>("navigator");
  const definitionGateRef = useRef<{ open: boolean; path: string | null }>({ open: false, path: null });
  const livePathRef = useRef<string | null>(null);
  const openCodeDockRef = useRef<(() => boolean) | null>(null);
  const selectionKeysRef = useRef<string[]>([]);
  const tabBeforePick = useRef<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inPreviewRef = useRef(false);
  inPreviewRef.current = inPreview;
  const previewPathRef = useRef<string | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const nodeClipboardRef = useRef<NodeClipboard | null>(null);
  const cmsOpenRef = useRef(false);
  cmsOpenRef.current = leftTab === "cms" && (!!cmsRel || !!contentName || !!wpCollectionMeta);
  const compassButtonRef = useRef<HTMLButtonElement>(null);
  const requestConvertRef = useRef<() => void>(() => {});
  const unlinkNodeRef = useRef<(id: string) => Promise<void>>(async () => {});
  const canUnlinkNodeRef = useRef<(id: string) => boolean>(() => false);

  // ---------------------------------------------------------------------------
  // Asset pick
  // ---------------------------------------------------------------------------
  const endAssetPick = useCallback((picked?: boolean | Event) => {
    clearAssetRequest();
    useWorkspaceStore.getState().setAssetPick(null);
    if (useWorkspaceStore.getState().manager.view === "assets") {
      useWorkspaceStore.getState().setView("manager", picked === true ? "navigator" : tabBeforePick.current || "navigator");
    }
    tabBeforePick.current = null;
    if (picked === true) useSelectionStore.getState().setRevealTick((n) => n + 1);
  }, []);

  useEffect(() => {
    return onAssetRequest((req) => {
      if (!req) return;
      useWorkspaceStore.getState().setAssetPick({
        ...req,
        onPick: (rel, entry) => {
          req.onPick(rel, entry);
          endAssetPick(true);
        },
      });
      const currentView = useWorkspaceStore.getState().manager.view;
      if (currentView !== "assets") tabBeforePick.current = currentView;
      useWorkspaceStore.getState().setView("manager", "assets");
    });
  }, [endAssetPick]);

  // ---------------------------------------------------------------------------
  // IDE mode derived callbacks
  // ---------------------------------------------------------------------------
  const leaveIdeMode = useCallback(async () => {
    const { dirtyLeaveBody } = await import("../ide/dirtyPathSummary.ts");
    let result = await ideController.leaveIde();
    if (!result.ok && result.reason === "dirty") {
      const answer = await confirmDialog({
        title: "Apply changes before leaving IDE?",
        body: dirtyLeaveBody((result.dirtyPaths || []).map(absToRel)),
        confirmLabel: "Apply",
        secondaryLabel: "Discard",
        cancelLabel: "Cancel",
      });
      if (answer === false) return;
      result = await ideController.leaveIde({ action: answer === "secondary" ? "discard" : "apply" });
    }
    if (!result.ok && result.reason === "write") {
      showToast(result.error || "Couldn't save files", "error");
    }
  }, [ideController, showToast, absToRel]);

  const requestEditorMode = useCallback(async (next: string) => {
    if (next === "ide") await enterIdeMode();
    else await leaveIdeMode();
  }, [enterIdeMode, leaveIdeMode]);

  const toggleIdeMode = useCallback(async () => {
    if (ideController.getMode() === "ide") await leaveIdeMode();
    else await enterIdeMode();
  }, [ideController, enterIdeMode, leaveIdeMode]);

  // ---------------------------------------------------------------------------
  // appMode — built before the keyboard effects that read it
  // ---------------------------------------------------------------------------
  const cmsOpen = leftTab === "cms" && (!!cmsRel || !!contentName || !!wpCollectionMeta);
  const appMode = useMemo(
    () => ({
      preview: inPreview || !!previewRef,
      cms: cmsOpen,
      codeDock: codeOpen,
      codeFullscreen,
      drilledIn: editStack.length > 1,
    }),
    [inPreview, previewRef, cmsOpen, codeOpen, codeFullscreen, editStack.length],
  );
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;

  // ---------------------------------------------------------------------------
  // Keyboard effects
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!usePageStore.getState().project) return;
      const id = matchEvent(e, appModeRef.current);
      if (id === "toggleIdeMode") {
        e.preventDefault();
        e.stopPropagation();
        void toggleIdeMode();
        return;
      }
      if (id === "saveIdeBuffer") {
        if (ideController.getMode() !== "ide") return;
        e.preventDefault();
        e.stopPropagation();
        void saveIdeBuffer();
        return;
      }
      if (id === "toggleProblemsPanel") {
        if (ideController.getMode() !== "ide") return;
        e.preventDefault();
        e.stopPropagation();
        ideController.setPanelOpen(!ideController.getPanelOpen());
      }
    };
    // global-shortcut: toggleIdeMode (⌘\) + saveIdeBuffer (⌘S) + toggleProblemsPanel (⌘⇧M) — capture so Monaco cannot swallow them alone.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [toggleIdeMode, saveIdeBuffer, ideController]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id === "toggleCodeFullscreen") {
        e.preventDefault();
        useWorkspaceStore.getState().toggleCodeFullscreen();
      } else if (id === "toggleCodeDock") {
        e.preventDefault();
        const { codeOpen: open, openCode, closeCode } = useWorkspaceStore.getState();
        if (open) closeCode(); else openCode();
      } else if (id === "toggleTerminal") {
        e.preventDefault();
        const { termOpen: open, openTerminal, closeTerminal } = useWorkspaceStore.getState();
        if (open) closeTerminal(); else openTerminal();
      }
    };
    // global-shortcut: the dock commands — toggleTerminal, toggleCodeDock and
    // toggleCodeFullscreen. appModeRef is always current, so the effect
    // registers once and never needs to re-register on mode changes.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id !== "showShortcuts") return;
      e.preventDefault();
      const { shortcutsOpen: open, setShortcutsOpen: set } = useWorkspaceStore.getState();
      if (open) set(false);
      else if (!document.querySelector(MODAL_SELECTOR)) set(true);
    };
    // global-shortcut: showShortcuts (⌘/) — dispatches through the matcher;
    // showShortcuts declares no scope terms so it matches regardless of modal state.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    return ipc.menu.on("showShortcuts", () => {
      const { shortcutsOpen: open, setShortcutsOpen: set } = useWorkspaceStore.getState();
      if (open) set(false);
      else if (!document.querySelector(MODAL_SELECTOR)) set(true);
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id !== "commandPalette") return;
      e.preventDefault();
      const { commandPaletteOpen: open, setCommandPaletteOpen: set } = useWorkspaceStore.getState();
      if (open) set(false);
      else if (!document.querySelector(MODAL_SELECTOR)) set(true);
    };
    window.addEventListener("keydown", onKey); // global-shortcut: commandPalette (⌘K).
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let live = true;
    ipc.settings.get().then((r: { ok: boolean; value?: unknown }) => {
      const sound = r.ok && isRecord(r.value) ? r.value["sound"] : false;
      if (live) setSoundEnabled(!!sound);
    });
    const off = ipc.menu.on("sound", (on: unknown) => {
      setSoundEnabled(!!on);
    });
    return () => {
      live = false;
      off?.();
    };
  }, []);

  useEffect(() => {
    const openViaScope = () => {
      if (!pageStateRef.current.pageState?.editable) return;
      if (!commandIsActive("insert", document.activeElement, appModeRef.current)) return;
      useWorkspaceStore.getState().setInsertOpen(true);
    };
    const offMenu = ipc.menu.on("insert", openViaScope);
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== "avb:keydown") return;
      const d = e.data;
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: d.key,
          code: d.code,
          metaKey: !!d.metaKey,
          ctrlKey: !!d.ctrlKey,
          altKey: !!d.altKey,
          shiftKey: !!d.shiftKey,
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    window.addEventListener("message", onMsg);
    return () => {
      offMenu();
      window.removeEventListener("message", onMsg);
    };
  }, [pageStateRef]);

  // ---------------------------------------------------------------------------
  // Tours
  // ---------------------------------------------------------------------------
  const {
    toursOpen,
    completedTourIds,
    tourRunning,
    activeTourId,
    tourStepIndex,
    tourResolved,
    openTours,
    closeTours,
    startTour,
    dismissTour,
    handleTourPrev,
    resetTours,
  } = useTourStore();

  const { tourQueryFn, handleTourNext } = useTourSync({ appMode, insertOpen: useWorkspaceStore.getState().insertOpen });

  useEffect(() => {
    if (tourRunning) return;
    useWorkspaceStore.getState().setInsertOpen(false);
    useWorkspaceStore.getState().closeCode();
  }, [tourRunning]);

  useEffect(() => {
    if (!tourRunning || !activeTourId) return;
    const tour = TOUR_BY_ID[activeTourId];
    if (!tour || tourStepIndex >= tour.steps.length) return;
    const currentStep = tour.steps[tourStepIndex];
    if (currentStep?.shortcutId !== "insert") useWorkspaceStore.getState().setInsertOpen(false);
    if (currentStep?.shortcutId !== "toggleCodeDock") useWorkspaceStore.getState().closeCode();
    if (currentStep?.shortcutId === "toggleCodeDock") {
      useWorkspaceStore.getState().openCode();
      return;
    }
    const resolution = resolveStep(tour, tourStepIndex, tourQueryFn, _tourCompletionStore);
    if (resolution.kind !== "anchored" || !resolution.hint) return;
    if (resolution.step.shortcutId === "insert") useWorkspaceStore.getState().setInsertOpen(true);
  }, [tourRunning, activeTourId, tourStepIndex, tourQueryFn]);

  // ---------------------------------------------------------------------------
  // Preview mode
  // ---------------------------------------------------------------------------
  function routeToPath(route: string | null | undefined, ts: string): string {
    if (!route || route === "/") return route || "/";
    if (ts === "always") return /\.[^/]+$/.test(route) ? route : route + "/";
    if (ts === "never") return route.replace(/\/$/, "");
    return route;
  }

  const enterPreview = useCallback(() => {
    if (!devUrl) return;
    const path =
      livePathRef.current ||
      routeToPath(pageStateRef.current.currentPage?.route || "/", trailingSlash);
    previewPathRef.current = path;
    useWorkspaceStore.getState().setPreviewSrc(devUrl + path);
    useWorkspaceStore.getState().setInPreview(true);
  }, [devUrl, trailingSlash, pageStateRef]);

  const exitPreview = useCallback(() => {
    useWorkspaceStore.getState().setInPreview(false);
    const raw = previewPathRef.current;
    if (!raw) return;
    let p: string = (raw.split("?")[0] ?? "").split("#")[0] ?? "";
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    const page = scan.pages.find((pg) => pg.route === (p || "/"));
    if (page && page.path !== pageStateRef.current.currentPage?.path) {
      selectPage(page);
    }
  }, [scan.pages, selectPage, pageStateRef]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== "avb:navigated" || !inPreviewRef.current) return;
      const ifr = previewIframeRef.current;
      if (ifr && e.source === ifr.contentWindow) {
        previewPathRef.current = e.data.path;
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "exitPreview") return;
      e.preventDefault();
      if (previewRef) exitCommitPreview();
      else exitPreview();
    };
    document.addEventListener("keydown", onKey); // global-shortcut: exitPreview.
    return () => document.removeEventListener("keydown", onKey);
  }, [exitPreview, exitCommitPreview, previewRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id === "enterPreview") {
        e.preventDefault();
        enterPreview();
      } else if (id === "openInBrowser") {
        e.preventDefault();
        if (liveUrlRef.current) void ipc.shell.openExternal(liveUrlRef.current);
      } else if (id === "reloadPreview") {
        e.preventDefault();
        useCanvasStore.getState().setRefreshKey((k) => k + 1);
      } else if (id === "gitCommit") {
        e.preventDefault();
        useGitStore.getState().bumpCommitRequest();
      }
    };
    document.addEventListener("keydown", onKey); // global-shortcut: enterPreview, openInBrowser, reloadPreview, gitCommit.
    return () => document.removeEventListener("keydown", onKey);
  }, [enterPreview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const findOpen = !!document.querySelector(".code-dock.on .cm-panel");
      if (findOpen) return;
      if (matchEvent(e, appModeRef.current) !== "exitCodeFullscreen") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      useWorkspaceStore.setState({ codeFullscreen: false });
    };
    document.addEventListener("keydown", onKey, true); // global-shortcut: exitCodeFullscreen.
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  // ---------------------------------------------------------------------------
  // Component drilling
  // ---------------------------------------------------------------------------
  const openComponent = useCallback(
    async (name: string, hostPath?: string | null, hostOcc = 0, filePath: string | null = null) => {
      const { currentPage: host, pageState: state } = pageStateRef.current;
      const spec = (state?.model?.imports || []).find((i) => i.name === name)?.path;
      let comp: { name: string; path: string } | undefined | null = null;
      if (filePath) {
        comp =
          scan.components.find((c) => c.path === filePath) ||
          scan.layouts.find((l) => l.path === filePath) || { name, path: filePath };
      }
      if (!comp && spec && host?.path) {
        const proj = projectRef.current;
        if (!proj) return;
        const resolveResult = await ipc.project.resolveImport({
          projectPath: proj.path,
          fromFile: host.path,
          spec,
        });
        const file =
          resolveResult.ok && isRecord(resolveResult.value) && typeof resolveResult.value["path"] === "string"
            ? resolveResult.value["path"] as string
            : null;
        if (file && /\.astro$/i.test(file)) {
          comp = { name: (file.split("/").pop() || name).replace(/\.astro$/i, ""), path: file };
        } else if (file) {
          showToast(`<${name}> is a ${file.split(".").pop()} component — edit it in code.`, "error");
          return;
        }
      }
      comp =
        comp ||
        scan.components.find((c) => c.name === name) ||
        scan.layouts.find((l) => l.name === name);
      if (!comp) {
        showToast(`Can't find a file for <${name}>.`, "error");
        return;
      }
      const stack = usePageStore.getState().editStack;
      const top = stack[stack.length - 1];
      const hostNode = hostPath
        ? nodeAtPath(
            state?.model?.nodes || [],
            (String(hostPath).split("|").pop() || "0").split(".").map(Number),
          )
        : null;
      const focusPath = top?.focusPath ?? hostPath ?? null;
      const nested = top?.focusPath != null;
      const focusOcc = nested ? (top.focusOcc ?? 0) : hostOcc;
      const focusWhole = nested ? !!top.focusWhole : hostNode?.id === "layout";
      const entry = {
        kind: "component",
        name: comp.name,
        path: comp.path,
        focusPath,
        focusOcc,
        focusWhole,
        hostKey: hostPath ?? null,
      };
      usePageStore.setState((s) => ({
        editStack: s.editStack.some((e) => e.path === comp!.path) ? s.editStack : [...s.editStack, entry],
      }));
      await usePageStore.getState().openFile(entry, openFileDepsRef.current);
    },
    [scan.components, scan.layouts, showToast, pageStateRef, projectRef, openFileDepsRef],
  );

  const closeComponent = useCallback(async () => {
    await usePageStore.getState().closeComponent(openFileDepsRef.current);
  }, [openFileDepsRef]);

  // Prop Schema rail gate
  const definitionOpen = currentPage?.kind === "component" && !!currentPage.path;
  const managerGroups = useMemo(() => railGroups(definitionOpen), [definitionOpen]);
  const definitionPath = definitionOpen && currentPage?.path ? currentPage.path : null;

  useEffect(() => {
    const prev = definitionGateRef.current;
    const open = definitionOpen;
    const path = definitionPath;
    definitionGateRef.current = { open, path };
    if (open && !prev.open) {
      const { leftTab: next, restoreTab } = onPropSchemaGateEnter(leftTabRef.current);
      propSchemaRestoreRef.current = restoreTab;
      useWorkspaceStore.getState().setView("manager", next);
    } else if (open && prev.open && path && path !== prev.path) {
      useWorkspaceStore.getState().setView("manager", PROP_SCHEMA_TAB);
    } else if (!open && prev.open) {
      useWorkspaceStore.getState().setView("manager", onPropSchemaGateLeave(propSchemaRestoreRef.current));
    }
  }, [definitionOpen, definitionPath]);

  // ---------------------------------------------------------------------------
  // Model & page operations
  // ---------------------------------------------------------------------------
  const resolveImportPath = useCallback(async (targetPath: string): Promise<ImportPaths> => {
    const page = pageStateRef.current.currentPage;
    if (!page?.path) throw new Error("No page open");
    const pr = await pageRepo.importPathFor({
      pagePath: page.path,
      targetPath,
      projectPath: projectRef.current?.path,
    });
    if (!pr.ok) throw new Error(pr.error.message);
    return {
      relative: pr.value.relative,
      ...(pr.value.srcRelative != null ? { srcRelative: pr.value.srcRelative } : {}),
    };
  }, [pageStateRef, projectRef]);

  const addComponent = useCallback(
    async (componentName: string, target: MoveTarget) => {
      const comp = insertables.find((c) => c.name === componentName);
      if (!comp || !comp.path) return;
      await insertComponentUseCase(
        { applyMutation, resolveImportPath, setSelectedId: useSelectionStore.getState().setSelectedId },
        { insertable: comp, target },
      );
    },
    [insertables, applyMutation, resolveImportPath],
  );

  const propsNeededFor = useCallback((model: PageModel, node: Node) => {
    if (!model || !node) return [];
    const scope = namesInScope(model.extraFrontmatter || "", model.imports || []);
    for (const v of loopVarsAt(model.nodes, node.id)) scope.add(v);
    for (const imp of model.imports || []) scope.delete(imp.name);
    return propsForExtraction(node, scope);
  }, []);

  const canvasHandlers = useCanvasActionHandlers({
    applyMutation,
    showToast,
    propsNeededFor,
    pageState,
    openFile: (entry) => usePageStore.getState().openFile(entry, openFileDepsRef.current),
    closeComponent: () => usePageStore.getState().closeComponent(openFileDepsRef.current),
  });

  const componentUsage = useCallback(async (comp: PaletteComponent): Promise<ComponentUsageResult> => {
    if (!projectRef.current?.path) return { files: [] };
    const r = await ipc.component.usage({
      projectPath: projectRef.current.path,
      name: comp.name,
      exclude: typeof comp.path === "string" ? comp.path : undefined,
    });
    if (!r.ok) return { error: r.error.message };
    function isComponentUsage(v: unknown): v is ComponentUsageResult {
      return v == null || (isRecord(v) && (Reflect.get(v, "files") == null || Array.isArray(Reflect.get(v, "files"))));
    }
    if (isComponentUsage(r.value)) return r.value ?? { files: [] };
    return { files: [] };
  }, [projectRef]);

  const requestConvert = useCallback(() => {
    useWorkspaceStore.getState().setView("manager", "components");
    setTimeout(() => useWorkspaceStore.getState().bumpCreateRequest(), 0);
  }, []);
  requestConvertRef.current = requestConvert;

  const pageNodeContext = (nodeId: string) => {
    const m = pageStateRef.current.pageState;
    return { editable: !!m?.editable, model: m?.model ?? null, nodeId };
  };

  const canConvertNode = useCallback((nodeId: string) => nodeCanConvert(pageNodeContext(nodeId)), [pageStateRef]);
  const convertNode = useCallback(
    (nodeId: string) => {
      convertToComponent(
        { setSelectedId: useSelectionStore.getState().setSelectedId, requestConvert },
        pageNodeContext(nodeId),
      );
    },
    [requestConvert, pageStateRef],
  );

  const canUnlinkNode = useCallback((nodeId: string) => nodeCanUnlink(pageNodeContext(nodeId)), [pageStateRef]);

  const unlinkNode = useCallback(
    async (nodeId: string) => {
      const { currentPage: host } = pageStateRef.current;
      await unlinkComponentInstance(
        {
          applyMutation,
          pageRepo,
          resolveImport: (req) => ipc.project.resolveImport(req),
          showToast,
          setSelectedId: useSelectionStore.getState().setSelectedId,
          confirm: confirmDialog,
        },
        {
          ...pageNodeContext(nodeId),
          hostPath: host?.path ?? null,
          projectPath: projectRef.current?.path ?? null,
          scanComponents: scan.components,
          scanLayouts: scan.layouts,
        },
      );
    },
    [applyMutation, scan.components, scan.layouts, showToast, pageStateRef, projectRef],
  );
  unlinkNodeRef.current = unlinkNode;
  canUnlinkNodeRef.current = canUnlinkNode;

  const deleteComponent = useCallback(
    async (comp: ScanComponent) => {
      const usage = await componentUsage(comp);
      const files = Array.isArray(usage?.files) ? usage.files : [];
      const total = files.reduce((n: number, f: { count?: number }) => n + (f.count || 0), 0);
      const body = usage.error
        ? `Couldn't check where <${comp.name}> is used, so pages using it may break. This removes the file from disk.`
        : total
          ? `<${comp.name}> is used ${total} time${total === 1 ? "" : "s"} in ${files.length} file${files.length === 1 ? "" : "s"}. Those will break. This removes the file from disk.`
          : "Nothing uses it. This removes the file from disk.";
      if (!(await confirmDialog({ title: `Delete ${comp.name}?`, body, confirmLabel: "Delete component", danger: true }))) return;
      const { editStack: stack } = usePageStore.getState();
      if (stack.some((e) => e.path === comp.path)) {
        const root = stack[0]!;
        usePageStore.setState({ editStack: [root] });
        await usePageStore.getState().openFile(root, openFileDepsRef.current);
      }
      const dr = await pageRepo.delete(comp.path);
      if (!dr.ok) { showToast(dr.error.message, "error"); return; }
      const proj = projectRef.current;
      if (proj) await usePageStore.getState().rescan(proj.path);
      showToast(`Deleted ${comp.name}`, "success");
    },
    [componentUsage, showToast, projectRef, openFileDepsRef],
  );

  const pageInstancesOf = useCallback((name: string) => {
    const model = pageStateRef.current.pageState?.model;
    if (!model) return [];
    const out: { id: string }[] = [];
    const walk = (list: Node[] | null | undefined) => {
      for (const n of list || []) {
        if (n.kind === "component" && n.name === name) out.push({ id: n.id });
        if (Array.isArray(n.children)) walk(n.children);
      }
    };
    walk(model.nodes);
    return out;
  }, [pageStateRef]);

  const copyNode = useCallback(
    (nodeId: string) => {
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return;
      copyNodeUseCase(
        { setClipboard: (clip) => { nodeClipboardRef.current = clip; }, showToast },
        { model: state.model, nodeId, pagePath: pageStateRef.current.currentPage?.path ?? null },
      );
    },
    [showToast, pageStateRef],
  );

  const pasteNode = useCallback(async () => {
    const clip = nodeClipboardRef.current;
    const state = pageStateRef.current.pageState;
    if (!clip || !state?.editable || !state.model) return;
    await pasteNodeUseCase(
      {
        applyMutation,
        pageRepo,
        resolveImportPath,
        showToast,
        setSelectedId: useSelectionStore.getState().setSelectedId,
      },
      {
        clipboard: clip,
        model: state.model,
        selectedId: selectedIdRef.current,
        currentPagePath: pageStateRef.current.currentPage?.path ?? null,
        insertables,
      },
    );
  }, [applyMutation, insertables, resolveImportPath, showToast, pageStateRef, selectedIdRef]);

  const addClassToNode = useCallback(
    (nodeId: string, className: string) => {
      addClassToNodeUseCase({ applyMutation }, { nodeId, className });
    },
    [applyMutation],
  );

  const setAssetProp = useCallback(
    async (nodeId: string, propName: string, picked: unknown) => {
      const { pageState: state, currentPage: page } = pageStateRef.current;
      if (!state?.editable || !state.model || !page?.path) return;
      await setAssetPropUseCase(
        { applyMutation, pageRepo },
        { nodeId, propName, picked, pagePath: page.path, projectPath: projectRef.current?.path },
      );
    },
    [applyMutation, pageStateRef, projectRef],
  );

  const changeNodeKind = useCallback(
    async (nodeId: string, newTag: string) => {
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return false;
      return changeNodeKindUseCase(
        { applyMutation, resolveImportPath },
        { nodeId, newTag, model: state.model, insertables },
      );
    },
    [insertables, resolveImportPath, applyMutation, pageStateRef],
  );

  const changeLayout = useCallback(
    async (layoutName: string) => {
      const model = pageStateRef.current.pageState?.model;
      if (!model) return;
      await changeLayoutUseCase(
        { applyMutation, resolveImportPath, setSelectedId: useSelectionStore.getState().setSelectedId },
        { layoutName, model, format: model.format, layouts: scan.layouts },
      );
    },
    [scan.layouts, resolveImportPath, applyMutation, pageStateRef],
  );

  // ---------------------------------------------------------------------------
  // Page management
  // ---------------------------------------------------------------------------
  const createPage = useCallback(
    async (name: string, layoutName?: string | null) => {
      if (!project) return;
      await createPageUseCase(
        { pageRepo, showToast, rescan: (p) => usePageStore.getState().rescan(p), selectPage },
        { projectPath: project.path, name, layout: scan.layouts.find((l) => l.name === layoutName) || null },
      );
    },
    [project, scan.layouts, selectPage, showToast],
  );

  const deletePage = useCallback(
    async (page: ScanPage) => {
      if (!project) return;
      await deletePageUseCase(
        {
          pageRepo,
          showToast,
          confirm: confirmDialog,
          rescan: (p) => usePageStore.getState().rescan(p),
          selectPage,
          setNoPage: () => { usePageStore.setState({ currentPage: null }); setPageState(null); },
        },
        { projectPath: project.path, page, currentPagePath: currentPage?.path ?? null },
      );
    },
    [project, currentPage, selectPage, setPageState, showToast],
  );

  const movePageTo = useCallback(
    async (page: { path: string; name: string }, to: string) => {
      if (!project) return;
      await movePageUseCase(
        { pageRepo, showToast, rescan: (p) => usePageStore.getState().rescan(p), selectPage },
        { projectPath: project.path, page, to, currentPagePath: pageStateRef.current.currentPage?.path ?? null },
      );
    },
    [project, selectPage, showToast, pageStateRef],
  );

  const createPageFolder = useCallback(async () => {
    if (!project) return null;
    return createFolderUseCase(
      { pageRepo, showToast, rescan: (p) => usePageStore.getState().rescan(p) },
      { projectPath: project.path, existingFolders: new Set(scan.pageFolders || []) },
    );
  }, [project, scan, showToast]);

  const renamePageFolder = useCallback(
    async (from: string, to: string) => {
      if (!project) return;
      await renameFolderUseCase(
        { pageRepo, showToast, rescan: (p) => usePageStore.getState().rescan(p), selectPage },
        { projectPath: project.path, from, to, currentPage: pageStateRef.current.currentPage as { path: string; name: string } | null },
      );
    },
    [project, selectPage, showToast, pageStateRef],
  );

  const deletePageFolder = useCallback(
    async (dir: string, pageCount: number) => {
      if (!project) return;
      await deleteFolderUseCase(
        {
          pageRepo,
          showToast,
          confirm: confirmDialog,
          rescan: (p) => usePageStore.getState().rescan(p),
          selectPage,
          setNoPage: () => { usePageStore.setState({ currentPage: null }); setPageState(null); },
        },
        { projectPath: project.path, dir, pageCount, currentPage: pageStateRef.current.currentPage as { path: string; name: string } | null },
      );
    },
    [project, selectPage, setPageState, showToast, pageStateRef],
  );

  // ---------------------------------------------------------------------------
  // Escape back out of component
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "backOutOfComponent") return;
      e.preventDefault();
      closeComponent();
    };
    document.addEventListener("keydown", onKey); // global-shortcut: backOutOfComponent.
    return () => document.removeEventListener("keydown", onKey);
  }, [closeComponent]);

  // ---------------------------------------------------------------------------
  // Injected routes
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!project || devStatus !== "on") {
      usePageStore.getState().setInjectedRoutes([]);
      return;
    }
    let live = true;
    ipc.project.injectedRoutes({ projectPath: project.path }).then((r: { ok: boolean; value?: unknown }) => {
      if (live)
        usePageStore.getState().setInjectedRoutes(
          r.ok && isRecord(r.value) && Array.isArray(r.value["routes"])
            ? (r.value["routes"] as { route: string; from?: string }[]).filter(
                (x): x is { route: string; from?: string } => isRecord(x) && typeof x.route === "string",
              )
            : [],
        );
    });
    return () => { live = false; };
  }, [project, devStatus, scan.pages.length]);

  // Dynamic paths
  useEffect(() => {
    const entry = editStack[0] || currentPage;
    const route = entry?.route;
    if (!project || !entry?.path || !route?.includes("[") || devStatus !== "on" || !devUrl) {
      usePageStore.getState().setDynamicPaths([]);
      return undefined;
    }
    let live = true;
    pageRepo
      .dynamicPaths({ projectPath: project.path, pagePath: entry.path, devUrl })
      .then((r) => {
        if (!live) return;
        if (!r.ok) { usePageStore.getState().setDynamicPaths([]); return; }
        const entries: DynamicEntry[] = r.value.entries;
        usePageStore.getState().setDynamicPaths(entries);
        usePageStore.getState().setDynamicIndex((i) => (i < entries.length ? i : 0));
        const dynErr = r.value!.error ?? null;
        if (dynErr) usePageStore.getState().setDynamicError(dynErr);
        else usePageStore.getState().setDynamicError(null);
      });
    return () => { live = false; };
  }, [project, editStack, currentPage, devStatus, devUrl, pageState?.model?.extraFrontmatter]);

  // Collection samples
  useEffect(() => {
    if (!devUrl || devStatus !== "on") return undefined;
    const frontmatter = pageState?.model?.extraFrontmatter || "";
    const props = currentPage?.kind === "component" ? null : dynamicPaths[dynamicIndex]?.props || null;
    const wanted = [
      ...collectionsInScope(frontmatter).map((name) => ({ key: name, name })),
      ...referencesInScope(frontmatter, props).map((r) => ({ key: r.key, name: r.collection, id: r.id })),
    ].filter((w) => !(w.key in collectionSamples));
    if (!wanted.length) return undefined;
    let live = true;
    Promise.all(
      wanted.map((w) =>
        ipc.content
          .sampleEntry({ devUrl, name: w.name, ...("id" in w && w.id != null ? { id: w.id } : {}) })
          .then((r: { ok: boolean; value?: unknown }) => [
            w.key,
            r.ok && isRecord(r.value) ? (Reflect.get(r.value as object, "entry") ?? null) : null,
          ]),
      ),
    )
      .then((pairs) => {
        if (live)
          usePageStore.setState((s) => ({
            collectionSamples: { ...s.collectionSamples, ...Object.fromEntries(pairs) },
          }));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [pageState?.model?.extraFrontmatter, devUrl, devStatus, collectionSamples, dynamicPaths, dynamicIndex, currentPage]);

  // Dead query pruning
  useEffect(() => {
    const current = pageState?.model;
    if (!current?.extraFrontmatter?.includes(QUERY_MARK)) return undefined;
    const timer = setTimeout(() => {
      const focused = document.activeElement;
      if (focused?.closest?.(".props-field, .rich-content, .bind-input, .expr-input, .attr-editor")) return;
      const peek = removeDeadQueries(current);
      if (peek.model === current) return;
      applyMutation((m) => removeDeadQueries(m));
    }, 2000);
    return () => clearTimeout(timer);
  }, [pageState?.model, applyMutation]);

  // ---------------------------------------------------------------------------
  // Selection-driven inspector tab switch
  // ---------------------------------------------------------------------------
  const selectsComponentOrLayout =
    selectedId === "layout" || (!!selectedId && findNodeById(pageState?.model?.nodes || [], selectedId)?.kind === "component");

  useEffect(() => {
    if (!selectedId) return;
    if (selectsComponentOrLayout) {
      useWorkspaceStore.getState().setView("inspector", "props");
    } else {
      const current = useWorkspaceStore.getState().inspector.view;
      if (current === "props") useWorkspaceStore.getState().setView("inspector", "settings");
    }
  }, [selectedId, selectsComponentOrLayout]);

  // ---------------------------------------------------------------------------
  // Computed model values
  // ---------------------------------------------------------------------------
  const model = pageState?.editable ? pageState.model : null;

  useEffect(() => {
    if (useWorkspaceStore.getState().codeOpen) useCanvasStore.getState().bumpCanvasSeq();
  }, [model]);

  const frontmatterCode = model
    ? [...serializeImportLines(model.imports), ...(model.extraFrontmatter ? ["", model.extraFrontmatter] : [])].join("\n")
    : "";

  const requestCollectionSample = (name: string) => {
    if (!name || !devUrl || devStatus !== "on") return;
    if (name in collectionSamples) return;
    usePageStore.setState((s) => ({ collectionSamples: { ...s.collectionSamples, [name]: null } }));
    ipc.content.sampleEntry({ devUrl, name }).then((r: { ok: boolean; value?: unknown }) =>
      usePageStore.setState((s) => ({
        collectionSamples: { ...s.collectionSamples, [name]: r.ok && isRecord(r.value) ? (Reflect.get(r.value as object, "entry") ?? null) : null },
      })),
    );
  };

  const ensureCollectionQuery = (collection: string) => {
    if (!model) return autoQueryName(collection, namesInScope("", []));
    const peek = ensureCollectionQueryModel(model, collection);
    if (peek.model !== model) applyMutation((m) => ensureCollectionQueryModel(m, collection));
    return peek.name;
  };

  const selectedNode =
    model && selectedId
      ? selectedId === "frontmatter"
        ? { id: "frontmatter", kind: "frontmatter", value: frontmatterCode }
        : findNodeById(model.nodes, selectedId)
      : null;

  const createFrom = useMemo(() => {
    if (!pageState?.editable) return { reason: "Open a page to make components from it." };
    if (!selectedNode) return { reason: "Select an element on the canvas first." };
    const node = selectedNode as Node;
    if (node.kind === "text" || node.kind === "expr") return { reason: "Select the element around this, not the text itself." };
    if (node.kind === "frontmatter") return { reason: "Select an element on the canvas first." };
    if (node.id === "layout") return { reason: "A layout is already a component of its own." };
    if (node.kind !== "element" && node.kind !== "component") return { reason: "Select an element on the canvas first." };
    const first = namesIn(node.props?.["class"])[0] || namesIn(node.props?.["class:list"])[0] || "";
    return {
      name: toComponentName(first) || toComponentName(node.name) || "Component",
      label: `<${node.name}>`,
      props: model ? propsNeededFor(model, node) : [],
    };
  }, [pageState?.editable, selectedNode, model, propsNeededFor]);

  const layoutNode = model ? findNodeById(model.nodes, "layout") : null;

  const currentLayoutName = (() => {
    if (model?.format === "md" || model?.format === "mdx") {
      const m = (model?.extraFrontmatter || "").match(/^[ \t]*layout[ \t]*:[ \t]*(.+?)[ \t]*$/m);
      const base = m?.[1].replace(/^['"]|['"]$/g, "").split("/").pop()?.replace(/\.astro$/i, "");
      return base && scan.layouts.some((l) => l.name === base) ? base : "";
    }
    if (!layoutNode) return "";
    const imp = (model?.imports || []).find((i) => i.name === layoutNode.name);
    const base = imp?.path.split("/").pop()?.replace(/\.astro$/i, "");
    if (base && scan.layouts.some((l) => l.name === base)) return base;
    return layoutNode.name ?? "";
  })();

  const schemaFor = (entry: unknown): { name: string; [key: string]: unknown }[] => {
    if (!isRecord(entry)) return [];
    const ownRaw = entry["schema"];
    const own: { name: string; [key: string]: unknown }[] = Array.isArray(ownRaw)
      ? ownRaw.filter((f): f is { name: string; [key: string]: unknown } => isRecord(f) && typeof f["name"] === "string")
      : [];
    const ownNames = new Set(own.map((f) => f.name));
    const extendsTag = typeof entry["extendsTag"] === "string" ? entry["extendsTag"] : null;
    const inherited = extendsTag ? getElementSchema(extendsTag).filter((f) => !ownNames.has(f.name)) : [];
    const passesClass =
      Boolean(entry["hasRest"]) &&
      !own.some((f) => /^class(Name|es)?$/i.test(f.name)) &&
      !inherited.some((f) => f.name === "class");
    return [
      ...own,
      ...(passesClass ? [{ name: "class", type: "string", optional: true }] : []),
      ...inherited.map((f) => ({ ...f, name: f.name })),
    ];
  };

  const withClassField = (fields: readonly { name: string }[] | null | undefined): { name: string; [key: string]: unknown }[] => {
    const list = (fields ? [...fields] : []).map((f) => ({ ...f }));
    return list.some((f) => f.name === "class") ? list : [{ name: "class", type: "string", optional: true }, ...list];
  };

  const selectedSchema =
    selectedNode && (selectedNode as Node).kind !== "text"
      ? selectedId === "layout"
        ? schemaFor(scan.layouts.find((l) => l.name === currentLayoutName))
        : (selectedNode as Node).kind === "element"
          ? withClassField(getElementSchema((selectedNode as Node).name))
          : (selectedNode as Node).dynamicTag
            ? withClassField([])
            : schemaFor(
                (selectedNode as Node).astroAsset
                  ? astroAssetDef((selectedNode as Node).name)
                  : insertables.find((c) => c.name === (selectedNode as Node).name),
              )
      : [];

  let slotOptions: string[] | null = null;
  if (model && selectedNode && selectedId && selectedId !== "layout") {
    const parent = findParentNode(model.nodes, selectedId);
    if (parent) {
      if (parent.id === "layout") {
        slotOptions = scan.layouts.find((l) => l.name === currentLayoutName)?.slots || null;
      } else if (parent.kind === "component") {
        const slots = insertables.find((c) => c.name === parent.name)?.slots;
        slotOptions = Array.isArray(slots) ? slots.filter((s): s is string => typeof s === "string") : null;
      }
    }
  }

  const loopContext =
    model && selectedNode && selectedId
      ? {
          frontmatter: model.extraFrontmatter || "",
          imports: model.imports || [],
          ancestorHeads: (ancestorChain(model.nodes, selectedId) || [])
            .slice(0, -1)
            .filter((n) => n.kind === "map")
            .map((n) => (typeof n.head === "string" ? n.head : undefined))
            .filter((h): h is string => typeof h === "string"),
        }
      : null;

  const instanceProps = useInstanceProps();

  const sectionIds: string[] = [];
  if (model) {
    const walkIds = (list: Node[] | null | undefined) =>
      list?.forEach((n: Node) => {
        const idv = n.props?.["id"];
        if (idv && idv.type === "string" && typeof idv.value === "string") sectionIds.push(idv.value as string);
        if (Array.isArray(n.children)) walkIds(n.children);
      });
    walkIds(model.nodes);
  }
  const linkContext = { pages: scan.pages, sectionIds };

  const liveLabel = (n: Node, fromSource: string) => {
    if (fromSource && fromSource !== n.name) return fromSource;
    const live = liveClassesById?.get(n.id);
    return live?.length ? live[0] : fromSource;
  };

  const tagOptions = React.useMemo(() => {
    type TagKind = "element" | "component" | "layout" | "astroAsset";
    const out: { name: string; kind?: TagKind }[] = [];
    const seen = new Set<string>();
    const add = (name: string, kind?: TagKind) => {
      if (!name || seen.has(name)) return;
      seen.add(name);
      if (kind !== undefined) out.push({ name, kind });
      else out.push({ name });
    };
    for (const t of HTML_TAGS) add(t, "element");
    for (const c of insertables) add(c.name, (c as any).isLayout ? "layout" : "component");
    for (const a of ASTRO_ASSETS) add(a.name, "astroAsset");
    for (const i of model?.imports || []) add(i.name, "component");
    return out;
  }, [insertables, model]);

  // Breadcrumb helpers
  const crumbLabel = (n: Node): string => {
    if (n.id === "layout") return currentLayoutName || n.name || "";
    switch (n.kind) {
      case "text": return "text";
      case "comment": return "comment";
      case "expr": return "code";
      case "map": {
        const head = typeof n.head === "string" ? n.head : "";
        const at = head.indexOf(".map");
        return at > 0 ? head.slice(0, at + 4) : "loop";
      }
      case "cond": return `if ${n.test}`;
      case "branch": return n.name === "else" ? "else" : "then";
      case "element":
      case "raw":
        return liveLabel(n, elementLabel(n));
      default:
        if (n.dynamicTag) return liveLabel(n, elementLabel(n));
        return n.name ?? "";
    }
  };

  const editedRel = (() => {
    const top = editStack.length > 1 ? editStack[editStack.length - 1] : null;
    if (!top?.path || !project?.path) return null;
    return top.path.replace(project.path + "/", "");
  })();

  const liveClassesById = React.useMemo(
    () => (nodeClasses && model ? classesByNodeId(nodeClasses, model.nodes, editedRel ? `${editedRel}|` : "") : null),
    [nodeClasses, model, editedRel],
  );

  const openFileSrcRel = (() => {
    const p = editStack[editStack.length - 1]?.path || currentPage?.path;
    if (!p || !project?.path) return null;
    const rel = p.startsWith(project.path + "/") ? p.slice(project.path.length + 1) : p;
    return rel.startsWith("src/") ? rel.slice(4) : rel;
  })();

  const trailOf = (p: string) => String(p).split("|").pop()!.split(".").map(Number);

  useEffect(() => {
    useCanvasStore.getState().clearReports();
  }, [model]);

  const crumbs: { id: string; label: string }[] = [];
  if (currentPage) crumbs.push({ id: "", label: currentPage.name.replace(/\.(astro|md)$/i, "") });
  if (model && selectedId === "frontmatter") {
    crumbs.push({ id: "frontmatter", label: "Frontmatter" });
  } else if (model && selectedId) {
    const chain = ancestorChain(model.nodes, selectedId) || [];
    crumbs.push(
      ...chain
        .filter((n, i) => n !== thenBranch(chain[i - 1]))
        .map((n) => ({ id: n.id, label: crumbLabel(n) || n.name || n.kind })),
    );
  }

  const emptyNodeIds = React.useMemo(() => {
    if (!renderedPaths || !model) return null;
    const prefix = editedRel ? `${editedRel}|` : "";
    const live = new Set<string>();
    for (const p of renderedPaths) {
      const local = prefix && p.startsWith(prefix) ? p.slice(prefix.length) : p;
      const parts = local.split(".");
      for (let i = parts.length; i > 0; i--) live.add(parts.slice(0, i).join("."));
    }
    const MARKABLE = new Set(["element", "component", "map"]);
    const answers = (n: Node) => MARKABLE.has(n.kind) && rendersOwnElement(n);
    const ids = new Set<string>();
    const walk = (list: Node[], trail: number[], unmarked: boolean) => {
      list.forEach((n: Node, i: number) => {
        const t = [...trail, i];
        if (!unmarked && answers(n) && !live.has(t.join("."))) ids.add(n.id);
        if (Array.isArray(n.children)) walk(n.children, t, unmarked || isInlineRun(n.children));
      });
    };
    walk(model.nodes, [], false);
    return ids;
  }, [renderedPaths, model, editedRel]);

  const stateIds = React.useMemo(() => {
    const empty = { hidden: new Set<string>(), inert: new Set<string>() };
    if (!nodeStates || !model) return empty;
    const prefix = editedRel ? `${editedRel}|` : "";
    const local = (p: string) => prefix && p.startsWith(prefix) ? p.slice(prefix.length) : p;
    const byPath = new Map<string, string>();
    const walk = (list: Node[], trail: number[]) => {
      list.forEach((n: Node, i: number) => {
        const t = [...trail, i];
        byPath.set(t.join("."), n.id);
        if (Array.isArray(n.children)) walk(n.children, t);
      });
    };
    walk(model.nodes, []);
    const ids = (paths: Iterable<string> | null | undefined) => {
      const set = new Set<string>();
      for (const p of paths || []) {
        const id = byPath.get(local(p));
        if (id) set.add(id);
      }
      return set;
    };
    return { hidden: ids(nodeStates.hidden), inert: ids(nodeStates.inert) };
  }, [nodeStates, model, editedRel]);

  const pathFor = (id: string | null | undefined) => {
    if (!id || !model) return null;
    const trail = pathOfNode(model.nodes, id);
    if (!trail) return null;
    const path = trail.join(".");
    return editedRel ? `${editedRel}|${path}` : path;
  };

  // selectionKeysRef wiring
  const relOf = (abs: string | null | undefined) => {
    if (!abs || !project?.path) return null;
    return abs.replace(project.path + "/", "");
  };
  const openRel = relOf(currentPage?.path);
  const leafTrail = model && selectedId ? pathOfNode(model.nodes, selectedId) : null;
  selectionKeysRef.current = !openRel
    ? []
    : [
        ...editStack
          .slice(1)
          .map((entry, i) => {
            const host = relOf(editStack[i]?.path);
            return entry.hostKey && host ? `${host}#${trailOf(entry.hostKey).join(".")}` : null;
          })
          .filter((x): x is string => typeof x === "string"),
        selectedId === "frontmatter"
          ? `${openRel}#frontmatter`
          : leafTrail
            ? `${openRel}#${leafTrail.join(".")}`
            : `${openRel}#`,
      ];

  // ---------------------------------------------------------------------------
  // Prop schema + nested trail
  // ---------------------------------------------------------------------------
  const propSchemaFile = definitionPath;
  const propSchemaFileLabel = propSchemaFile ? (String(propSchemaFile).split("/").pop() ?? "") : "";
  const nestedInstanceDefinition =
    definitionOpen && selectedId === "layout"
      ? scan.layouts.find((l) => l.name === currentLayoutName) || null
      : definitionOpen && (selectedNode as Node | null)?.kind === "component" && model
        ? definitionOf(model, selectedNode as Node, insertables)
        : null;
  const nestedTrail =
    definitionOpen && nestedInstanceDefinition
      ? {
          definitionLabel: propSchemaFileLabel || currentPage?.name || "definition",
          instanceLabel:
            selectedId === "layout"
              ? currentLayoutName || nestedInstanceDefinition.name
              : (selectedNode as Node | null)?.name || nestedInstanceDefinition.name,
        }
      : null;
  const openNestedSchema = () => {
    if (!nestedTrail) return;
    if (selectedId === "layout" && currentLayoutName) {
      void openComponent(currentLayoutName, pathFor("layout"));
      return;
    }
    const sel = selectedNode as Node | null;
    if (sel?.kind === "component" && sel.name && selectedId) {
      void openComponent(sel.name, pathFor(selectedId));
    }
  };

  // ---------------------------------------------------------------------------
  // overlayInfo
  // ---------------------------------------------------------------------------
  const overlayInfo = (p: string) => {
    if (!model || !p) return null;
    const n = nodeAtPath(model.nodes, trailOf(p));
    if (!n) return null;
    const label = n.id === "layout" ? currentLayoutName || n.name : crumbLabel(n);
    const kind =
      n.kind === "component" && !n.dynamicTag
        ? "component"
        : n.kind === "map" || n.kind === "cond" || n.kind === "branch"
          ? "map"
          : "element";
    const tag = n.kind === "element" || n.kind === "raw" ? n.name : null;
    return {
      label,
      kind,
      tag,
      astroAsset: !!n.astroAsset,
      dynamicTag: !!n.dynamicTag,
      nodeKind: n.kind,
      isLayout: n.id === "layout",
      bound: kind === "element" && isDataBound(n),
      clientDirective: kind === "component" ? clientDirectiveOf(n) : null,
    };
  };

  // ---------------------------------------------------------------------------
  // openCodeDock
  // ---------------------------------------------------------------------------
  const openCodeDock = () => {
    useWorkspaceStore.getState().openCode();
    return true;
  };
  openCodeDockRef.current = openCodeDock;

  // ---------------------------------------------------------------------------
  // bindContext
  // ---------------------------------------------------------------------------
  const pageEntry = editStack[0] || currentPage;
  const patternRoute = pageEntry?.route;
  const focusPath = currentPage?.kind === "component" ? currentPage.focusPath : null;
  const focusOcc = currentPage?.kind === "component" ? (currentPage.focusOcc ?? 0) : 0;
  const focusWhole = currentPage?.kind === "component" && !!currentPage.focusWhole;
  const dynamicEntry = dynamicPaths[dynamicIndex] || null;
  const editedEntry = insertables.find((c) => c.path === currentPage?.path) || null;
  const bindContext = loopContext && {
    ...loopContext,
    propsSample: currentPage?.kind === "component" ? instanceProps : dynamicEntry?.props || null,
    propsSchema: schemaFor(editedEntry),
    collectionSamples,
    collections,
    onNeedSample: requestCollectionSample,
    ensureQuery: ensureCollectionQuery,
    entryNav:
      dynamicPaths.length > 1
        ? {
            index: dynamicIndex,
            count: dynamicPaths.length,
            label: typeof dynamicEntry?.label === "string" ? dynamicEntry.label : "",
            onStep: (dir: number) =>
              usePageStore.getState().setDynamicIndex((i) => (i + dir + dynamicPaths.length) % dynamicPaths.length),
          }
        : undefined,
  };

  // ---------------------------------------------------------------------------
  // commentAbove helper (for panelCtx)
  // ---------------------------------------------------------------------------
  const commentAbove = (m: PageModel, nodeId: string) => {
    if (!m || !nodeId) return null;
    const found = findParentList(m, nodeId);
    if (!found || found.index === 0) return null;
    const prev = found.list[found.index - 1];
    return prev && prev.kind === "comment" ? prev : null;
  };

  // ---------------------------------------------------------------------------
  // panelCtx assembly
  // ---------------------------------------------------------------------------
  const panelCtx: EditorPanelContextValue = {
    showToast,
    flushSave,
    pathFor,
    setManagerView: (panel, view) => useWorkspaceStore.getState().setView(panel, view),
    insertNamedComponent: (name) => {
      const state = pageStateRef.current.pageState;
      const target =
        state?.editable && state.model
          ? canvasHandlers.insertTargetFor(state.model, selectedIdRef.current, { type: "component", name })
          : null;
      void addComponent(name, target);
    },
    beginNavigatorDrag: () => useWorkspaceStore.getState().setView("manager", "navigator"),
    openComponentAtNode: (name, nodeId) => { void openComponent(name, pathFor(nodeId)); },
    openComponentFile: (name, filePath) => { void openComponent(name, undefined, 0, filePath); },
    applyLayout: (layout: unknown) => {
      if (typeof layout === "string") void changeLayout(layout);
      else if (layout == null) void changeLayout("");
    },
    selectPage,
    selectRoute,
    createPage,
    deletePage,
    movePageTo,
    createPageFolder,
    renamePageFolder,
    deletePageFolder,
    pageState,
    emptyNodeIds,
    liveClassesById,
    hiddenNodeIds: stateIds.hidden,
    inertNodeIds: stateIds.inert,
    createFrom: createFrom ?? null,
    currentLayoutName: currentLayoutName || "",
    openFileSrcRel,
    definitionPath,
    nestedTrail,
    openNestedSchema,
    selectsComponentOrLayout,
    moveNode,
    removeNode,
    copyNode,
    duplicateNode,
    convertNode,
    unlinkNode,
    canConvertNode,
    canUnlinkNode,
    pasteNode,
    hasClipboard: () => !!nodeClipboardRef.current,
    setRawSource,
    addComponent,
    historyTick,
    deleteComponent,
    componentUsage,
    pageInstancesOf,
    createComponentFromSelection: canvasHandlers.createComponentFromSelection,
    createBlankComponent: canvasHandlers.createBlankComponent,
    refreshGit,
    previewCommit,
    exitCommitPreview,
    openHistoryFile: (f) => {
      const page = scan.pages.find((p) => p.path.endsWith(f.path));
      if (page) void selectPage(page);
      else showToast(`${f.path} isn't a page — nothing to open on the canvas.`, "info");
    },
    restoreHistoryFile: async (commit, file) => {
      if (!(await confirmDialog({ title: `Put ${file.label} back?`, body: `It goes back to how it was in "${commit.subject}", and lands as an unsaved change — so you can look at it and undo it like any other edit.`, confirmLabel: "Put it back" }))) return;
      try {
        const r = await ipc.git.restoreFile({ projectPath: project!.path, ref: commit.hash, path: file.path });
        if (!r.ok) throw new Error(r.error.message);
        const restored = isRecord(r.value) ? r.value : null;
        if (restored?.["missing"] === true) {
          showToast(typeof restored["message"] === "string" ? restored["message"] : "Could not restore that file", "error");
          return;
        }
        await reloadFromDisk();
        showToast(`${file.label} is back to how it was`, "success");
      } catch (err) {
        showToast(cleanError(err), "error");
      }
    },
    restoreHistoryProject: async (commit) => {
      if (!(await confirmDialog({ title: `Take everything back to "${commit.subject}"?`, body: "Anything you haven't saved is put aside first, so nothing is lost. Your saved history stays exactly as it is — this lands as a set of unsaved changes you can look over, keep, or undo.", confirmLabel: "Take it back" }))) return;
      setBusy("Going back…");
      try {
        const r = await ipc.git.restoreProject({ projectPath: project!.path, ref: commit.hash });
        if (!r.ok) throw new Error(r.error.message);
        const restored = isRecord(r.value) ? r.value : null;
        await refreshGit();
        await reloadFromDisk();
        showToast(restored?.["parked"] ? "The project is back — your unsaved work is waiting on this branch" : "The project is back to how it was", "success");
      } catch (err) {
        showToast(cleanError(err), "error");
      } finally {
        setBusy(null);
      }
    },
    switchHistoryBranch: async (b) => {
      try {
        await flushSave();
        const r = await ipc.git.checkout({ projectPath: project!.path, branch: b });
        if (!r.ok) throw new Error(r.error.message);
        if (r.value?.blocked) {
          useGitStore.getState().setBranchSwitch({ from: gitInfo?.branch || "this branch", branch: b, files: r.value.files || [] });
          return;
        }
        await refreshGit();
        await reloadFromDisk();
        showToast(r.value?.restored ? `Picked your changes back up on ${b}` : `Switched to ${b}`, "success");
      } catch (err) {
        showToast(cleanError(err), "error");
      }
    },
    mergeHistoryBranch: (b) =>
      mergeBranchAction({
        projectPath: project!.path,
        branch: b,
        into: gitInfo?.branch || "",
        trunk: gitInfo?.trunk ?? null,
        run: (fn) =>
          fn()
            .then(async () => { await refreshGit(); await reloadFromDisk(); })
            .catch((err) => showToast(cleanError(err), "error")),
        showToast,
        onConflict: (r) => {
          const wire = asWireConflict(r);
          if (wire) useGitStore.getState().setMergeConflict(wire);
        },
      }),
    deleteHistoryBranch: (b) =>
      deleteBranchAction({
        projectPath: project!.path,
        branch: b,
        parked: (gitInfo?.parked || []).includes(b),
        run: (fn) => fn().then(refreshGit).catch((err) => showToast(cleanError(err), "error")),
        showToast,
      }),
    openAssetFile,
    endAssetPick,
    pushCommand,
    model: model ?? null,
    selectedNode,
    selectedSchema,
    slotOptions,
    loopContext,
    bindContext,
    linkContext,
    tagOptions,
    insertables,
    frontmatterCode,
    comment:
      model && selectedId
        ? noteText(commentAbove(model, selectedId)?.value)
        : undefined,
    takesSlotText:
      (selectedNode as Node | null)?.kind === "component" &&
      (insertables.find((c) => c.name === (selectedNode as Node).name)?.slots || []).includes("default"),
    allowAttrs:
      (selectedNode as Node | null)?.kind === "element" ||
      !!(selectedNode as Node | null)?.dynamicTag ||
      ((selectedNode as Node | null)?.kind === "component" &&
        !!insertables.find((c) => c.name === (selectedNode as Node).name)?.hasRest),
    setProp: (propName, value, immediate) => {
      if (selectedId) setProp(selectedId, propName, value, immediate);
    },
    setProps: (nodeId, patch) => { setProps(nodeId, patch); },
    setAssetProp,
    renameProp: (oldName, newName) => { if (selectedId) renameProp(selectedId, oldName, newName); },
    changeTag: async (tag) => {
      if (!selectedId) return false;
      if (/^[A-Z]/.test(tag)) return changeNodeKind(selectedId, tag);
      await changeElementTag(selectedId, tag);
      return true;
    },
    setComment: (text) => { if (selectedId) setComment(selectedId, text); },
    setNodeText: (value, renames) => {
      if (selectedId === "frontmatter") setFrontmatter(value);
      else if (selectedId) setNodeText(selectedId, value, renames);
    },
    setNodeContent: (value) => { if (selectedId) setNodeContent(selectedId, value); },
    setNodeInline: (kids) => {
      if (!selectedId) return;
      const asNodes: Node[] = [];
      for (const k of kids) {
        const node = asPageNode(k);
        if (node) asNodes.push(node);
      }
      setNodeInline(selectedId, asNodes);
    },
    setExtraFrontmatter,
    toggleElseBranch: (want) => { if (selectedId) toggleElseBranch(selectedId, want); },
    openCodeDock,
    openSymbolFile: (name) => void openSymbolFile(name, frontmatterCode),
    addClassToNode,
    writeStyleNode: (nodeId, css, immediate) => {
      const m = pageStateRef.current.pageState?.model;
      if (!m || !findNodeById(m.nodes, nodeId)) return false;
      setNodeText(nodeId, css, undefined, immediate || "live");
      return true;
    },
  };

  // ---------------------------------------------------------------------------
  // Return
  // ---------------------------------------------------------------------------
  return {
    canvasHandlers,
    panelCtx,
    managerGroups,
    selectsComponentOrLayout,
    toursOpen,
    completedTourIds,
    tourRunning,
    activeTourId,
    tourStepIndex,
    tourResolved,
    openTours,
    closeTours,
    startTour,
    dismissTour,
    handleTourPrev,
    handleTourNext,
    resetTours,
    compassButtonRef,
    appMode,
    appModeRef,
    openCodeDockRef,
    selectionKeysRef,
    nodeClipboardRef,
    cmsOpenRef,
    model,
    frontmatterCode,
    liveClassesById,
    editedRel,
    openFileSrcRel,
    crumbs,
    emptyNodeIds,
    stateIds,
    selectedNode,
    selectedSchema,
    slotOptions,
    loopContext,
    bindContext,
    linkContext,
    tagOptions,
    createFrom,
    currentLayoutName,
    layoutNode,
    nestedTrail,
    openNestedSchema,
    pageEntry,
    patternRoute,
    focusPath,
    focusOcc,
    focusWhole,
    leaveIdeMode,
    requestEditorMode,
    toggleIdeMode,
    openComponent,
    closeComponent,
    endAssetPick,
    enterPreview,
    exitPreview,
    createPage,
    deletePage,
    movePageTo,
    createPageFolder,
    renamePageFolder,
    deletePageFolder,
    addComponent,
    resolveImportPath,
    copyNode,
    pasteNode,
    addClassToNode,
    changeNodeKind,
    changeLayout,
    deleteComponent,
    componentUsage,
    pageInstancesOf,
    canConvertNode,
    convertNode,
    canUnlinkNode,
    unlinkNode,
    propsNeededFor,
    pathFor,
    overlayInfo,
    openCodeDock,
    previewIframeRef,
  };
}
