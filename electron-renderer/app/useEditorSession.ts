// consumer: compositor hook — composes the editor session from its parts and assembles panelCtx (#705, #706)
//
// Each concern lives in its own hook; this one wires them together in the
// order their inputs need, then builds the panel context the Manager and
// inspector bodies read. Pure derivations are in sessionTreeView /
// sessionInspectorView; nothing here should grow beyond wiring.

import { useMemo, useRef, type RefObject } from "react";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { usePageStore, filePathOf, type OpenFileDeps, type CurrentPage } from "../client/page/usePageStore";
import { useGitStore } from "../client/git/useGitStore.ts";
import { useCanvasActionHandlers } from "./canvas/useCanvasActionHandlers.js";
import { useInstanceProps } from "../features/props/useInstanceProps.js";
import { useAssetPick } from "../features/assets/useAssetPick.ts";
import { useIdeModeSwitch } from "../features/ide/useIdeModeSwitch.ts";
import { useTourSession } from "../features/tours/useTourSession.ts";
import { useComponentDrilling } from "../features/pages/useComponentDrilling.ts";
import { STRUCTURE_TAB } from "../primitives/ui/managerViewIds.ts";
import { usePageEditActions } from "../features/pages/usePageEditActions.ts";
import { usePageFileActions } from "../features/pages/usePageFileActions.ts";
import { useHistoryActions } from "../features/git/useHistoryActions.ts";
import { usePreviewMode } from "./usePreviewMode.ts";
import { useEditorShortcuts } from "./useEditorShortcuts.ts";
import { usePageData } from "./usePageData.ts";
import { useSessionView } from "./useSessionView.ts";
import { findNodeById } from "./sessionTreeView.ts";
import { schemaFor, commentAbove } from "./sessionInspectorView.ts";
import { noteText } from "../../engine/drag/treeSelection.js";
import { asPageNode } from "./panelAdapters.ts";
import { insertNode, newId } from "../../engine/page/pageModel.ts";
import { structureMoveMany, STRUCTURE_MOVE_LABELS, type StructureMoveDir } from "../../engine/page/structureMove.ts";
import { idsForSelection } from "../../engine/page/structureBulk.ts";
import { unwrapDiv as unwrapDivCommand, wrapInDiv as wrapInDivCommand } from "../../engine/page/structureWrap.ts";
import { styleRepo } from "../platform/styleRepo.ts";
import {
  commitSheetEdits as commitSheetEditsUseCase,
  readStyleSheets as readStyleSheetsUseCase,
} from "../features/pages/use-cases/elementClassSheets.ts";
import { focusStructureRow } from "./canvas/insertFromStructure.ts";
import { useSelectionStore } from "../client/selection/useSelectionStore.ts";
import { styleBlockTarget } from "../features/style-panel/lib/style-surface.ts";
import type { EditorPanelContextValue } from "./editorPanelContext.tsx";
import type { IdeModeController } from "../features/ide/ideModeController.ts";
import type { ApplyMutation, EditorPageState } from "../features/pages/usePageModel";
import type { UndoCommand } from "../../engine/page/history";
import type { Insertable, MoveTarget, Node, PageModel, PropValue } from "../../engine/page/pageModel";
import type { ScanPage } from "../features/pages/PagesPanel.tsx";

type Immediate = boolean | "live";

export type EditorSessionDeps = {
  // from usePageModel
  pageState: EditorPageState;
  setPageState: (s: EditorPageState) => void;
  setProp: (nodeId: string, propName: string, value: PropValue | undefined, immediate?: Immediate) => void;
  setProps: (nodeId: string, patch: Record<string, PropValue | undefined>, immediate?: Immediate) => void;
  moveNode: (nodeId: string, target: MoveTarget) => void;
  removeNode: (nodeId: string) => void;
  removeNodes: (ids: readonly string[]) => void;
  setNodeText: (nodeId: string, value: string, renames?: { from: string; to: string }[], immediate?: Immediate) => void;
  renameProp: (nodeId: string, oldName: string, newName: string) => void;
  changeElementTag: (nodeId: string, newTag: string) => void;
  setComment: (nodeId: string, text: string) => void;
  toggleElseBranch: (nodeId: string, want: boolean) => void;
  setFrontmatter: (val: string) => void;
  setExtraFrontmatter: (val: string) => void;
  setNodeContent: (nodeId: string, value: string) => void;
  setNodeInline: (nodeId: string, kids: Node[]) => void;
  historyTick: number;
  pushCommand: (cmd: UndoCommand) => void;
  flushSave: () => Promise<void>;
  applyMutation: ApplyMutation;
  setSource: (src: string) => void;
  // from useIdeGlue
  ideController: IdeModeController;
  enterIdeMode: () => Promise<void>;
  saveIdeBuffer: () => Promise<void>;
  absToRel: (abs: string) => string;
  // from useCodeWindow
  openAssetFile: (params: { rel: string; name: string }) => Promise<void>;
  openSymbolFile: (name: string, frontmatter: string) => Promise<boolean>;
  // from useGitSync
  refreshGit: () => Promise<unknown>;
  previewCommit: EditorPanelContextValue["previewCommit"];
  exitCommitPreview: () => void;
  // refs / stable callbacks from the compositor
  openFileDepsRef: RefObject<OpenFileDeps>;
  pageStateRef: RefObject<{ currentPage: CurrentPage | null; pageState: EditorPageState }>;
  selectedIdRef: RefObject<string | null>;
  projectRef: RefObject<{ path: string } | null>;
  showToast: (msg: string, kind?: string) => void;
  reloadFromDisk: () => Promise<void>;
  selectPage: (page: ScanPage) => Promise<void>;
  selectRoute: EditorPanelContextValue["selectRoute"];
  setBusy: (msg: string | null) => void;
  insertables: (Insertable & { hasRest?: boolean })[];
  /** The canvas's URL path; the compositor keeps it current. */
  livePathRef: RefObject<string | null>;
  /** Live dev-server URL of the current page; the compositor keeps it current. */
  liveUrlRef: RefObject<string | null>;
};

export function useEditorSession(deps: EditorSessionDeps) {
  const {
    pageState, setPageState, applyMutation, pushCommand, flushSave, historyTick,
    ideController, enterIdeMode, saveIdeBuffer, absToRel,
    openFileDepsRef, pageStateRef, selectedIdRef, projectRef,
    showToast, reloadFromDisk, selectPage, selectRoute, setBusy, insertables,
    refreshGit, previewCommit, exitCommitPreview,
  } = deps;

  // App mode — the scope every shortcut is matched against.
  const leftTab = useWorkspaceStore((s) => s.manager.view);
  const cmsRel = useWorkspaceStore((s) => s.cmsRel);
  const contentName = useWorkspaceStore((s) => s.contentName);
  const wpCollectionMeta = useWorkspaceStore((s) => s.wpCollectionMeta);
  const inPreview = useWorkspaceStore((s) => s.inPreview);
  const codeOpen = useWorkspaceStore((s) => s.codeOpen);
  const codeFullscreen = useWorkspaceStore((s) => s.codeFullscreen);
  const previewRef = useGitStore((s) => s.previewRef);
  const drilledIn = usePageStore((s) => s.editStack.length > 1);
  const currentPage = usePageStore((s) => s.currentPage);

  const cmsOpen = leftTab === "cms" && (!!cmsRel || !!contentName || !!wpCollectionMeta);
  const cmsOpenRef = useRef(false);
  cmsOpenRef.current = cmsOpen;
  const designSystem = useWorkspaceStore((s) => s.designSystemEntitled);
  const appMode = useMemo(
    () => ({
      preview: inPreview || !!previewRef,
      cms: cmsOpen,
      codeDock: codeOpen,
      codeFullscreen,
      drilledIn,
      designSystem,
    }),
    [inPreview, previewRef, cmsOpen, codeOpen, codeFullscreen, drilledIn, designSystem],
  );
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;

  const { endAssetPick } = useAssetPick();
  const ide = useIdeModeSwitch({ ideController, enterIdeMode, absToRel, showToast });
  const tours = useTourSession();
  const preview = usePreviewMode({ livePathRef: deps.livePathRef, pageStateRef, selectPage });
  const drilling = useComponentDrilling({ pageStateRef, projectRef, openFileDepsRef, showToast });
  const edits = usePageEditActions({
    applyMutation, showToast, pageStateRef, selectedIdRef, projectRef, openFileDepsRef, insertables,
  });
  const files = usePageFileActions({ showToast, selectPage, setPageState, pageStateRef });
  const history = useHistoryActions({
    projectRef, showToast, setBusy, flushSave, reloadFromDisk, refreshGit, selectPage,
  });

  const canvasHandlers = useCanvasActionHandlers({
    applyMutation,
    showToast,
    propsNeededFor: edits.propsNeededFor,
    pageState,
    openFile: (entry) => usePageStore.getState().openFile(entry, openFileDepsRef.current),
    closeComponent: () => usePageStore.getState().closeComponent(openFileDepsRef.current),
  });

  useEditorShortcuts({
    appModeRef,
    pageStateRef,
    ideController,
    toggleIdeMode: ide.toggleIdeMode,
    saveIdeBuffer,
    enterPreview: preview.enterPreview,
    exitPreview: preview.exitPreview,
    exitCommitPreview,
    liveUrlRef: deps.liveUrlRef,
    closeComponent: drilling.closeComponent,
  });

  const view = useSessionView({
    pageState,
    insertables,
    propsNeededFor: edits.propsNeededFor,
    definitionOpen: drilling.definitionOpen,
    definitionPath: drilling.definitionPath,
    openComponent: drilling.openComponent,
  });
  const { model, selectedId, selectedNode, pathFor } = view;

  const instanceProps = useInstanceProps();
  const { bindContext } = usePageData({
    pageModel: pageState?.model,
    model,
    applyMutation,
    loopContext: view.loopContext,
    instanceProps,
    propsSchema: schemaFor(insertables.find((c) => c.path === filePathOf(currentPage)) || null),
  });

  const openCodeDock = () => {
    useWorkspaceStore.getState().openCode();
    return true;
  };
  const openCodeDockRef = useRef<(() => boolean) | null>(null);
  openCodeDockRef.current = openCodeDock;

  const componentDef = (name: string | undefined) => insertables.find((c) => c.name === name);
  const { openComponent } = drilling;
  const panelCtx: EditorPanelContextValue = {
    showToast,
    flushSave,
    pathFor,
    setManagerView: (panel, v) => useWorkspaceStore.getState().setView(panel, v),
    insertNamedComponent: (name) => {
      const state = pageStateRef.current.pageState;
      const target =
        state?.editable && state.model
          ? canvasHandlers.insertTargetFor(state.model, selectedIdRef.current, { type: "component", name })
          : null;
      void edits.addComponent(name, target);
    },
    insertFromStructure: (anchor, where) => {
      canvasHandlers.insertFromStructure(anchor, where);
    },
    openStructureInsertSearch: (anchor, where) => {
      useWorkspaceStore.getState().setInsertLock({ anchor, where });
      useWorkspaceStore.getState().setInsertOpen(true);
    },
    beginStructureDrag: () => useWorkspaceStore.getState().setView("manager", STRUCTURE_TAB),
    openComponentAtNode: (name, nodeId) => { void openComponent(name, pathFor(nodeId)); },
    openComponentFile: (name, filePath) => { void openComponent(name, undefined, 0, filePath); },
    applyLayout: (layout: unknown) => {
      if (typeof layout === "string") void edits.changeLayout(layout);
      else if (layout == null) void edits.changeLayout("");
    },
    selectPage,
    selectRoute,
    ...files,
    pageState,
    emptyNodeIds: view.emptyNodeIds,
    liveClassesById: view.liveClassesById,
    liveTagsById: view.liveTagsById,
    hiddenNodeIds: view.stateIds.hidden,
    inertNodeIds: view.stateIds.inert,
    beforeIds: view.stateIds.before,
    afterIds: view.stateIds.after,
    createFrom: view.createFrom ?? null,
    currentLayoutName: view.currentLayoutName || "",
    openFileSrcRel: view.openFileSrcRel,
    definitionPath: drilling.definitionPath,
    nestedTrail: view.nestedTrail,
    openNestedSchema: view.openNestedSchema,
    selectsComponentOrLayout: view.selectsComponentOrLayout,
    moveNode: deps.moveNode,
    moveStructure: (nodeId: string, dir: StructureMoveDir) => {
      const nodeIds = idsForSelection(useSelectionStore.getState().selectedIds, nodeId);
      applyMutation(
        (model: PageModel) => structureMoveMany(model, nodeIds, dir, insertables),
        { label: STRUCTURE_MOVE_LABELS[dir], immediate: true },
      );
    },
    wrapInDiv: (nodeIds: readonly string[]) => {
      const id = newId();
      let wrapped: string | null = null;
      applyMutation(
        (model: PageModel) => {
          const result = wrapInDivCommand({
            model,
            nodeIds,
            id,
            insertables,
            taken: new Set(usePageStore.getState().projectClasses),
          });
          if (!result.ok) return { model, toast: { msg: result.reason, kind: "info" as const } };
          wrapped = result.mutation.nodeId;
          if (result.mutation.nodeId) {
            return { model: result.mutation.model, suggestedNextId: result.mutation.nodeId };
          }
          return { model: result.mutation.model };
        },
        { label: "Wrap in Div", immediate: true },
      );
      if (wrapped) {
        const store = useSelectionStore.getState();
        store.setSelectedId(wrapped);
        store.setRevealTick((n) => n + 1);
        focusStructureRow(wrapped);
      }
    },
    unwrapDiv: (nodeId: string) => {
      void (async () => {
        const state = pageStateRef.current.pageState;
        if (!state?.editable || !state.model) return;
        const sheets = await readStyleSheetsUseCase(styleRepo, projectRef.current?.path);
        const planned = unwrapDivCommand({
          model: state.model,
          stylesheets: sheets,
          nodeId,
          insertables,
        });
        if (!planned.ok) {
          showToast(planned.reason, "info");
          return;
        }
        const extendUndo = await commitSheetEditsUseCase(styleRepo, sheets, planned.mutation.stylesheets);
        applyMutation(
          (live: PageModel) => {
            const result = live === state.model
              ? planned
              : unwrapDivCommand({ model: live, stylesheets: sheets, nodeId, insertables });
            if (!result.ok) return { model: live, toast: { msg: result.reason, kind: "info" as const } };
            if (result.mutation.nodeId) {
              return { model: result.mutation.model, suggestedNextId: result.mutation.nodeId };
            }
            return { model: result.mutation.model };
          },
          { label: "Unwrap", immediate: true, ...(extendUndo ? { extendUndo } : {}) },
        );
        if (planned.mutation.nodeId) focusStructureRow(planned.mutation.nodeId);
      })();
    },
    removeNode: deps.removeNode,
    removeNodes: deps.removeNodes,
    copyNode: edits.copyNode,
    duplicateNode: edits.duplicateNode,
    convertNode: edits.convertNode,
    unlinkNode: edits.unlinkNode,
    canConvertNode: edits.canConvertNode,
    canUnlinkNode: edits.canUnlinkNode,
    pasteNode: edits.pasteNode,
    hasClipboard: () => !!edits.nodeClipboardRef.current,
    setRawSource: deps.setSource,
    addComponent: edits.addComponent,
    historyTick,
    deleteComponent: edits.deleteComponent,
    moveComponent: edits.moveComponent,
    deleteComponentFolder: edits.deleteComponentFolder,
    componentUsage: edits.componentUsage,
    pageInstancesOf: edits.pageInstancesOf,
    createComponentFromSelection: canvasHandlers.createComponentFromSelection,
    createBlankComponent: canvasHandlers.createBlankComponent,
    createComponentFolder: canvasHandlers.createComponentFolder,
    refreshGit,
    previewCommit,
    exitCommitPreview,
    ...history,
    openAssetFile: deps.openAssetFile,
    endAssetPick,
    pushCommand,
    model: model ?? null,
    selectedNode,
    selectedSchema: view.selectedSchema,
    slotOptions: view.slotOptions,
    loopContext: view.loopContext,
    bindContext,
    linkContext: view.linkContext,
    tagOptions: view.tagOptions,
    insertables,
    frontmatterCode: view.frontmatterCode,
    comment: model && selectedId ? noteText(commentAbove(model, selectedId)?.value) : undefined,
    takesSlotText:
      selectedNode?.kind === "component" && (componentDef(selectedNode.name)?.slots || []).includes("default"),
    allowAttrs:
      selectedNode?.kind === "element" ||
      (selectedNode?.kind === "component" && !!selectedNode.dynamicTag) ||
      (selectedNode?.kind === "component" && !!componentDef(selectedNode.name)?.hasRest),
    setProp: (propName, value, immediate) => {
      if (selectedId) deps.setProp(selectedId, propName, value, immediate);
    },
    setProps: (nodeId, patch) => { deps.setProps(nodeId, patch); },
    setAssetProp: edits.setAssetProp,
    renameProp: (oldName, newName) => { if (selectedId) deps.renameProp(selectedId, oldName, newName); },
    changeTag: async (tag) => {
      if (!selectedId) return false;
      if (/^[A-Z]/.test(tag)) return edits.changeNodeKind(selectedId, tag);
      await deps.changeElementTag(selectedId, tag);
      return true;
    },
    changeElementTag: (nodeId, tag) => {
      deps.changeElementTag(nodeId, tag);
    },
    setComment: (text) => { if (selectedId) deps.setComment(selectedId, text); },
    setNodeComment: (nodeId, text) => { deps.setComment(nodeId, text); },
    setNodeText: (value, renames) => {
      if (selectedId === "frontmatter") deps.setFrontmatter(value);
      else if (selectedId) deps.setNodeText(selectedId, value, renames);
    },
    setNodeContent: (value) => { if (selectedId) deps.setNodeContent(selectedId, value); },
    setNodeInline: (kids) => {
      if (!selectedId) return;
      const asNodes: Node[] = [];
      for (const k of kids) {
        const node = asPageNode(k);
        if (node) asNodes.push(node);
      }
      deps.setNodeInline(selectedId, asNodes);
    },
    setExtraFrontmatter: deps.setExtraFrontmatter,
    insertStyleBlock: () => {
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return;
      const id = newId();
      applyMutation(
        (model) => insertNode(
          model,
          { id, kind: 'raw', name: 'style', props: {}, inner: '' },
          styleBlockTarget(model.nodes),
        ),
        { label: 'Insert style block', immediate: true },
      );
      useSelectionStore.getState().setSelectedId(id);
    },
    toggleElseBranch: (want) => { if (selectedId) deps.toggleElseBranch(selectedId, want); },
    openCodeDock,
    openSymbolFile: (name) => void deps.openSymbolFile(name, view.frontmatterCode),
    addClassToNode: edits.addClassToNode,
    addClassToNodes: edits.addClassToNodes,
    addOwnClasses: edits.addOwnClasses,
    renameClass: edits.renameClass,
    moveToClass: edits.moveToClass,
    moveInlineToElementClass: edits.moveInlineToElementClass,
    setNodesHidden: edits.setNodesHidden,
    writeStyleNode: (nodeId, css, immediate) => {
      const m = pageStateRef.current.pageState?.model;
      if (!m || !findNodeById(m.nodes, nodeId)) return false;
      deps.setNodeText(nodeId, css, undefined, immediate || "live");
      return true;
    },
  };

  return {
    panelCtx,
    canvasHandlers,
    managerGroups: drilling.managerGroups,
    managerFooter: drilling.managerFooter,
    tours,
    appMode,
    appModeRef,
    cmsOpenRef,
    openCodeDockRef,
    selectionKeysRef: view.selectionKeysRef,
    nodeClipboardRef: edits.nodeClipboardRef,
    requestConvertRef: edits.requestConvertRef,
    copyNode: edits.copyNode,
    duplicateNode: edits.duplicateNode,
    pasteNode: edits.pasteNode,
    setNodesHidden: edits.setNodesHidden,
    moveStructure: panelCtx.moveStructure,
    wrapInDiv: panelCtx.wrapInDiv,
    canUnlinkNode: edits.canUnlinkNode,
    unlinkNode: edits.unlinkNode,
    requestEditorMode: ide.requestEditorMode,
    openComponent,
    closeComponent: drilling.closeComponent,
    enterPreview: preview.enterPreview,
    exitPreview: preview.exitPreview,
    previewIframeRef: preview.previewIframeRef,
    view,
  };
}

export type EditorSession = ReturnType<typeof useEditorSession>;
