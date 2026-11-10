// consumer: compositor hook — editor layout: composes the shell slots (#705, #706)
//
// Titlebar + Manager host + canvas + inspector host + docks + IDE shell, and
// the overlay hosts. Each slot reads its own store state; this file only
// arranges them and passes down what comes from the session.
import React from "react";
import { EditorPanelProvider } from "../panels/editorPanelContext.tsx";
import { ManagerViewHost, InspectorViewHost } from "../panels/PanelBodyHost.tsx";
import Panel from "../ui/Panel.tsx";
import Button from "../ui/Button.tsx";
import IdeShell from "../ide/IdeShell.tsx";
import ShortcutTooltip from "../shortcuts/ShortcutTooltip.tsx";
import { AppModeContext } from "../shortcuts/appModeContext";
import { KeyboardIcon } from "../icons/index.ts";
import { inspectorRailGroups } from "../ui/inspectorGroups.ts";
import { useWorkspaceStore } from "../workspace/useWorkspaceStore.ts";
import { useGitStore } from "../git/useGitStore.ts";
import { EditorTitlebar } from "./EditorTitlebar.tsx";
import { EditorCanvas } from "./EditorCanvas.tsx";
import { CanvasCovers, PreviewOverlays } from "./CanvasOverlays.tsx";
import { EditorDocks } from "./EditorDocks.tsx";
import { EditorOverlays } from "./EditorOverlays.tsx";
import { GitModalsHost } from "./GitModalsHost.tsx";
import type { EditorSession } from "./useEditorSession.ts";
import type { EditorMode, IdeModeController } from "../ide/ideModeController.ts";
import type { EditorPageState } from "../page/usePageModel";
import type { HistoryControls, UndoCommand } from "../page/history";
import type { ProjectRef, PageStore } from "../page/usePageStore";
import type { Insertable, Node } from "../page/pageModel";

export type EditorLayoutProps = {
  session: EditorSession;
  project: ProjectRef;
  pageState: EditorPageState;
  insertables: Insertable[];
  // IDE
  editorMode: EditorMode;
  ideMode: boolean;
  ideController: IdeModeController;
  saveIdeBuffer: () => Promise<void>;
  // Preview / URL
  liveUrl: string | null;
  pageUrlPath: string | null;
  oldVersionUrl: string | null;
  goToUrl: (url: string) => void;
  startPreview: (path: string) => void;
  exitCommitPreview: () => void;
  // Page
  selectPage: (page: Parameters<PageStore["selectPage"]>[0]) => Promise<void>;
  pushCommand: (cmd: UndoCommand) => void;
  history: HistoryControls;
  /** Code-dock Apply (#723). */
  applyDockSource: (src: string) => void;
  setNodeInline: (nodeId: string, nodes: Node[]) => void;
  // Code window
  openImportFile: (name: string) => void;
  setAssetFileText: (text: string) => void;
  commitCodeWin: () => void;
  // Shared callbacks
  showToast: (msg: string, kind?: string) => void;
  flushSave: () => Promise<void>;
  reloadFromDisk: () => Promise<void>;
  refreshGit: () => Promise<unknown>;
};

export function EditorLayout(props: EditorLayoutProps) {
  const { session, project, pageState, ideMode, showToast, flushSave, reloadFromDisk } = props;
  const { view, tours } = session;
  const codeOpen = useWorkspaceStore((s) => s.codeOpen);
  const codeFullscreen = useWorkspaceStore((s) => s.codeFullscreen);
  const shortcutsOpen = useWorkspaceStore((s) => s.shortcutsOpen);
  const previewRef = useGitStore((s) => s.previewRef);

  return (
    <AppModeContext.Provider value={session.appMode}>
      <div className={`app${codeOpen && codeFullscreen ? " code-fullscreen" : ""}`}>
        <EditorTitlebar
          project={project}
          editorMode={props.editorMode}
          ideMode={ideMode}
          requestEditorMode={session.requestEditorMode}
          selectPage={props.selectPage}
          closeComponent={session.closeComponent}
          liveUrl={props.liveUrl}
          goToUrl={props.goToUrl}
          patternRoute={view.patternRoute}
          enterPreview={session.enterPreview}
          exitPreview={session.exitPreview}
          exitCommitPreview={props.exitCommitPreview}
          tours={tours}
          showToast={showToast}
          flushSave={flushSave}
          reloadFromDisk={reloadFromDisk}
          history={props.history}
        />

        {ideMode ? (
          project?.path ? (
            <IdeShell
              controller={props.ideController}
              projectPath={project.path}
              onSaveActive={() => void props.saveIdeBuffer()}
              showToast={showToast}
            />
          ) : null
        ) : (
          <EditorPanelProvider value={session.panelCtx}>
            <div className="main">
              <Panel name="manager">
                <Panel.Rail
                  groups={session.managerGroups}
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

              <EditorCanvas
                projectPath={project.path}
                pageUrlPath={props.pageUrlPath}
                startPreview={props.startPreview}
                view={view}
                onSelectPath={session.canvasHandlers.onSelectPath}
                openComponent={session.openComponent}
                setNodeInline={props.setNodeInline}
              >
                <CanvasCovers project={project} showToast={showToast} pushCommand={props.pushCommand} />
              </EditorCanvas>

              <PreviewOverlays
                previewIframeRef={session.previewIframeRef}
                oldVersionUrl={props.oldVersionUrl}
                exitCommitPreview={props.exitCommitPreview}
              />

              <div className="inspector-slot">
                <Panel name="inspector" available={!!(pageState?.editable && !previewRef)}>
                  <Panel.Rail groups={inspectorRailGroups(view.selectsComponentOrLayout)} />
                  <InspectorViewHost />
                </Panel>
              </div>
            </div>
          </EditorPanelProvider>
        )}

        <EditorDocks
          projectPath={project.path}
          ideMode={ideMode}
          pageState={pageState}
          applyDockSource={props.applyDockSource}
          openImportFile={props.openImportFile}
          setAssetFileText={props.setAssetFileText}
          commitCodeWin={props.commitCodeWin}
        />

        <EditorOverlays
          insertables={props.insertables}
          onInsert={session.canvasHandlers.insertItem}
          tours={tours}
        />
        <GitModalsHost
          projectPath={project.path}
          showToast={showToast}
          flushSave={flushSave}
          refreshGit={props.refreshGit}
          reloadFromDisk={reloadFromDisk}
        />
      </div>
    </AppModeContext.Provider>
  );
}
