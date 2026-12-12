// consumer: editor session — drilling into a component definition and back out (#706)
//
// Opening a component instance pushes its definition onto the edit stack,
// remembering which instance it came from so the canvas can keep showing it
// in place. While a definition is open the Manager rail gains Prop Schema,
// and the user is moved onto it (and back off it when they leave).

import { useCallback, useMemo, useRef, type RefObject } from "react";
import { useSubscription } from "../../framework/index.ts";
import { ipc } from "../../platform/ipc";
import { usePageStore, filePathOf, drillInEntry, type CurrentPage, type OpenFileDeps } from "../../client/page/usePageStore";
import { nodeAtPath } from "../../../engine/page/pageModelQueries.js";
import { useWorkspaceStore } from "../../client/workspace/useWorkspaceStore.ts";
import { railFooter, railGroups } from "../../primitives/ui/managerGroups.ts";
import { viewWithoutDesignSystem } from "./designSystemGate.ts";
import {
  PROP_SCHEMA_TAB,
  STRUCTURE_TAB,
  onPropSchemaGateEnter,
  onPropSchemaGateLeave,
} from "../../app/pagePropSchemaGate.ts";
import type { EditorPageState } from "./usePageModel";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

export type ComponentDrillingDeps = {
  pageStateRef: RefObject<{ currentPage: CurrentPage | null; pageState: EditorPageState }>;
  projectRef: RefObject<{ path: string } | null>;
  openFileDepsRef: RefObject<OpenFileDeps>;
  showToast: (msg: string, kind?: string) => void;
};

export function useComponentDrilling({ pageStateRef, projectRef, openFileDepsRef, showToast }: ComponentDrillingDeps) {
  const components = usePageStore((s) => s.scan.components);
  const layouts = usePageStore((s) => s.scan.layouts);
  const currentPage = usePageStore((s) => s.currentPage);

  const openComponent = useCallback(
    async (name: string, hostPath?: string | null, hostOcc = 0, filePath: string | null = null) => {
      const { currentPage: host, pageState: state } = pageStateRef.current;
      const spec = (state?.model?.imports || []).find((i) => i.name === name)?.path;
      let comp: { name: string; path: string } | undefined | null = null;
      if (filePath) {
        comp =
          components.find((c) => c.path === filePath) ||
          layouts.find((l) => l.path === filePath) || { name, path: filePath };
      }
      const fromFile = filePathOf(host);
      if (!comp && spec && fromFile) {
        const proj = projectRef.current;
        if (!proj) return;
        const resolveResult = await ipc.project.resolveImport({
          projectPath: proj.path,
          fromFile,
          spec,
        });
        const resolved = resolveResult.ok && isRecord(resolveResult.value) ? resolveResult.value["path"] : null;
        const file = typeof resolved === "string" ? resolved : null;
        if (file && /\.astro$/i.test(file)) {
          comp = { name: (file.split("/").pop() || name).replace(/\.astro$/i, ""), path: file };
        } else if (file) {
          showToast(`<${name}> is a ${file.split(".").pop()} component — edit it in code.`, "error");
          return;
        }
      }
      comp = comp || components.find((c) => c.name === name) || layouts.find((l) => l.name === name);
      if (!comp) {
        showToast(`Can't find a file for <${name}>.`, "error");
        return;
      }
      const target = comp;
      const hostNode = hostPath
        ? nodeAtPath(
            state?.model?.nodes || [],
            (String(hostPath).split("|").pop() || "0").split(".").map(Number),
          )
        : null;
      const entry = drillInEntry(usePageStore.getState().editStack, target, {
        hostPath,
        hostOcc,
        hostIsLayout: hostNode?.id === "layout",
      });
      const opened = await usePageStore.getState().openFile(entry, openFileDepsRef.current);
      if (!opened) return;
      usePageStore.setState((s) => ({
        editStack: s.editStack.some((e) => e.path === target.path) ? s.editStack : [...s.editStack, entry],
      }));
    },
    [components, layouts, showToast, pageStateRef, projectRef, openFileDepsRef],
  );

  const closeComponent = useCallback(async () => {
    await usePageStore.getState().closeComponent(openFileDepsRef.current);
  }, [openFileDepsRef]);

  // Prop Schema rail gate
  const definitionOpen = currentPage?.kind === "component" && !!currentPage.path;
  const designSystem = useWorkspaceStore((s) => s.designSystemEntitled);
  const managerGroups = useMemo(
    () => railGroups(definitionOpen, designSystem),
    [definitionOpen, designSystem],
  );
  const managerFooter = useMemo(
    () => railFooter(definitionOpen, designSystem),
    [definitionOpen, designSystem],
  );
  const definitionPath = definitionOpen && currentPage?.path ? currentPage.path : null;

  const propSchemaRestoreRef = useRef<string | null>(STRUCTURE_TAB);
  const definitionGateRef = useRef<{ open: boolean; path: string | null }>({ open: false, path: null });

  useSubscription(() => {
    const gate = (page: CurrentPage | null) => {
      const prev = definitionGateRef.current;
      const open = page?.kind === "component" && !!page.path;
      const path = open && page?.path ? page.path : null;
      if (open === prev.open && path === prev.path) return;
      definitionGateRef.current = { open, path };
      const workspace = useWorkspaceStore.getState();
      if (open && !prev.open) {
        const { leftTab: next, restoreTab } = onPropSchemaGateEnter(workspace.manager.view);
        propSchemaRestoreRef.current = restoreTab;
        workspace.setView("manager", next);
      } else if (open && prev.open && path && path !== prev.path) {
        workspace.setView("manager", PROP_SCHEMA_TAB);
      } else if (!open && prev.open) {
        workspace.setView("manager", onPropSchemaGateLeave(propSchemaRestoreRef.current));
      }
    };
    gate(usePageStore.getState().currentPage);
    return usePageStore.subscribe((s) => gate(s.currentPage));
  }, []);

  useSubscription(() => {
    const strip = (entitled: boolean) => {
      const workspace = useWorkspaceStore.getState();
      const next = viewWithoutDesignSystem(workspace.manager.view, entitled);
      if (next !== workspace.manager.view) workspace.setView("manager", next);
    };
    strip(useWorkspaceStore.getState().designSystemEntitled);
    return useWorkspaceStore.subscribe((s, prev) => {
      if (s.designSystemEntitled !== prev.designSystemEntitled) strip(s.designSystemEntitled);
    });
  }, []);

  return { openComponent, closeComponent, definitionOpen, definitionPath, managerGroups, managerFooter };
}
