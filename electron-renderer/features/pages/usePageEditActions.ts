// consumer: editor session — structure-edit, convert/unlink, and component actions bound to the open page (#706)
//
// Thin React bindings over the page use-cases: each callback reads the
// current page through refs at call time and hands the use-case its
// collaborators (applyMutation, page repository, toast, selection).

import React, { useCallback, useRef, type RefObject } from "react";
import { ipc } from "../../platform/ipc";
import { pageRepo } from "../../platform/pageRepo";
import { styleRepo } from "../../platform/styleRepo";
import { usePageStore, filePathOf, type CurrentPage, type OpenFileDeps, type PaletteComponent } from "../../client/page/usePageStore";
import { useSelectionStore } from "../../client/selection/useSelectionStore";
import { useWorkspaceStore } from "../../client/workspace/useWorkspaceStore.ts";
import { confirmDialog } from "../../primitives/ui/ConfirmDialog.jsx";
import { propsForExtraction } from "../../app/pagePropsExtract.ts";
import { namesInScope } from "../../../engine/page/dataSuggest.js";
import { loopVarsAt } from "../../../engine/page/pageModelQueries.js";
import type { UndoExtender } from "../../../engine/page/history.ts";
import { canConvertNode as nodeCanConvert, canUnlinkNode as nodeCanUnlink } from "./use-cases/eligibility.ts";
import { convertToComponent } from "./use-cases/convertToComponent.ts";
import {
  commitSheetEdits as commitSheetEditsUseCase,
  readElementSheets as readElementSheetsUseCase,
  readStyleSheets as readStyleSheetsUseCase,
  type SheetText,
} from "./use-cases/elementClassSheets.ts";
import { moveToClass as moveToClassUseCase } from "./use-cases/moveToClass.ts";
import { moveInlineToElementClass as moveInlineToElementClassUseCase } from "./use-cases/moveInlineToElementClass.ts";
import { unlinkComponentInstance } from "./use-cases/unlinkComponent.ts";
import { renameClass as renameClassUseCase } from "./use-cases/renameClass.ts";
import {
  addClassToNode as addClassToNodeUseCase,
  addClassToNodes as addClassToNodesUseCase,
  addOwnClasses as addOwnClassesUseCase,
  setNodesHidden as setNodesHiddenUseCase,
  setAssetProp as setAssetPropUseCase,
  insertComponent as insertComponentUseCase,
  changeNodeKind as changeNodeKindUseCase,
  changeLayout as changeLayoutUseCase,
  type NodeClipboard,
} from "./use-cases/structureEdits.ts";
import {
  copyNodes as copyNodesUseCase,
  duplicateNodes as duplicateNodesUseCase,
  pasteNodes as pasteNodesUseCase,
} from "./use-cases/structureBulkEdits.ts";
import { idsForSelection } from "../../../engine/page/structureBulk.ts";
import type { ApplyMutation, EditorPageState } from "./usePageModel";
import type { ImportPaths, Insertable, MoveTarget, Node, PageModel } from "../../../engine/page/pageModel";
import { isParent } from '../../../engine/page/node';
type ComponentUsageResult = {
  files?: { rel: string; path: string; kind: string; count: number }[];
  total?: number;
  error?: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

function isComponentUsage(v: unknown): v is ComponentUsageResult {
  return v == null || (isRecord(v) && (Reflect.get(v, "files") == null || Array.isArray(Reflect.get(v, "files"))));
}

export type PageEditActionsDeps = {
  applyMutation: ApplyMutation;
  showToast: (msg: string, kind?: string) => void;
  pageStateRef: RefObject<{ currentPage: CurrentPage | null; pageState: EditorPageState }>;
  selectedIdRef: RefObject<string | null>;
  projectRef: RefObject<{ path: string } | null>;
  openFileDepsRef: RefObject<OpenFileDeps>;
  insertables: Insertable[];
};

export function usePageEditActions({
  applyMutation,
  showToast,
  pageStateRef,
  selectedIdRef,
  projectRef,
  openFileDepsRef,
  insertables,
}: PageEditActionsDeps) {
  const components = usePageStore((s) => s.scan.components);
  const layouts = usePageStore((s) => s.scan.layouts);
  const nodeClipboardRef = useRef<NodeClipboard | null>(null);

  const resolveImportPath = useCallback(async (targetPath: string): Promise<ImportPaths> => {
    const pagePath = filePathOf(pageStateRef.current.currentPage);
    if (!pagePath) throw new Error("No page open");
    const pr = await pageRepo.importPathFor({
      pagePath,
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
        { insertable: comp, target, taken: new Set(usePageStore.getState().projectClasses) },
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

  const componentUsage = useCallback(async (comp: PaletteComponent): Promise<ComponentUsageResult> => {
    if (!projectRef.current?.path) return { files: [] };
    const r = await ipc.component.usage({
      projectPath: projectRef.current.path,
      name: comp.name,
      exclude: typeof comp.path === "string" ? comp.path : undefined,
    });
    if (!r.ok) return { error: r.error.message };
    if (isComponentUsage(r.value)) return r.value ?? { files: [] };
    return { files: [] };
  }, [projectRef]);

  // The Components panel owns the create dialog (it also opens from the
  // Structure), and it only notices a request that arrives after it has
  // mounted — so the bump waits a tick for the tab to switch.
  const requestConvert = useCallback(() => {
    useWorkspaceStore.getState().setView("manager", "components");
    setTimeout(() => useWorkspaceStore.getState().bumpCreateRequest(), 0);
  }, []);
  const requestConvertRef = useRef(requestConvert);
  requestConvertRef.current = requestConvert;

  const pageNodeContext = useCallback((nodeId: string) => {
    const m = pageStateRef.current.pageState;
    return { editable: !!m?.editable, model: m?.model ?? null, nodeId };
  }, [pageStateRef]);

  const canConvertNode = useCallback((nodeId: string) => nodeCanConvert(pageNodeContext(nodeId)), [pageNodeContext]);
  const convertNode = useCallback(
    (nodeId: string) => {
      convertToComponent(
        { setSelectedId: useSelectionStore.getState().setSelectedId, requestConvert },
        pageNodeContext(nodeId),
      );
    },
    [requestConvert, pageNodeContext],
  );

  const readElementSheets = useCallback(
    () => readElementSheetsUseCase(styleRepo, projectRef.current?.path),
    [projectRef],
  );

  const readStyleSheets = useCallback(
    () => readStyleSheetsUseCase(styleRepo, projectRef.current?.path),
    [projectRef],
  );

  const commitSheetEdits = useCallback(
    (before: readonly SheetText[], after: readonly SheetText[]) =>
      commitSheetEditsUseCase(styleRepo, before, after),
    [],
  );

  const canUnlinkNode = useCallback((nodeId: string) => nodeCanUnlink(pageNodeContext(nodeId)), [pageNodeContext]);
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
          readElementSheets,
          commitSheetEdits,
        },
        {
          ...pageNodeContext(nodeId),
          hostPath: filePathOf(host),
          projectPath: projectRef.current?.path ?? null,
          scanComponents: components,
          scanLayouts: layouts,
          taken: new Set(usePageStore.getState().projectClasses),
        },
      );
    },
    [applyMutation, commitSheetEdits, components, layouts, readElementSheets, showToast, pageStateRef, projectRef, pageNodeContext],
  );

  const deleteComponent = useCallback(
    async (comp: PaletteComponent & { path: string }) => {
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
        const opened = await usePageStore.getState().openFile(root, openFileDepsRef.current);
        if (!opened) return;
        usePageStore.setState({ editStack: [root] });
      }
      const dr = await pageRepo.delete(comp.path);
      if (!dr.ok) { showToast(dr.error.message, "error"); return; }
      const proj = projectRef.current;
      if (proj) await usePageStore.getState().rescan(proj.path);
      showToast(`Deleted ${comp.name}`, "success");
    },
    [componentUsage, showToast, projectRef, openFileDepsRef],
  );

  const folderMoveTarget = useRef("");

  const moveComponent = useCallback(
    async (comp: PaletteComponent, folder: string) => {
      const proj = projectRef.current;
      if (!proj) return false;
      if ((comp.folder || "") === folder) return true;
      await openFileDepsRef.current.flushSave();
      const moved = await ipc.component.move({ projectPath: proj.path, fromPath: comp.path, folder });
      if (!moved.ok) {
        showToast(moved.error.message, "error");
        return false;
      }
      const newPath = moved.value.path;
      await usePageStore.getState().rescan(proj.path);
      const { editStack, currentPage } = usePageStore.getState();
      const next: { editStack?: typeof editStack; currentPage?: CurrentPage } = {};
      if (editStack.some((e) => e.path === comp.path)) {
        next.editStack = editStack.map((e) => (e.path === comp.path ? { ...e, path: newPath } : e));
      }
      if (
        currentPage &&
        (currentPage.kind === "page" || currentPage.kind === "component") &&
        currentPage.path === comp.path
      ) {
        next.currentPage = { ...currentPage, path: newPath };
      }
      if (next.editStack || next.currentPage) usePageStore.setState(next);
      const state = pageStateRef.current.pageState;
      const readPath = state?.path === comp.path ? newPath : state?.path;
      if (state && readPath) {
        const rr = await pageRepo.read(readPath);
        if (rr.ok) {
          openFileDepsRef.current.setPageState({ ...rr.value, dirty: false, path: readPath });
          if (rr.value.editable && rr.value.model && state.model) {
            usePageStore.getState().publishReloadSelection(
              state.model.nodes,
              rr.value.model.nodes,
              selectedIdRef.current,
            );
          }
        } else if (state.path === comp.path) {
          openFileDepsRef.current.setPageState({ ...state, path: newPath });
        }
      }
      return true;
    },
    [showToast, projectRef, openFileDepsRef, pageStateRef, selectedIdRef],
  );

  const deleteComponentFolder = useCallback(
    async (folder: string) => {
      const proj = projectRef.current;
      if (!proj || !folder) return;
      const scan = usePageStore.getState().scan;
      const inside = scan.components.filter((comp) => {
        const home = comp.folder || "";
        return home === folder || home.startsWith(`${folder}/`);
      });
      if (inside.length === 0) {
        if (!(await confirmDialog({ title: `Delete ${folder}?`, confirmLabel: "Delete folder", danger: true }))) return;
        const dr = await ipc.component.deleteFolder({ projectPath: proj.path, dir: folder });
        if (!dr.ok) { showToast(dr.error.message, "error"); return; }
        await usePageStore.getState().rescan(proj.path);
        return;
      }
      folderMoveTarget.current = "";
      const destinations = (scan.componentFolders ?? []).filter(
        (entry) => entry && entry !== folder && !entry.startsWith(`${folder}/`),
      );
      const answer = await confirmDialog({
        title: `Delete ${folder}?`,
        confirmLabel: "Delete components",
        secondaryLabel: "Move components",
        danger: true,
        body: React.createElement(
          React.Fragment,
          null,
          React.createElement("p", null, `${inside.length} component${inside.length === 1 ? "" : "s"} in this folder.`),
          React.createElement(
            "label",
            { className: "confirm-move" },
            "Move components to",
            React.createElement(
              "select",
              {
                "aria-label": "Move components to",
                defaultValue: "",
                onChange: (event: React.ChangeEvent<HTMLSelectElement>) => {
                  folderMoveTarget.current = event.target.value;
                },
              },
              React.createElement("option", { value: "" }, "src/components"),
              ...destinations.map((entry) => React.createElement("option", { key: entry, value: entry }, entry)),
            ),
          ),
        ),
      });
      if (answer === "secondary") {
        for (const comp of inside) {
          const moved = await moveComponent(comp, folderMoveTarget.current);
          if (!moved) return;
        }
        const dr = await ipc.component.deleteFolder({ projectPath: proj.path, dir: folder });
        if (!dr.ok) { showToast(dr.error.message, "error"); return; }
        await usePageStore.getState().rescan(proj.path);
        return;
      }
      if (answer !== true) return;
      const paths = new Set(inside.map((comp) => comp.path));
      const { editStack: stack } = usePageStore.getState();
      if (stack.some((e) => paths.has(e.path))) {
        const root = stack[0]!;
        const opened = await usePageStore.getState().openFile(root, openFileDepsRef.current);
        if (!opened) return;
        usePageStore.setState({ editStack: [root] });
      }
      for (const comp of inside) {
        const dr = await pageRepo.delete(comp.path);
        if (!dr.ok) {
          showToast(dr.error.message, "error");
          await usePageStore.getState().rescan(proj.path);
          return;
        }
      }
      const removed = await ipc.component.deleteFolder({ projectPath: proj.path, dir: folder });
      if (!removed.ok) { showToast(removed.error.message, "error"); return; }
      await usePageStore.getState().rescan(proj.path);
    },
    [showToast, projectRef, openFileDepsRef, moveComponent],
  );

  const pageInstancesOf = useCallback((name: string) => {
    const model = pageStateRef.current.pageState?.model;
    if (!model) return [];
    const out: { id: string }[] = [];
    const walk = (list: Node[] | null | undefined) => {
      for (const n of list || []) {
        if (n.kind === "component" && n.name === name) out.push({ id: n.id });
        if (isParent(n) && Array.isArray(n.children)) walk(n.children);
      }
    };
    walk(model.nodes);
    return out;
  }, [pageStateRef]);

  const copyNode = useCallback(
    (nodeId: string) => {
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return;
      copyNodesUseCase(
        { setClipboard: (clip) => { nodeClipboardRef.current = clip; }, showToast },
        {
          model: state.model,
          nodeIds: idsForSelection(useSelectionStore.getState().selectedIds, nodeId),
          pagePath: filePathOf(pageStateRef.current.currentPage),
        },
      );
    },
    [showToast, pageStateRef],
  );

  const duplicateNode = useCallback(
    (nodeId: string) => {
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return;
      void duplicateNodesUseCase(
        {
          applyMutation,
          readElementSheets,
          commitSheetEdits,
          setSelectedIds: useSelectionStore.getState().setSelectedIds,
        },
        {
          model: state.model,
          nodeIds: idsForSelection(useSelectionStore.getState().selectedIds, nodeId),
          taken: new Set(usePageStore.getState().projectClasses),
        },
      );
    },
    [applyMutation, readElementSheets, commitSheetEdits, pageStateRef],
  );

  const pasteNode = useCallback(async () => {
    const clip = nodeClipboardRef.current;
    const state = pageStateRef.current.pageState;
    if (!clip || !state?.editable || !state.model) return;
    await pasteNodesUseCase(
      {
        applyMutation,
        pageRepo,
        resolveImportPath,
        showToast,
        setSelectedId: useSelectionStore.getState().setSelectedId,
        readElementSheets,
        commitSheetEdits,
      },
      {
        clipboard: clip,
        model: state.model,
        selectedId: selectedIdRef.current,
        currentPagePath: filePathOf(pageStateRef.current.currentPage),
        insertables,
        taken: new Set(usePageStore.getState().projectClasses),
      },
    );
  }, [applyMutation, readElementSheets, commitSheetEdits, insertables, resolveImportPath, showToast, pageStateRef, selectedIdRef]);

  const addClassToNode = useCallback(
    (nodeId: string, className: string, undo?: { label?: string; extendUndo?: UndoExtender }) => {
      addClassToNodeUseCase({ applyMutation }, {
        nodeId,
        className,
        ...(undo?.label !== undefined ? { label: undo.label } : {}),
        ...(undo?.extendUndo !== undefined ? { extendUndo: undo.extendUndo } : {}),
      });
    },
    [applyMutation],
  );

  const setNodesHidden = useCallback(
    (nodeIds: readonly string[], hidden: boolean) => {
      setNodesHiddenUseCase({ applyMutation }, { nodeIds, hidden });
    },
    [applyMutation],
  );

  const addClassToNodes = useCallback(
    (nodeIds: readonly string[], className: string) => {
      addClassToNodesUseCase({ applyMutation }, { nodeIds, className });
    },
    [applyMutation],
  );

  const addOwnClasses = useCallback(
    (
      edits: readonly { nodeId: string; className: string }[],
      undo?: { label?: string; extendUndo?: UndoExtender },
    ) => {
      addOwnClassesUseCase({ applyMutation }, {
        edits,
        ...(undo?.label !== undefined ? { label: undo.label } : {}),
        ...(undo?.extendUndo !== undefined ? { extendUndo: undo.extendUndo } : {}),
      });
    },
    [applyMutation],
  );

  const moveToClass = useCallback(
    async (nodeId: string, className: string) => {
      const model = pageStateRef.current.pageState?.model;
      if (!model) return;
      await moveToClassUseCase(
        { applyMutation, readStyleSheets, commitSheetEdits },
        { model, nodeId, className },
      );
    },
    [applyMutation, readStyleSheets, commitSheetEdits, pageStateRef],
  );

  const moveInlineToElementClass = useCallback(
    async (nodeId: string) => {
      const model = pageStateRef.current.pageState?.model;
      if (!model) return;
      await moveInlineToElementClassUseCase(
        {
          applyMutation,
          readStyleSheets,
          commitSheetEdits,
          projectPath: projectRef.current?.path,
        },
        { model, nodeId },
      );
    },
    [applyMutation, readStyleSheets, commitSheetEdits, pageStateRef, projectRef],
  );

  const renameClass = useCallback(
    async (from: string, to: string): Promise<boolean> => {
      const state = pageStateRef.current.pageState;
      const projectPath = projectRef.current?.path;
      if (!state?.editable || !state.model || !projectPath) return false;
      const { editStack, currentPage } = usePageStore.getState();
      const openPath = editStack[editStack.length - 1]?.path || filePathOf(currentPage);
      const renameOnDisk = async (a: string, b: string) => {
        const r = await ipc.css.renameClass({ from: a, to: b, skip: openPath ? [openPath] : [] });
        const error = !r.ok ? r.error.message : !r.value.ok ? r.value.error : null;
        if (error !== null) showToast(error, "error");
        return error === null;
      };
      const refresh = async () => {
        await openFileDepsRef.current.flushSave();
        await usePageStore.getState().rescan(projectPath);
      };
      return renameClassUseCase({ applyMutation, renameOnDisk, refresh }, { from, to });
    },
    [applyMutation, openFileDepsRef, pageStateRef, projectRef, showToast],
  );

  const setAssetProp = useCallback(
    async (nodeId: string, propName: string, picked: unknown) => {
      const { pageState: state, currentPage: page } = pageStateRef.current;
      const pagePath = filePathOf(page);
      if (!state?.editable || !state.model || !pagePath) return;
      await setAssetPropUseCase(
        { applyMutation, pageRepo },
        { nodeId, propName, picked, pagePath, projectPath: projectRef.current?.path },
      );
    },
    [applyMutation, pageStateRef, projectRef],
  );

  const changeNodeKind = useCallback(
    async (nodeId: string, newTag: string) => {
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return false;
      return changeNodeKindUseCase(
        { applyMutation, resolveImportPath, readElementSheets, commitSheetEdits },
        { nodeId, newTag, model: state.model, insertables },
      );
    },
    [insertables, resolveImportPath, applyMutation, pageStateRef, readElementSheets, commitSheetEdits],
  );

  const changeLayout = useCallback(
    async (layoutName: string) => {
      const model = pageStateRef.current.pageState?.model;
      if (!model) return;
      await changeLayoutUseCase(
        { applyMutation, resolveImportPath, setSelectedId: useSelectionStore.getState().setSelectedId },
        { layoutName, model, format: model.format, layouts },
      );
    },
    [layouts, resolveImportPath, applyMutation, pageStateRef],
  );

  return {
    nodeClipboardRef,
    requestConvertRef,
    resolveImportPath,
    addComponent,
    propsNeededFor,
    componentUsage,
    canConvertNode,
    convertNode,
    canUnlinkNode,
    unlinkNode,
    deleteComponent,
    moveComponent,
    deleteComponentFolder,
    pageInstancesOf,
    copyNode,
    duplicateNode,
    pasteNode,
    addClassToNode,
    addClassToNodes,
    addOwnClasses,
    renameClass,
    moveToClass,
    moveInlineToElementClass,
    setNodesHidden,
    setAssetProp,
    changeNodeKind,
    changeLayout,
  };
}

export type PageEditActions = ReturnType<typeof usePageEditActions>;
