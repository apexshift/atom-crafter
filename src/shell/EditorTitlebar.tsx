// consumer: editor shell — titlebar slot: leading controls, centered place cluster, trailing docks and git chip (#860, #862)
import React from "react";
import { Titlebar } from "./Titlebar.tsx";
import GitChip from "../panels/GitChip.jsx";
import PageSwitcher from "../ui/PageSwitcher.jsx";
import DynamicPicker from "../ui/DynamicPicker.jsx";
import ModeToggle from "../ide/ModeToggle.tsx";
import ShortcutTooltip from "../shortcuts/ShortcutTooltip.tsx";
import { FloatingDelayGroup } from "../ui/Tooltip.tsx";
import { TOOLTIP_CLOSE_DELAY, TOOLTIP_OPEN_DELAY, TOOLTIP_WARMUP_MS } from "../shortcuts/tooltipTimings.ts";
import { BY_ID } from "../../shared/shortcuts/registry.ts";
import {
  ChevronLeftIcon,
  ElementComponentIcon,
  HomeIcon,
  TerminalIcon,
  CodeIcon,
} from "../icons/index.ts";
import { leaveProject } from "../page/use-cases/projectLifecycle.ts";
import { useWorkspaceStore } from "../workspace/useWorkspaceStore.ts";
import { useCanvasStore } from "../canvas/useCanvasStore";
import { usePageStore, type ProjectRef, type PageStore } from "../page/usePageStore";
import { useGitStore } from "../git/useGitStore.ts";
import type { EditorMode } from "../ide/ideModeController.ts";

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
  showToast: (msg: string, kind?: string) => void;
  flushSave: () => Promise<void>;
  reloadFromDisk: () => Promise<void>;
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
  showToast,
  flushSave,
  reloadFromDisk,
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
  const dynamic =
    !ideMode && patternRoute?.includes("[")
      ? {
          pattern: patternRoute,
          entries: dynamicPaths.map((e) => ({
            label: typeof e.label === "string" ? e.label : String(e.route || ""),
          })),
          index: dynamicIndex,
          onPick: usePageStore.getState().setDynamicIndex,
          error: dynamicError,
        }
      : null;

  return (
    <div className="titlebar editor-titlebar">
      <div className="titlebar-leading">
        <ShortcutTooltip commandId="closeProject" side="bottom">
          <button
            type="button"
            className="titlebar-btn home-btn"
            aria-label="Close Project"
            onClick={() => {
              void leaveProject(null, { flushSave });
            }}
          >
            <HomeIcon size={14} />
          </button>
        </ShortcutTooltip>
        <ShortcutTooltip commandId="toggleIdeMode" side="bottom">
          <span className="mode-toggle-wrap">
            <ModeToggle value={editorMode} onChange={(m) => void requestEditorMode(m)} />
          </span>
        </ShortcutTooltip>
      </div>
      <div className="titlebar-place">
        <span className="app-title">{project.name}</span>
        {!ideMode && (
          drilledIn ? (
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
          )
        )}
        {dynamic ? (
          <DynamicPicker
            entries={dynamic.entries}
            index={dynamic.index}
            onPick={dynamic.onPick}
            error={dynamic.error}
            pattern={dynamic.pattern}
          />
        ) : null}
      </div>
      <div className="titlebar-trailing">
        {!ideMode && (
          <>
          {/* The docks. Viewing the site lives in the address field; undo lives on the preview toolbar. */}
          <div className="titlebar-actions">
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
          </div>
          <Titlebar
            liveUrl={liveUrl}
            onGoToUrl={goToUrl}
            onRefresh={refresh}
            devUrl={devUrl}
            inPreview={inPreview}
            previewRef={previewRef}
            onEnterPreview={enterPreview}
            onExitPreview={exitPreview}
            onExitCommitPreview={exitCommitPreview}
          />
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
    </div>
  );
}
