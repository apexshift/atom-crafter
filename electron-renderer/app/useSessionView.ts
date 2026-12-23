// consumer: editor session — what the canvas and inspectors show for the open page and selection (#706)
//
// Subscribes to the stores the view depends on and memoises the pure
// derivations in sessionTreeView / sessionInspectorView. The only side
// effects are the ones that follow the model or the selection: switching
// the inspector to Props for a component, and resetting canvas reports.

import { useMemo, useRef } from "react";
import { useExternalSync } from "../framework";
import { usePageStore, filePathOf, routeOf } from "../client/page/usePageStore";
import { useCanvasStore } from "../client/canvas/useCanvasStore";
import { selectAnchorId, useSelectionStore } from "../client/selection/useSelectionStore";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { liveClassesById as classesByNodeId, liveTagsById as tagsByNodeId } from "../features/style-panel/class/liveClasses.js";
import type { Insertable, Node, PageModel } from "../../engine/page/pageModel";
import { frontmatterText } from "../../engine/astro/print";
import { nameOf, type SelectedNode } from "../../engine/page/node";
import type { EditorPageState } from "../features/pages/usePageModel";
import {
  findNodeById,
  editedRelOf,
  openFileSrcRelOf,
  canvasPathOf,
  crumbLabelOf,
  crumbsOf,
  emptyNodeIdsOf,
  stateIdsOf,
  selectionKeysOf,
  overlayInfoOf,
} from "./sessionTreeView.ts";
import {
  currentLayoutNameOf,
  selectedSchemaOf,
  slotOptionsOf,
  loopContextOf,
  sectionIdsOf,
  tagOptionsOf,
  createFromOf,
  definitionOf,
} from "./sessionInspectorView.ts";

export type SessionViewDeps = {
  pageState: EditorPageState;
  insertables: (Insertable & { hasRest?: boolean })[];
  propsNeededFor: (model: PageModel, node: Node) => string[];
  definitionOpen: boolean;
  definitionPath: string | null;
  openComponent: (name: string, hostPath?: string | null) => Promise<void>;
};

export function useSessionView({
  pageState,
  insertables,
  propsNeededFor,
  definitionOpen,
  definitionPath,
  openComponent,
}: SessionViewDeps) {
  const selectedId = useSelectionStore(selectAnchorId);
  const scan = usePageStore((s) => s.scan);
  const project = usePageStore((s) => s.project);
  const currentPage = usePageStore((s) => s.currentPage);
  const editStack = usePageStore((s) => s.editStack);
  const nodeClasses = useCanvasStore((s) => s.nodeClasses);
  const nodeTags = useCanvasStore((s) => s.nodeTags);
  const nodeStates = useCanvasStore((s) => s.nodeStates);
  const renderedPaths = useCanvasStore((s) => s.renderedPaths);

  // Selection-driven inspector tab switch: a component or the layout shows Props.
  const selectsComponentOrLayout =
    selectedId === "layout" ||
    (!!selectedId && findNodeById(pageState?.model?.nodes || [], selectedId)?.kind === "component");

  useExternalSync(() => {
    if (!selectedId) return;
    if (selectsComponentOrLayout) {
      useWorkspaceStore.getState().setView("inspector", "props");
    } else {
      const current = useWorkspaceStore.getState().inspector.view;
      if (current === "props") useWorkspaceStore.getState().setView("inspector", "settings");
    }
  }, [selectedId, selectsComponentOrLayout]);

  const model = pageState?.editable ? pageState.model : null;

  // Only canvas edits (dirty models) count as "canvas changed since the dock
  // loaded". Clean swaps — page open, disk reload, code-dock Apply (#723) —
  // must not trip the dock's overwrite warning.
  const modelDirty = !!pageState?.dirty;
  useExternalSync(() => {
    if (modelDirty && useWorkspaceStore.getState().codeOpen) useCanvasStore.getState().bumpCanvasSeq();
    useCanvasStore.getState().clearReports();
  }, [model]);

  const frontmatterCode = model ? frontmatterText(model) : "";

  const selectedNode: SelectedNode | null | undefined =
    model && selectedId
      ? selectedId === "frontmatter"
        ? { id: "frontmatter", kind: "frontmatter", value: frontmatterCode }
        : findNodeById(model.nodes, selectedId)
      : null;

  const editable = !!pageState?.editable;
  const createFrom = useMemo(
    () => createFromOf(editable, selectedNode, model, propsNeededFor),
    [editable, selectedNode, model, propsNeededFor],
  );

  const layoutNode = model ? findNodeById(model.nodes, "layout") : null;
  const currentLayoutName = currentLayoutNameOf(model, layoutNode, scan.layouts);
  const selectedSchema = selectedSchemaOf(selectedNode, selectedId, scan.layouts, currentLayoutName, insertables);
  const slotOptions = selectedNode
    ? slotOptionsOf(model, selectedId, scan.layouts, currentLayoutName, insertables)
    : null;
  const loopContext = selectedNode ? loopContextOf(model, selectedId) : null;
  const linkContext = { pages: scan.pages, sectionIds: sectionIdsOf(model) };
  const tagOptions = useMemo(() => tagOptionsOf(insertables, model), [insertables, model]);

  const editedRel = editedRelOf(editStack, project?.path);
  const prefix = editedRel ? `${editedRel}|` : "";
  const freshLive = useMemo(
    () => (nodeClasses && model ? classesByNodeId(nodeClasses, model.nodes, prefix) : null),
    [nodeClasses, model, prefix],
  );
  const freshTags = useMemo(
    () => (nodeTags && model ? tagsByNodeId(nodeTags, model.nodes, prefix) : null),
    [nodeTags, model, prefix],
  );
  const retainedLive = useRef<Map<string, string[]> | null>(null);
  const retainedTags = useRef<Map<string, string> | null>(null);
  const retainedFor = useRef<string | null>(null);
  const pageKey = pageState?.path ?? null;
  if (retainedFor.current !== pageKey) {
    retainedFor.current = pageKey;
    retainedLive.current = null;
    retainedTags.current = null;
  }
  useExternalSync(() => {
    useCanvasStore.getState().clearCanvasHidden();
  }, [pageKey]);
  if (freshLive) retainedLive.current = freshLive;
  if (freshTags) retainedTags.current = freshTags;
  const liveClassesById = freshLive ?? retainedLive.current;
  const liveTagsById = freshTags ?? retainedTags.current;
  const openFileSrcRel = openFileSrcRelOf(editStack[editStack.length - 1]?.path || filePathOf(currentPage), project?.path);

  const crumbLabel = (n: Node) => crumbLabelOf(n, currentLayoutName, liveClassesById, model);
  const crumbs = crumbsOf(currentPage ? currentPage.name : null, model, selectedId, crumbLabel);
  const emptyNodeIds = useMemo(
    () => emptyNodeIdsOf(renderedPaths, model, editedRel),
    [renderedPaths, model, editedRel],
  );
  const stateIds = useMemo(() => stateIdsOf(nodeStates, model, editedRel), [nodeStates, model, editedRel]);
  const pathFor = (id: string | null | undefined) => canvasPathOf(model, editedRel, id);
  const overlayInfo = (p: string) => overlayInfoOf(model, p, currentLayoutName, crumbLabel);

  const selectionKeysRef = useRef<string[]>([]);
  selectionKeysRef.current = selectionKeysOf(editStack, filePathOf(currentPage), project?.path, model, selectedId);

  // Nested trail: an instance selected inside an open definition can be opened in turn.
  const propSchemaFileLabel = definitionPath ? (String(definitionPath).split("/").pop() ?? "") : "";
  const nestedInstanceDefinition =
    definitionOpen && selectedId === "layout"
      ? scan.layouts.find((l) => l.name === currentLayoutName) || null
      : definitionOpen && selectedNode?.kind === "component" && model
        ? definitionOf(model, selectedNode, insertables)
        : null;
  const nestedTrail =
    definitionOpen && nestedInstanceDefinition
      ? {
          definitionLabel: propSchemaFileLabel || currentPage?.name || "definition",
          instanceLabel:
            selectedId === "layout"
              ? currentLayoutName || nestedInstanceDefinition.name
              : (selectedNode?.kind !== "frontmatter" ? nameOf(selectedNode) : undefined) || nestedInstanceDefinition.name,
        }
      : null;
  const openNestedSchema = () => {
    if (!nestedTrail) return;
    if (selectedId === "layout" && currentLayoutName) {
      void openComponent(currentLayoutName, pathFor("layout"));
      return;
    }
    if (selectedNode?.kind === "component" && selectedNode.name && selectedId) {
      void openComponent(selectedNode.name, pathFor(selectedId));
    }
  };

  const pageEntry = editStack[0] || currentPage;
  const isComponent = currentPage?.kind === "component";

  return {
    selectedId,
    model,
    frontmatterCode,
    selectedNode,
    selectsComponentOrLayout,
    createFrom,
    layoutNode,
    currentLayoutName,
    selectedSchema,
    slotOptions,
    loopContext,
    linkContext,
    tagOptions,
    editedRel,
    liveClassesById,
    liveTagsById,
    openFileSrcRel,
    crumbs,
    emptyNodeIds,
    stateIds,
    pathFor,
    overlayInfo,
    selectionKeysRef,
    nestedTrail,
    openNestedSchema,
    pageEntry,
    patternRoute: routeOf(pageEntry) ?? undefined,
    focusPath: isComponent ? currentPage.focusPath : null,
    focusOcc: isComponent ? (currentPage.focusOcc ?? 0) : 0,
    focusWhole: isComponent && !!currentPage.focusWhole,
  };
}

export type SessionView = ReturnType<typeof useSessionView>;
