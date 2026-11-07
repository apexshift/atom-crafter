// consumer: compositor hook — editor layout rendering (#705)
import React from "react";
import { BusyOverlay, Toast, StaleClassesGuard } from "../workspace/WorkspaceOverlays.jsx";
import { Titlebar } from "./Titlebar.tsx";
import PreviewPane from "../panels/PreviewPane.jsx";
import GitChip from "../panels/GitChip.jsx";
import { relativeTime } from "../panels/HistoryPanel.jsx";
import { EditorPanelProvider, type EditorPanelContextValue } from "../panels/editorPanelContext.tsx";
import { ManagerViewHost, InspectorViewHost } from "../panels/PanelBodyHost.tsx";
import { ConfirmHost } from "../ui/ConfirmDialog.jsx";
import MergeConflictModal from "../panels/MergeConflictModal.tsx";
import SwitchBranchModal from "../panels/SwitchBranchModal.tsx";
import Panel from "../ui/Panel.tsx";
import Button from "../ui/Button.tsx";
import CodeWindow from "../ui/CodeWindow.jsx";
import PageSwitcher from "../ui/PageSwitcher.jsx";
import InsertSearch from "../ui/InsertSearch.jsx";
import ShortcutsPanel from "../panels/ShortcutsPanel.tsx";
import CommandPalette from "../shortcuts/CommandPalette.tsx";
import ToursMenu from "../ui/ToursMenu.tsx";
import CoachMark from "../ui/CoachMark.tsx";
import CmsView from "../panels/CmsView.jsx";
import ContentView from "../panels/ContentView.jsx";
import WpCollectionView from "../panels/WpCollectionView.jsx";
import VariablesView from "../panels/VariablesView.jsx";
import TerminalDock from "../panels/TerminalDock.jsx";
import CodeDock from "../panels/CodeDock.jsx";
import { cleanError } from "./cleanError.js";
import ModeToggle from "../ide/ModeToggle.tsx";
import IdeShell from "../ide/IdeShell.tsx";
import { AppModeContext } from "../shortcuts/appModeContext";
import ShortcutTooltip from "../shortcuts/ShortcutTooltip.tsx";
import { FloatingDelayGroup } from "../ui/Tooltip.tsx";
import {
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_WARMUP_MS,
} from "../shortcuts/tooltipTimings.ts";
import { BY_ID } from "../../shared/shortcuts/registry.ts";
import {
  PreviewIcon,
  ExternalIcon,
  ChevronLeftIcon,
  ElementComponentIcon,
  TerminalIcon,
  CodeIcon,
  CompassIcon,
  KeyboardIcon,
} from "../icons/index.ts";
import { inspectorRailGroups } from "../ui/inspectorGroups.ts";
import { leaveChangesAndSwitch, commitThenSwitch } from "../git/branchSwitch.ts";
import { tidyUp } from "../git/gitActions.js";
import { ipc } from "../ipc/ipc";
import { editTargetChrome } from "../code-dock/codeDockEditTarget.ts";
import { asPageNode } from "../panels/panelAdapters.ts";
import { domToNodes } from "../ui/RichContent.jsx";
import { checkEditable } from "../canvas/checkEditable.js";
import { holdsInlineText } from "../page/pageModelQueries.js";
import {
  useWorkspaceStore,
} from "../workspace/useWorkspaceStore.ts";
import {
  useCanvasStore,
} from "../canvas/useCanvasStore";
import {
  useSelectionStore,
} from "../selection/useSelectionStore";
import {
  useGitStore,
} from "../git/useGitStore.ts";
import type { EditorMode, IdeModeController } from "../ide/ideModeController.ts";
import type { EditorPageState, UndoCommand } from "../page/usePageModel";
import type {
  CurrentPage,
  ProjectRef,
  ProjectScan,
  DynamicEntry,
  PageStore,
} from "../page/usePageStore";
import type { PreviewInfo, BranchSwitch } from "../git/useGitStore.ts";
import type { DevDiag, CodeWin, VarsGroup } from "../workspace/useWorkspaceStore.ts";
import type { Node, PageModel, Insertable } from "../page/pageModel";
import type { WireConflictResult, ConflictChoices } from "../panels/gitConflictModel.ts";
import type { GitResolveMergeRequest } from "../ipc/ipc";
import type { AppSpacingHover } from "../canvas/useCanvasStore";
import type { Breakpoint } from "../breakpoints/breakpointEditing.ts";
import type { railGroups } from "../ui/managerGroups.ts";
import type { TourResolved } from "../tours/useTourStore.ts";

// ---------------------------------------------------------------------------
// Local helpers
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

function asResolveMergeChoices(
  choices: ConflictChoices,
): GitResolveMergeRequest["choices"] {
  if (choices == null) throw new Error("Invalid merge choice");
  if (typeof choices !== "object") throw new Error("Invalid merge choice");
  if (Array.isArray(choices)) throw new Error("Invalid merge choice");
  for (const value of Object.values(choices)) {
    if (value === "ours" || value === "theirs") continue;
    if (Array.isArray(value)) continue;
    throw new Error("Invalid merge choice");
  }
  return choices as GitResolveMergeRequest["choices"];
}

function nodeAtPath(
  nodes: Node[] | null | undefined,
  trail: number[],
): Node | null {
  let list: Node[] | null | undefined = nodes;
  let node: Node | null = null;
  for (const i of trail) {
    node = list?.[i] ?? null;
    if (!node) return null;
    list = Array.isArray(node.children) ? node.children : [];
  }
  return node;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export type EditorLayoutProps = {
  // App mode context
  appMode: {
    preview: boolean;
    cms: boolean;
    codeDock: boolean;
    codeFullscreen: boolean;
    drilledIn: boolean;
  };

  // Project
  project: ProjectRef;

  // Editor mode
  editorMode: EditorMode;
  ideMode: boolean;
  requestEditorMode: (m: EditorMode) => Promise<void>;
  ideController: IdeModeController;
  saveIdeBuffer: () => Promise<void>;

  // Edit stack & navigation
  editStack: CurrentPage[];
  currentPage: CurrentPage | null;
  scan: ProjectScan;
  selectPage: (page: Parameters<PageStore["selectPage"]>[0]) => Promise<void>;
  closeComponent: () => Promise<void>;

  // Titlebar / preview
  liveUrl: string | null;
  goToUrl: (url: string) => void;
  patternRoute: string | null | undefined;
  dynamicPaths: DynamicEntry[];
  dynamicIndex: number;
  setDynamicIndex: PageStore["setDynamicIndex"];
  dynamicError: string | null;
  devUrl: string | null;
  devStatus: string;
  devLog: string;
  devDiag: DevDiag | null;
  inPreview: boolean;
  previewRef: string | null;
  previewSrc: string | null;
  previewIframeRef: React.RefObject<HTMLIFrameElement | null>;
  enterPreview: () => void;
  exitPreview: () => void;
  exitCommitPreview: () => void;
  previewInfo: PreviewInfo | null;
  oldVersionUrl: string | null;
  refreshKey: number;

  // Tours
  compassButtonRef: React.RefObject<HTMLButtonElement | null>;
  toursOpen: boolean;
  tourRunning: boolean;
  completedTourIds: ReadonlySet<string>;
  tourResolved: TourResolved | null;
  openTours: () => void;
  closeTours: () => void;
  startTour: (id: string) => void;
  dismissTour: () => void;
  handleTourPrev: () => void;
  handleTourNext: () => void;
  resetTours: () => void;

  // Code/terminal docks
  codeOpen: boolean;
  codeFullscreen: boolean;
  termOpen: boolean;
  dockHeight: number;
  setSharedDockHeight: (height: number) => void;
  canvasSeq: number;
  setRawSource: (src: string) => void;
  openImportFile: (name: string) => void;

  // Code window
  isFileWin: boolean;
  codeWin: CodeWin | null;
  codeWinValue: string | null;
  isStagedWin: boolean;
  codeWinBuffer: string | null;
  setAssetFileText: (text: string) => void;
  commitCodeWin: () => void;

  // Insert / shortcuts / palette
  insertOpen: boolean;
  insertables: Insertable[];
  shortcutsOpen: boolean;
  commandPaletteOpen: boolean;

  // Panel context
  panelCtx: EditorPanelContextValue;
  managerGroups: ReturnType<typeof railGroups>;
  selectsComponentOrLayout: boolean;
  pageState: EditorPageState | null;

  // Canvas
  spacingHover: AppSpacingHover | null;
  pageUrlPath: string | null;
  crumbs: { id: string; label?: string }[];
  startPreview: (path: string) => void;
  editedRel: string | null | undefined;
  pathFor: (id: string | null | undefined) => string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  overlayInfo: (p: string) => any;
  focusPath: string | null | undefined;
  focusOcc: number;
  focusWhole: boolean;
  device: string;
  breakpoints: Breakpoint[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  canvasHandlers: Record<string, any>;
  model: PageModel | null | undefined;
  layoutNode: Node | null;
  openComponent: (name: string, hostPath?: string | null, hostOcc?: number, filePath?: string | null) => Promise<void>;
  selectedId: string | null;

  // CMS panels
  leftTab: string | null;
  varsGroup: VarsGroup | null;
  pushCommand: (cmd: UndoCommand) => void;
  contentName: string | null;
  wpCollectionMeta: { name: string; label: string; sourceId: string; restBase: string } | null;
  cmsRel: string | null;
  cmsSettings: boolean;
  bumpCmsTick: () => void;

  // Git
  commitRequest: number;
  reloadFromDisk: () => Promise<void>;
  refreshGit: () => Promise<unknown>;
  showToast: (msg: string, kind?: string) => void;
  flushSave: () => Promise<void>;
  mergeConflict: WireConflictResult | null;
  branchSwitch: BranchSwitch | null;
  branchSwitchBusy: string | null;

  // Busy
  busy: string | null;

  // Inline text edit
  nodeInlineSet: (nodeId: string, nodes: Node[]) => void;
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function EditorLayout({
  appMode,
  project,
  editorMode,
  ideMode,
  requestEditorMode,
  ideController,
  saveIdeBuffer,
  editStack,
  currentPage,
  scan,
  selectPage,
  closeComponent,
  liveUrl,
  goToUrl,
  patternRoute,
  dynamicPaths,
  dynamicIndex,
  setDynamicIndex,
  dynamicError,
  devUrl,
  devStatus,
  devLog,
  devDiag,
  inPreview,
  previewRef,
  previewSrc,
  previewIframeRef,
  enterPreview,
  exitPreview,
  exitCommitPreview,
  previewInfo,
  oldVersionUrl,
  refreshKey,
  compassButtonRef,
  toursOpen,
  tourRunning,
  completedTourIds,
  tourResolved,
  openTours,
  closeTours,
  startTour,
  dismissTour,
  handleTourPrev,
  handleTourNext,
  resetTours,
  codeOpen,
  codeFullscreen,
  termOpen,
  dockHeight,
  setSharedDockHeight,
  canvasSeq,
  setRawSource,
  openImportFile,
  isFileWin,
  codeWin,
  codeWinValue,
  isStagedWin,
  codeWinBuffer,
  setAssetFileText,
  commitCodeWin,
  insertOpen,
  insertables,
  shortcutsOpen,
  commandPaletteOpen,
  panelCtx,
  managerGroups,
  selectsComponentOrLayout,
  pageState,
  spacingHover,
  pageUrlPath,
  crumbs,
  startPreview,
  editedRel,
  pathFor,
  overlayInfo,
  focusPath,
  focusOcc,
  focusWhole,
  device,
  breakpoints,
  canvasHandlers,
  model,
  layoutNode,
  openComponent,
  selectedId,
  leftTab,
  varsGroup,
  pushCommand,
  contentName,
  wpCollectionMeta,
  cmsRel,
  cmsSettings,
  bumpCmsTick,
  commitRequest,
  reloadFromDisk,
  refreshGit,
  showToast,
  flushSave,
  mergeConflict,
  branchSwitch,
  branchSwitchBusy,
  busy,
  nodeInlineSet,
}: EditorLayoutProps) {
  const trailOf = (p: string) =>
    String(p).split("|").pop()!.split(".").map(Number);

  return (
    <AppModeContext.Provider value={appMode}>
      <div
        className={`app${codeOpen && codeFullscreen ? " code-fullscreen" : ""}`}
      >
        <div className="titlebar">
          <span className="app-title">{project.name}</span>
          <ShortcutTooltip commandId="toggleIdeMode" side="bottom">
            <span className="mode-toggle-wrap">
              <ModeToggle value={editorMode} onChange={(m) => void requestEditorMode(m)} />
            </span>
          </ShortcutTooltip>
          <span className="spacer" />
          {!ideMode && (
            <>
              {editStack.length > 1 ? (
                <ShortcutTooltip commandId="backOutOfComponent" side="bottom">
                  <button
                    className="page-switch-btn comp-back"
                    aria-label={BY_ID["backOutOfComponent"].label}
                    onClick={closeComponent}
                  >
                    <ChevronLeftIcon size={13} />
                    <span className="comp-back-sep" />
                    <ElementComponentIcon size={13} />
                    <span className="page-switch-label">{currentPage?.name}</span>
                  </button>
                </ShortcutTooltip>
              ) : (
                <PageSwitcher
                  pages={scan.pages}
                  currentPage={
                    currentPage?.path && typeof currentPage.route === "string"
                      ? {
                          name: currentPage.name,
                          route: currentPage.route,
                          path: currentPage.path,
                        }
                      : null
                  }
                  onSelect={selectPage}
                />
              )}
              <Titlebar
                liveUrl={liveUrl}
                onGoToUrl={goToUrl}
                onRefresh={() => useCanvasStore.getState().setRefreshKey((k) => k + 1)}
                dynamic={
                  patternRoute?.includes("[")
                    ? {
                        pattern: patternRoute,
                        entries: dynamicPaths.map((e) => ({
                          label:
                            typeof e.label === "string"
                              ? e.label
                              : String(e.route || ""),
                        })),
                        index: dynamicIndex,
                        onPick: setDynamicIndex,
                        error: dynamicError,
                      }
                    : null
                }
              />
              <ShortcutTooltip commandId="showTours" side="bottom">
                <button
                  ref={compassButtonRef}
                  className={`titlebar-btn ${toursOpen || tourRunning ? "on" : ""}`}
                  aria-label="Tours"
                  onClick={() => {
                    if (toursOpen) {
                      closeTours();
                    } else {
                      openTours();
                    }
                  }}
                >
                  <CompassIcon size={14} />
                </button>
              </ShortcutTooltip>
              <span className="spacer" />
              {/* Both ways of viewing the site, kept together. */}
              <div className="titlebar-actions">
                <FloatingDelayGroup
                  delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
                  timeoutMs={TOOLTIP_WARMUP_MS}
                >
                  <ShortcutTooltip
                    commandId="toggleCodeDock"
                    label={codeOpen ? "Hide Code" : "Show Code"}
                    side="bottom"
                  >
                    <button
                      data-tour="code-dock-trigger"
                      className={`titlebar-btn ${codeOpen ? "on" : ""}`}
                      aria-label={codeOpen ? "Hide Code" : "Show Code"}
                      onClick={() => {
                        const { codeOpen: open, openCode, closeCode } = useWorkspaceStore.getState();
                        if (open) { closeCode(); } else { openCode(); }
                      }}
                    >
                      <CodeIcon size={14} />
                    </button>
                  </ShortcutTooltip>
                  <ShortcutTooltip
                    commandId="toggleTerminal"
                    label={termOpen ? "Hide Terminal" : "Show Terminal"}
                    side="bottom"
                  >
                    <button
                      className={`titlebar-btn ${termOpen ? "on" : ""}`}
                      aria-label={termOpen ? "Hide Terminal" : "Show Terminal"}
                      onClick={() => {
                        const { termOpen: open, openTerminal, closeTerminal } = useWorkspaceStore.getState();
                        if (open) { closeTerminal(); } else { openTerminal(); }
                      }}
                    >
                      <TerminalIcon size={14} />
                    </button>
                  </ShortcutTooltip>
                </FloatingDelayGroup>
                <div className="titlebar-divider" role="separator" />
                {/* Two things put the canvas into a state you are looking at rather
                  than working in — the interactive preview, and an older version —
                  and this button is where both of them end. Lit for either, so it
                  is never on while the only button that turns it off looks idle. */}
                <ShortcutTooltip
                  commandId="enterPreview"
                  label={
                    previewRef
                      ? "Back to now"
                      : inPreview
                        ? "Exit preview"
                        : undefined
                  }
                  side="bottom"
                >
                  <button
                    className={`titlebar-btn preview-btn ${inPreview || previewRef ? "on" : ""}`}
                    aria-label={
                      previewRef
                        ? "Back to now"
                        : inPreview
                          ? "Exit preview"
                          : "Preview the site"
                    }
                    disabled={!devUrl}
                    onClick={() =>
                      previewRef
                        ? exitCommitPreview()
                        : inPreview
                          ? exitPreview()
                          : enterPreview()
                    }
                  >
                    <PreviewIcon size={15} />
                  </button>
                </ShortcutTooltip>
                <ShortcutTooltip commandId="openInBrowser" side="bottom">
                  <button
                    className="titlebar-btn"
                    aria-label="Open in Browser"
                    disabled={!liveUrl}
                    onClick={() => {
                      if (liveUrl) ipc.shell.openExternal(liveUrl);
                    }}
                  >
                    <ExternalIcon size={14} />
                  </button>
                </ShortcutTooltip>
              </div>
            </>
          )}
          <GitChip
            project={project}
            showToast={showToast}
            flushSave={flushSave}
            onWorktreeChanged={reloadFromDisk}
            commitRequest={commitRequest}
          />
        </div>

        {ideMode ? (
          project?.path ? (
            <IdeShell
              controller={ideController}
              projectPath={project.path}
              onSaveActive={() => void saveIdeBuffer()}
              showToast={showToast}
            />
          ) : null
        ) : (
        <EditorPanelProvider value={panelCtx}>
        <div className="main">
          <Panel name="manager">
            <Panel.Rail
              groups={managerGroups}
              footer={
                <ShortcutTooltip commandId="showShortcuts" side="left" align="center">
                  <Button
                    className="rail-btn-foot"
                    icon={<KeyboardIcon size={20} />}
                    active={shortcutsOpen}
                    aria-label="Keyboard Shortcuts"
                    onClick={() => useWorkspaceStore.getState().setShortcutsOpen(!shortcutsOpen)}
                  />
                </ShortcutTooltip>
              }
            />
            <ManagerViewHost />
          </Panel>

          <div className="preview" data-tour="canvas">
            <PreviewPane
              spacingHover={spacingHover}
              devUrl={devUrl}
              devStatus={devStatus}
              devLog={devLog}
              devDiag={devDiag}
              route={pageUrlPath}
              refreshKey={refreshKey}
              crumbs={crumbs}
              onCrumb={(id) => useSelectionStore.getState().setSelectedId(id || null)}
              onRefresh={() => useCanvasStore.getState().setRefreshKey((k) => k + 1)}
              onRestart={() => startPreview(project.path)}
              pathScope={editedRel ? `${editedRel}|` : ""}
              selPath={pathFor(selectedId)}
              pathOfNode={pathFor}
              overlayInfo={overlayInfo}
              focusPath={focusPath ?? null}
              focusOcc={focusOcc}
              focusWhole={focusWhole}
              device={device}
              onDevice={(d) => useCanvasStore.getState().setDevice(d)}
              breakpoints={breakpoints}
              onBreakpointsChange={(next) => useCanvasStore.getState().updateBreakpoints(next)}
              onBreakpointSetBase={(id) => useCanvasStore.getState().setBaseBreakpointAction(id)}
              onBreakpointPause={(id, paused) => useCanvasStore.getState().pauseBreakpointAction(id, paused)}
              onBreakpointDelete={(id) => useCanvasStore.getState().deleteBreakpointAction(id)}
              onSelectPath={canvasHandlers['onSelectPath']}
              onSelectedClasses={(list) => useSelectionStore.getState().receiveClasses(list)}
              onRenderedPaths={(paths: unknown) => {
                if (paths == null) {
                  useCanvasStore.getState().setRenderedPaths(null);
                  return;
                }
                if (paths instanceof Set) {
                  const next = new Set<string>();
                  for (const p of paths) if (typeof p === "string") next.add(p);
                  useCanvasStore.getState().setRenderedPaths(next);
                  return;
                }
                if (Array.isArray(paths)) {
                  useCanvasStore.getState().setRenderedPaths(
                    paths.filter((p): p is string => typeof p === "string"),
                  );
                }
              }}
              onNodeStates={(states: unknown) => {
                if (states == null || !isRecord(states)) {
                  useCanvasStore.getState().setNodeStates(null);
                  return;
                }
                useCanvasStore.getState().setNodeStates(states);
              }}
              onNodeClasses={(classes: unknown) => {
                if (classes == null || !isRecord(classes)) {
                  useCanvasStore.getState().setNodeClasses(null);
                  return;
                }
                const next: Record<string, string[] | undefined> = {};
                for (const [k, v] of Object.entries(classes)) {
                  if (Array.isArray(v) && v.every((x) => typeof x === "string"))
                    next[k] = v;
                  else if (v == null) next[k] = undefined;
                }
                useCanvasStore.getState().setNodeClasses(next);
              }}
              onOpenPath={(p, occ) => {
                // Double-clicking a component on the canvas drills into it. With no
                // path the click landed on chrome the layout renders itself (nav,
                // footer) — that markup belongs to the layout, so open the layout,
                // matching what a single click there selects.
                if (!p) {
                  if (layoutNode)
                    if (layoutNode.name)
                      openComponent(layoutNode.name, pathFor("layout"));
                  return;
                }
                const n = model && nodeAtPath(model.nodes, trailOf(p));
                if (!n) return;
                // astro:assets components have no file behind them to open.
                if (n.kind === "component" && !n.astroAsset) {
                  if (n.name) openComponent(n.name, p, occ ?? undefined);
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
              onCheckEditable={(path) => {
                if (!model) return { editable: false };
                return checkEditable(model, path);
              }}
              onTextEditCommit={(path, innerHTML) => {
                if (!model) return;
                const trail = String(path).split('|').pop()!.split('.').map(Number);
                const node = nodeAtPath(model.nodes, trail);
                if (!node) return;
                const container = document.createElement('div');
                container.innerHTML = innerHTML;
                const richNodes = domToNodes(container);
                const asNodes: Node[] = richNodes.flatMap((k) => {
                  const n = asPageNode(k);
                  return n ? [n] : [];
                });
                nodeInlineSet(node.id, asNodes);
              }}
            />

            {/* The CMS edits content, not layout — it covers the canvas rather
              than replacing it, so the preview keeps its loaded page. */}
            {varsGroup && leftTab === "variables" && (
              <VariablesView
                project={project}
                selected={varsGroup}
                hidden={leftTab !== "variables"}
                showToast={showToast}
                onRecordUndo={pushCommand}
                onClose={() => useWorkspaceStore.getState().setVarsGroup(null)}
              />
            )}

            {contentName && (
              <ContentView
                project={project}
                name={contentName}
                hidden={leftTab !== "cms"}
                showToast={showToast}
                onSaved={bumpCmsTick}
                onRecordUndo={pushCommand}
                onClose={() => useWorkspaceStore.getState().setContentName(null)}
              />
            )}

            {wpCollectionMeta && (
              <WpCollectionView
                name={wpCollectionMeta.name}
                label={wpCollectionMeta.label}
                sourceId={wpCollectionMeta.sourceId}
                restBase={wpCollectionMeta.restBase}
                hidden={leftTab !== "cms"}
                onClose={() => useWorkspaceStore.getState().setWpCollectionMeta(null)}
                onOpenDataSources={() => useWorkspaceStore.getState().setView('manager', 'data-sources')}
              />
            )}

            {cmsRel && (
              <CmsView
                project={project}
                rel={cmsRel}
                hidden={leftTab !== "cms"}
                settings={cmsSettings}
                showToast={showToast}
                onRecordUndo={pushCommand}
                onSaved={bumpCmsTick}
                onCloseSettings={() => useWorkspaceStore.getState().setCmsSettings(false)}
                onDeleted={() => {
                  useWorkspaceStore.getState().setCmsRel(null);
                  useWorkspaceStore.getState().setCmsSettings(false);
                }}
                onClose={() => useWorkspaceStore.getState().setCmsRel(null)}
              />
            )}
          </div>

          {inPreview && previewSrc && (
            <div className="preview-mode">
              <iframe
                ref={previewIframeRef}
                src={previewSrc}
                title="Site preview (interactive)"
              />
            </div>
          )}

          {/* An old version covers the canvas rather than replacing what it
            points at. The editing canvas draws outlines from the model, and
            the model is read from the files on disk — which are the CURRENT
            ones. Pointed at an old server it would draw this version's boxes
            over that version's page: every outline in the wrong place, and
            every click editing a file that isn't what's on screen. An overlay
            cannot do that, because there is nothing to click. */}
          {oldVersionUrl && previewInfo && (
            <div className="preview-mode old-version">
              <div className="preview-banner">
                <span className="preview-banner-text">
                  You're looking at{" "}
                  <strong>{String(previewInfo.subject ?? "")}</strong> — how the
                  site was {relativeTime(String(previewInfo.when ?? ""))}. This
                  is a look, not a place to work.
                </span>
                <button
                  className="preview-banner-exit"
                  onClick={exitCommitPreview}
                >
                  Back to now
                </button>
              </div>
              <iframe
                src={oldVersionUrl}
                title="An earlier version of the site"
              />
            </div>
          )}

          <div className="inspector-slot">
          <Panel
            name="inspector"
            available={!!(pageState?.editable && !previewRef)}
          >
              <Panel.Rail
                groups={inspectorRailGroups(selectsComponentOrLayout)}
              />
              <InspectorViewHost />
          </Panel>
          </div>
        </div>
        </EditorPanelProvider>
        )}

        {/* Below `.main`, so it spans the full window rather than being boxed in
          by the panels. Always mounted but inert until opened: terminal spawns
          no shell until then; both docks hide rather than unmount so state
          (scrollback / editors) survives toggles. Mutually exclusive.
          Unmounted entirely in IDE mode (#590). */}
        {!ideMode && (
          <>
        <TerminalDock
          projectPath={project.path}
          open={termOpen}
          onClose={() => useWorkspaceStore.getState().closeTerminal()}
          height={dockHeight}
          onHeightChange={setSharedDockHeight}
        />
        <CodeDock
          open={codeOpen}
          fullscreen={codeFullscreen}
          onToggleFullscreen={() => useWorkspaceStore.getState().toggleCodeFullscreen()}
          onClose={() => useWorkspaceStore.getState().closeCode()}
          height={dockHeight}
          onHeightChange={setSharedDockHeight}
          source={pageState?.source}
          format={pageState?.model?.format}
          canvasSeq={canvasSeq}
          onApplySource={(src) => {
            setRawSource(src);
          }}
          editTarget={editTargetChrome({
            kind: currentPage?.kind || "",
            name: currentPage?.name || "",
            path: currentPage?.path,
            projectPath: project?.path,
          })}
          onImportClick={openImportFile}
        />
          </>
        )}

        {isFileWin && codeWinValue !== null && (
          <CodeWindow
            title={codeWin!.title}
            language={codeWin!.language}
            value={codeWinValue}
            editorKey={`file:${codeWin!.rel}`}
            revealLine={codeWin!.revealLine}
            onChange={isStagedWin ? (v) => useWorkspaceStore.getState().setCodeWinBuffer(v) : setAssetFileText}
            onSave={isStagedWin ? commitCodeWin : undefined}
            isDirty={isStagedWin ? codeWinBuffer !== null : undefined}
            onClose={() => {
              useWorkspaceStore.getState().setCodeWin(null);
              useWorkspaceStore.getState().setCodeWinBuffer(null);
            }}
          />
        )}

        {insertOpen && (
          <InsertSearch
            components={insertables}
            allowSlot={currentPage?.kind === "component"}
            onInsert={canvasHandlers['insertItem']}
            onClose={() => useWorkspaceStore.getState().setInsertOpen(false)}
          />
        )}

        {shortcutsOpen && (
          <ShortcutsPanel onClose={() => useWorkspaceStore.getState().setShortcutsOpen(false)} />
        )}

        {commandPaletteOpen && (
          <CommandPalette onClose={() => useWorkspaceStore.getState().setCommandPaletteOpen(false)} />
        )}

        {toursOpen && compassButtonRef.current && (() => {
          const rect = compassButtonRef.current!.getBoundingClientRect();
          return (
            <ToursMenu
              style={{ top: rect.bottom + 4, left: rect.left }}
              completedIds={completedTourIds}
              onStart={startTour}
              onReset={resetTours}
            />
          );
        })()}

        {tourResolved && (
            <CoachMark
              step={tourResolved.step}
              stepIndex={tourResolved.stepIndex}
              totalSteps={tourResolved.totalSteps}
              reference={tourResolved.element}
              ringReference={tourResolved.ringElement}
              {...(tourResolved.hint && { fallback: tourResolved.hint })}
              onPrev={handleTourPrev}
              onNext={handleTourNext}
              onDismiss={dismissTour}
            />
          )}

        {busy && <BusyOverlay message={busy} />}
        <Toast />
        <StaleClassesGuard />
        <ConfirmHost />
        {mergeConflict && (
          <MergeConflictModal
            conflict={mergeConflict}
            onCancel={() => useGitStore.getState().setMergeConflict(null)}
            onResolve={async (choices) => {
              try {
                const resolveResult = await ipc.git.resolveMerge({
                  projectPath: project.path,
                  branch: mergeConflict.branch,
                  choices: asResolveMergeChoices(choices),
                });
                if (!resolveResult.ok)
                  throw new Error(resolveResult.error.message);
                const r = resolveResult.value;
                if (mergeConflict.deleteAfter) {
                  await tidyUp({
                    projectPath: project.path,
                    branch: mergeConflict.branch,
                    into: r.into || "",
                    changed: true,
                    showToast,
                  });
                } else {
                  showToast(
                    `Merged ${mergeConflict.branch} into ${r.into}`,
                    "success",
                  );
                }
                useGitStore.getState().setMergeConflict(null);
                await refreshGit();
                await reloadFromDisk();
              } catch (err) {
                showToast(cleanError(err), "error");
              }
            }}
          />
        )}
        {branchSwitch && (
          <SwitchBranchModal
            from={branchSwitch.from}
            to={branchSwitch.branch}
            files={branchSwitch.files}
            busy={branchSwitchBusy}
            onCancel={() => {
              if (!branchSwitchBusy) useGitStore.getState().setBranchSwitch(null);
            }}
            onLeaveHere={async () => {
              // Park on the branch being left so the work comes back when that
              // branch is opened again — never carried onto the destination.
              const from = branchSwitch.from;
              const to = branchSwitch.branch;
              useGitStore.getState().setBranchSwitchBusy("Switching…");
              try {
                await flushSave();
                const r = await leaveChangesAndSwitch(project.path, to);
                useGitStore.getState().setBranchSwitch(null);
                await refreshGit();
                await reloadFromDisk();
                if (r?.error) showToast(r.error, "error");
                else if (r?.restored)
                  showToast(`Picked your changes back up on ${to}`, "success");
                else
                  showToast(
                    `On ${to} — your changes are waiting on ${from}`,
                    "success",
                  );
              } catch (err) {
                showToast(cleanError(err), "error");
              } finally {
                useGitStore.getState().setBranchSwitchBusy(null);
              }
            }}
            onCommitFirst={async (message) => {
              const from = branchSwitch.from;
              const to = branchSwitch.branch;
              useGitStore.getState().setBranchSwitchBusy("Committing…");
              try {
                await flushSave();
                await commitThenSwitch(project.path, to, message);
                useGitStore.getState().setBranchSwitch(null);
                await refreshGit();
                await reloadFromDisk();
                showToast(`Committed to ${from}, now on ${to}`, "success");
              } catch (err) {
                showToast(cleanError(err), "error");
              } finally {
                useGitStore.getState().setBranchSwitchBusy(null);
              }
            }}
          />
        )}
      </div>
    </AppModeContext.Provider>
  );
}
