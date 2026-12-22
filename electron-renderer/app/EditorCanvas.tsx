// consumer: editor shell — canvas slot: the editing preview pane and what it reports back (#706)
import React from "react";
import PreviewPane from "./canvas/PreviewPane.jsx";
import { checkEditable } from "./canvas/checkEditable.js";
import { holdsInlineText, nodeAtPath } from "../../engine/page/pageModelQueries.js";
import { domToNodes } from "../primitives/ui/RichContent.jsx";
import { asPageNode } from "./panelAdapters.ts";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { useCanvasStore } from "../client/canvas/useCanvasStore";
import { selectAnchorId, selectSelectedIds, useSelectionStore } from "../client/selection/useSelectionStore";
import { trailOf } from "./sessionTreeView.ts";
import type { Node } from "../../engine/page/pageModel";
import { nameOf } from "../../engine/page/node";
import type { SessionView } from "./useSessionView.ts";
import type { HistoryControls } from "../../engine/page/history.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

const canvas = () => useCanvasStore.getState();

function receiveRenderedPaths(paths: unknown) {
  if (paths == null) {
    canvas().setRenderedPaths(null);
    return;
  }
  if (paths instanceof Set) {
    const next = new Set<string>();
    for (const p of paths) if (typeof p === "string") next.add(p);
    canvas().setRenderedPaths(next);
    return;
  }
  if (Array.isArray(paths)) {
    canvas().setRenderedPaths(paths.filter((p): p is string => typeof p === "string"));
  }
}

function receiveNodeStates(states: unknown) {
  canvas().setNodeStates(states == null || !isRecord(states) ? null : states);
}

function receiveNodeClasses(classes: unknown) {
  if (classes == null || !isRecord(classes)) {
    canvas().setNodeClasses(null);
    return;
  }
  const next: Record<string, string[] | undefined> = {};
  for (const [k, v] of Object.entries(classes)) {
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) next[k] = v;
    else if (v == null) next[k] = undefined;
  }
  canvas().setNodeClasses(next);
}

function receiveNodeTags(tags: unknown) {
  if (tags == null || !isRecord(tags)) {
    canvas().setNodeTags(null);
    return;
  }
  const next: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(tags)) {
    if (typeof v === "string" && v) next[k] = v;
    else if (v == null) next[k] = undefined;
  }
  canvas().setNodeTags(next);
}

export type EditorCanvasProps = {
  projectPath: string;
  pageUrlPath: string | null;
  startPreview: (path: string) => void;
  view: Pick<
    SessionView,
    "model" | "layoutNode" | "crumbs" | "editedRel" | "pathFor" | "overlayInfo" | "focusPath" | "focusOcc" | "focusWhole"
  >;
  onSelectPath: React.ComponentProps<typeof PreviewPane>["onSelectPath"];
  openComponent: (name: string, hostPath?: string | null, hostOcc?: number) => Promise<void>;
  setNodeInline: (nodeId: string, nodes: Node[]) => void;
  history: HistoryControls;
  children?: React.ReactNode;
};

export function EditorCanvas({
  projectPath,
  pageUrlPath,
  startPreview,
  view,
  onSelectPath,
  openComponent,
  setNodeInline,
  history,
  children,
}: EditorCanvasProps) {
  const devUrl = useWorkspaceStore((s) => s.devUrl);
  const devStatus = useWorkspaceStore((s) => s.devStatus);
  const devLog = useWorkspaceStore((s) => s.devLog);
  const devDiag = useWorkspaceStore((s) => s.devDiag);
  const refreshKey = useCanvasStore((s) => s.refreshKey);
  const activeBreakpoint = useCanvasStore((s) => s.activeBreakpoint);
  const breakpoints = useCanvasStore((s) => s.breakpoints);
  const spacingHover = useCanvasStore((s) => s.spacingHover);
  const selectedId = useSelectionStore(selectAnchorId);
  const selectedIds = useSelectionStore(selectSelectedIds);
  const { model, layoutNode, pathFor, editedRel } = view;

  return (
    <div className="preview" data-tour="canvas">
      <PreviewPane
        spacingHover={spacingHover}
        devUrl={devUrl}
        devStatus={devStatus}
        devLog={devLog}
        devDiag={devDiag}
        route={pageUrlPath}
        refreshKey={refreshKey}
        crumbs={view.crumbs}
        onCrumb={(id) => useSelectionStore.getState().setSelectedId(id || null)}
        onRefresh={() => canvas().setRefreshKey((k) => k + 1)}
        onRestart={() => startPreview(projectPath)}
        projectPath={projectPath}
        pathScope={editedRel ? `${editedRel}|` : ""}
        selPath={pathFor(selectedId)}
        selPaths={selectedIds.flatMap((id) => {
          const path = pathFor(id);
          return path ? [path] : [];
        })}
        pathOfNode={pathFor}
        overlayInfo={view.overlayInfo}
        focusPath={view.focusPath ?? null}
        focusOcc={view.focusOcc}
        focusWhole={view.focusWhole}
        activeBreakpoint={activeBreakpoint}
        onActiveBreakpointChange={(id) => canvas().setActiveBreakpoint(id)}
        breakpoints={breakpoints}
        onBreakpointsChange={(next) => canvas().updateBreakpoints(next)}
        onBreakpointSetBase={(id) => canvas().setBaseBreakpointAction(id)}
        onBreakpointPause={(id, paused) => canvas().pauseBreakpointAction(id, paused)}
        onBreakpointDelete={(id) => canvas().deleteBreakpointAction(id)}
        onSelectPath={onSelectPath}
        onSelectedClasses={(list) => useSelectionStore.getState().receiveClasses(list)}
        onRenderedPaths={receiveRenderedPaths}
        onNodeStates={receiveNodeStates}
        onNodeClasses={receiveNodeClasses}
        onNodeTags={receiveNodeTags}
        onOpenPath={(p, occ) => {
          // Double-clicking a component on the canvas drills into it. With no
          // path the click landed on chrome the layout renders itself (nav,
          // footer) — that markup belongs to the layout, so open the layout,
          // matching what a single click there selects.
          if (!p) {
            const layoutName = nameOf(layoutNode);
            if (layoutName) void openComponent(layoutName, pathFor("layout"));
            return;
          }
          const n = model && nodeAtPath(model.nodes, trailOf(p));
          if (!n) return;
          // astro:assets components have no file behind them to open.
          if (n.kind === "component" && !n.astroAsset) {
            if (n.name) void openComponent(n.name, p, occ ?? undefined);
            return;
          }
          // Nothing to drill into. But a double-click on a paragraph asks
          // to edit its words — that's what the gesture means everywhere
          // else — so it goes where the words are: Settings, caret in
          // Content. Only where that field exists; on a wrapper full of
          // elements the double-click has nothing to offer and does
          // nothing, rather than opening a panel to say so.
          if (holdsInlineText(n)) {
            useWorkspaceStore.getState().setView("inspector", "settings");
            useSelectionStore.getState().setContentFocus((t) => t + 1);
          }
        }}
        onCheckEditable={(path) => (model ? checkEditable(model, path) : { editable: false })}
        history={history}
        onTextEditCommit={(path, innerHTML) => {
          if (!model) return;
          const node = nodeAtPath(model.nodes, trailOf(path));
          if (!node) return;
          const container = document.createElement("div");
          container.innerHTML = innerHTML;
          const asNodes: Node[] = domToNodes(container).flatMap((k) => {
            const n = asPageNode(k);
            return n ? [n] : [];
          });
          setNodeInline(node.id, asNodes);
        }}
      />
      {children}
    </div>
  );
}
