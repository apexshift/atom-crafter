// consumer: editor shell — titlebar slot: place cluster, address field, mode toggle beside the git chip (#860, #862)
import React, { useSyncExternalStore } from "react";
import { Titlebar } from "./Titlebar.tsx";
import GitChip from "../features/git/GitChip.jsx";
import PageSwitcher from "../primitives/ui/PageSwitcher.jsx";
import DynamicPicker from "../primitives/ui/DynamicPicker.jsx";
import ModeToggle from "../features/ide/ModeToggle.tsx";
import ShortcutTooltip from "../primitives/shortcuts/ShortcutTooltip.tsx";
import { BY_ID } from "../../shared/shortcuts/registry.ts";
import {
  ChevronLeftIcon,
  ElementComponentIcon,
  GearIcon,
  HomeIcon,
} from "../primitives/icons/index.ts";
import { leaveProject } from "../features/pages/use-cases/projectLifecycle.ts";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { useCanvasStore } from "../client/canvas/useCanvasStore";
import { usePageStore, filePathOf, type ProjectRef, type PageStore } from "../client/page/usePageStore";
import { getDockDraft, subscribeDockDraft } from "../features/code/dockDraft.ts";
import { acceleratorParts } from "../../shared/shortcuts/acceleratorParts.ts";
import { ipc } from "../platform/ipc";
import { useGitStore } from "../client/git/useGitStore.ts";
import type { EditorMode } from "../features/ide/ideModeController.ts";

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
  const dockDraft = useSyncExternalStore(subscribeDockDraft, getDockDraft, () => null);
  const dockDirty = !ideMode && dockDraft != null && dockDraft.docKey === filePathOf(currentPage);
  const saveChord = acceleratorParts(BY_ID.saveIdeBuffer.keys[0], ipc.platform).join("");
  const pages = usePageStore((s) => s.scan.pages);
  const dynamicPaths = usePageStore((s) => s.dynamicPaths);
  const dynamicIndex = usePageStore((s) => s.dynamicIndex);
  const dynamicError = usePageStore((s) => s.dynamicError);
  const devUrl = useWorkspaceStore((s) => s.devUrl);
  const inPreview = useWorkspaceStore((s) => s.inPreview);
  const previewRef = useGitStore((s) => s.previewRef);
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
    <div className="titlebar titlebar--editor">
      <div className="titlebar__leading">
        {/* Home Button: close the project */}
        <ShortcutTooltip commandId="closeProject" side="bottom">
          <button
            type="button"
            className="titlebar__home"
            aria-label="Close Project"
            onClick={() => {
              void leaveProject(null, { flushSave });
            }}
          >
            <HomeIcon size={14} />
          </button>
        </ShortcutTooltip>
        {/* Project name */}
        <span className="titlebar__title">{project.name}</span>
        <button
          type="button"
          className="titlebar__settings"
          aria-label="Project settings"
          onClick={() => useWorkspaceStore.getState().setProjectSettingsOpen(true)}
        >
          <GearIcon size={14} />
        </button>
        {/* Page switcher and component drill-in controls */}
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
        {/* Dynamic path picker */}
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
      <div className="titlebar__place">
        {!ideMode && (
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
        )}
      </div>
      <div className="titlebar__trailing">
        <ShortcutTooltip commandId="toggleIdeMode" side="bottom">
          <span className="titlebar__mode">
            <ModeToggle value={editorMode} onChange={(m) => void requestEditorMode(m)} />
          </span>
        </ShortcutTooltip>
        <div className="titlebar__git">
          {dockDirty ? (
            <span className="titlebar__dirty" aria-label={`Unsaved changes. ${saveChord} applies them.`}>
              <span className="dot" />
              Unsaved Changes
              <span className="titlebar__dirty-key">{saveChord}</span>
            </span>
          ) : null}
        <GitChip
          project={project}
          showToast={showToast}
          flushSave={flushSave}
          onWorktreeChanged={reloadFromDisk}
        />
        </div>
      </div>
    </div>
  );
}
