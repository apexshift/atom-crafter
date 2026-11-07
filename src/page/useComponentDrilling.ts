// consumer: editor session — drilling into a component definition and back out (#706)
//
// Opening a component instance pushes its definition onto the edit stack,
// remembering which instance it came from so the canvas can keep showing it
// in place. While a definition is open the Manager rail gains Prop Schema,
// and the user is moved onto it (and back off it when they leave).

import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import { ipc } from "../ipc/ipc";
import { usePageStore, type CurrentPage, type OpenFileDeps } from "./usePageStore";
import { nodeAtPath } from "./pageModelQueries.js";
import { useWorkspaceStore, selectPanelView } from "../workspace/useWorkspaceStore.ts";
import { railGroups } from "../ui/managerGroups.ts";
import {
  PROP_SCHEMA_TAB,
  onPropSchemaGateEnter,
  onPropSchemaGateLeave,
} from "../panels/propSchemaGate.ts";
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
  const leftTab = useWorkspaceStore(selectPanelView("manager"));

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
      if (!comp && spec && host?.path) {
        const proj = projectRef.current;
        if (!proj) return;
        const resolveResult = await ipc.project.resolveImport({
          projectPath: proj.path,
          fromFile: host.path,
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
        name: target.name,
        path: target.path,
        focusPath,
        focusOcc,
        focusWhole,
        hostKey: hostPath ?? null,
      };
      usePageStore.setState((s) => ({
        editStack: s.editStack.some((e) => e.path === target.path) ? s.editStack : [...s.editStack, entry],
      }));
      await usePageStore.getState().openFile(entry, openFileDepsRef.current);
    },
    [components, layouts, showToast, pageStateRef, projectRef, openFileDepsRef],
  );

  const closeComponent = useCallback(async () => {
    await usePageStore.getState().closeComponent(openFileDepsRef.current);
  }, [openFileDepsRef]);

  // Prop Schema rail gate
  const definitionOpen = currentPage?.kind === "component" && !!currentPage.path;
  const managerGroups = useMemo(() => railGroups(definitionOpen), [definitionOpen]);
  const definitionPath = definitionOpen && currentPage?.path ? currentPage.path : null;

  const leftTabRef = useRef<string | null>(leftTab);
  leftTabRef.current = leftTab;
  const propSchemaRestoreRef = useRef<string | null>("navigator");
  const definitionGateRef = useRef<{ open: boolean; path: string | null }>({ open: false, path: null });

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

  return { openComponent, closeComponent, definitionOpen, definitionPath, managerGroups };
}
