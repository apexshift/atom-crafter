// consumer: editor shell — titlebar slot: mode toggle, page switcher, URL bar, tours, docks, preview, git chip (#706)
import React from "react";
import { Titlebar } from "./Titlebar.tsx";
import GitChip from "../panels/GitChip.jsx";
import PageSwitcher from "../ui/PageSwitcher.jsx";
import ModeToggle from "../ide/ModeToggle.tsx";
import ShortcutTooltip from "../shortcuts/ShortcutTooltip.tsx";
import { UndoRedoGroup } from "./UndoRedoGroup.tsx";
import { FloatingDelayGroup } from "../ui/Tooltip.tsx";
import { TOOLTIP_CLOSE_DELAY, TOOLTIP_OPEN_DELAY, TOOLTIP_WARMUP_MS } from "../shortcuts/tooltipTimings.ts";
import { BY_ID } from "../../shared/shortcuts/registry.ts";
import {
  PreviewIcon,
  ExternalIcon,
  ChevronLeftIcon,
  ElementComponentIcon,
  TerminalIcon,
  CodeIcon,
  CompassIcon,
} from "../icons/index.ts";
import { ipc } from "../ipc/ipc";
import { useWorkspaceStore } from "../workspace/useWorkspaceStore.ts";
import { useCanvasStore } from "../canvas/useCanvasStore";
import { usePageStore, type ProjectRef, type PageStore } from "../page/usePageStore";
import { useGitStore } from "../git/useGitStore.ts";
import type { EditorMode } from "../ide/ideModeController.ts";
import type { TourSession } from "../tours/useTourSession.ts";
import type { HistoryControls } from "../page/history.ts";

export type EditorTitlebarProps = {
  project: ProjectRef;
  editorMode: EditorMode;
  ideMode: boolean;
  requestEditorMode: (m: EditorMode) => Promise<void>;
  selectPage: (page: Parameters<PageStore["selectPage"]>[0]) => Promise<void>;
  closeComponent: () => Promise<void>;
  liveUrl: string | null;
  goToUrl: (url: string) => void;
  patternRoute: string | null | undefined;
  enterPreview: () => void;
  exitPreview: () => void;
  exitCommitPreview: () => void;
  tours: Pick<TourSession, "compassButtonRef" | "toursOpen" | "tourRunning" | "openTours" | "closeTours">;
  showToast: (msg: string, kind?: string) => void;
  flushSave: () => Promise<void>;
  reloadFromDisk: () => Promise<void>;
  history: HistoryControls;
};

const refresh = () => useCanvasStore.getState().setRefreshKey((k) => k + 1);

function toggleCodeDock() {
  const { codeOpen, openCode, closeCode } = useWorkspaceStore.getState();
  if (codeOpen) closeCode(); else openCode();
}

function toggleTerminal() {
  const { termOpen, openTerminal, closeTerminal } = useWorkspaceStore.getState();
  if (termOpen) closeTerminal(); else openTerminal();
}

export function EditorTitlebar({
  project,
  editorMode,
  ideMode,
  requestEditorMode,
  selectPage,
  closeComponent,
  liveUrl,
  goToUrl,
  patternRoute,
  enterPreview,
  exitPreview,
  exitCommitPreview,
  tours,
  showToast,
  flushSave,
  reloadFromDisk,
  history,
}: EditorTitlebarProps) {
  const drilledIn = usePageStore((s) => s.editStack.length > 1);
  const currentPage = usePageStore((s) => s.currentPage);
  const pages = usePageStore((s) => s.scan.pages);
  const dynamicPaths = usePageStore((s) => s.dynamicPaths);
  const dynamicIndex = usePageStore((s) => s.dynamicIndex);
  const dynamicError = usePageStore((s) => s.dynamicError);
  const devUrl = useWorkspaceStore((s) => s.devUrl);
  const inPreview = useWorkspaceStore((s) => s.inPreview);
  const codeOpen = useWorkspaceStore((s) => s.codeOpen);
  const termOpen = useWorkspaceStore((s) => s.termOpen);
  const previewRef = useGitStore((s) => s.previewRef);
  const commitRequest = useGitStore((s) => s.commitRequest);
  const { compassButtonRef, toursOpen, tourRunning, openTours, closeTours } = tours;

  // Two things put the canvas into a state you are looking at rather than
  // working in — the interactive preview, and an older version — and the
  // preview button is where both of them end. Lit for either, so it is never
  // on while the only button that turns it off looks idle.
  const previewLabel = previewRef ? "Back to now" : inPreview ? "Exit preview" : undefined;

  return (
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
          {drilledIn ? (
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
              pages={pages}
              currentPage={
                currentPage?.kind === "page"
                  ? { name: currentPage.name, route: currentPage.route, path: currentPage.path }
                  : null
              }
              onSelect={selectPage}
            />
          )}
          <Titlebar
            liveUrl={liveUrl}
            onGoToUrl={goToUrl}
            onRefresh={refresh}
            dynamic={
              patternRoute?.includes("[")
                ? {
                    pattern: patternRoute,
                    entries: dynamicPaths.map((e) => ({
                      label: typeof e.label === "string" ? e.label : String(e.route || ""),
                    })),
                    index: dynamicIndex,
                    onPick: usePageStore.getState().setDynamicIndex,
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
              onClick={() => (toursOpen ? closeTours() : openTours())}
            >
              <CompassIcon size={14} />
            </button>
          </ShortcutTooltip>
          <span className="spacer" />
          {/* History, then the docks, then both ways of viewing the site — one
              cluster, a divider between each group. */}
          <div className="titlebar-actions">
            <FloatingDelayGroup
              delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
              timeoutMs={TOOLTIP_WARMUP_MS}
            >
              <UndoRedoGroup
                canUndo={history.depth.past > 0}
                canRedo={history.depth.future > 0}
                onUndo={() => void history.undo()}
                onRedo={() => void history.redo()}
              />
            </FloatingDelayGroup>
            <div className="titlebar-divider" role="separator" />
            <FloatingDelayGroup
              delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
              timeoutMs={TOOLTIP_WARMUP_MS}
            >
              <ShortcutTooltip commandId="toggleCodeDock" label={codeOpen ? "Hide Code" : "Show Code"} side="bottom">
                <button
                  data-tour="code-dock-trigger"
                  className={`titlebar-btn ${codeOpen ? "on" : ""}`}
                  aria-label={codeOpen ? "Hide Code" : "Show Code"}
                  onClick={toggleCodeDock}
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
                  onClick={toggleTerminal}
                >
                  <TerminalIcon size={14} />
                </button>
              </ShortcutTooltip>
            </FloatingDelayGroup>
            <div className="titlebar-divider" role="separator" />
            <ShortcutTooltip commandId="enterPreview" label={previewLabel} side="bottom">
              <button
                className={`titlebar-btn preview-btn ${inPreview || previewRef ? "on" : ""}`}
                aria-label={previewLabel ?? "Preview the site"}
                disabled={!devUrl}
                onClick={() => (previewRef ? exitCommitPreview() : inPreview ? exitPreview() : enterPreview())}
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
  );
}
