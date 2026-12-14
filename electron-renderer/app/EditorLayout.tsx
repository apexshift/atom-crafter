// consumer: compositor hook — editor layout: composes the shell slots (#705, #706)
//
// Titlebar + Manager host + canvas + inspector host + docks + IDE shell, and
// the overlay hosts. Each slot reads its own store state; this file only
// arranges them and passes down what comes from the session.
import React from "react";
import { EditorPanelProvider } from "./editorPanelContext.tsx";
import { ManagerViewHost, InspectorViewHost } from "./PanelBodyHost.tsx";
import Panel from "../primitives/ui/Panel.tsx";
import IdeShell from "../features/ide/IdeShell.tsx";
import { AppModeContext } from "./shortcuts/appModeContext";
import { matchEvent } from "./shortcuts/matcher";
import { inspectorRailGroups } from "../primitives/ui/inspectorGroups.ts";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { useGitStore } from "../client/git/useGitStore.ts";
import { usePageStore } from "../client/page/usePageStore.ts";
import { onLayerPreviewReport, tellLayerPreview } from "./canvas/canvasQuery.ts";
import { EditorTitlebar } from "./EditorTitlebar.tsx";
import { ManagerRail } from "./ManagerRail.tsx";
import { EditorCanvas } from "./EditorCanvas.tsx";
import { CanvasCovers, PreviewOverlays } from "./CanvasOverlays.tsx";
import { EditorDocks } from "./EditorDocks.tsx";
import { EditorOverlays } from "./EditorOverlays.tsx";
import { GitModalsHost } from "./GitModalsHost.tsx";
import { LayerUpgradeHost } from "../features/layer-upgrade/LayerUpgradeHost.tsx";
import type { EditorSession } from "./useEditorSession.ts";
import type { EditorMode, IdeModeController } from "../features/ide/ideModeController.ts";
import type { EditorPageState } from "../features/pages/usePageModel";
import type { HistoryControls, UndoCommand } from "../../engine/page/history";
import type { ProjectRef, PageStore } from "../client/page/usePageStore";
import type { Insertable, Node } from "../../engine/page/pageModel";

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
  bumpHistoryTick: () => void;
  refreshGit: () => Promise<unknown>;
};

export function EditorLayout(props: EditorLayoutProps) {
  const { session, project, pageState, ideMode, showToast, flushSave, reloadFromDisk } = props;
  const { view, tours } = session;
  const codeOpen = useWorkspaceStore((s) => s.codeOpen);
  const codeFullscreen = useWorkspaceStore((s) => s.codeFullscreen);
  const previewRef = useGitStore((s) => s.previewRef);
  const pages = usePageStore((s) => s.scan.pages);
  const currentPage = usePageStore((s) => s.currentPage);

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
          showToast={showToast}
          flushSave={flushSave}
          reloadFromDisk={reloadFromDisk}
        />

        <LayerUpgradeHost
          projectPath={project.path}
          showToast={showToast}
          flushSave={flushSave}
          pushCommand={props.pushCommand}
          afterWrite={async () => {
            await reloadFromDisk();
            props.bumpHistoryTick();
          }}
          showPreview={(plan, mode) => tellLayerPreview({ plan, mode })}
          clearPreview={() => tellLayerPreview(null)}
          onPreviewReport={onLayerPreviewReport}
          pages={pages}
          pagePath={currentPage?.kind === "page" ? currentPage.path : null}
          selectPage={(path) => {
            const page = pages.find((p) => p.path === path);
            if (page) void props.selectPage(page);
          }}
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
              <ManagerRail groups={session.managerGroups} footerTabs={session.managerFooter}>
                <ManagerViewHost />
              </ManagerRail>

              <EditorCanvas
                projectPath={project.path}
                pageUrlPath={props.pageUrlPath}
                startPreview={props.startPreview}
                view={view}
                onSelectPath={session.canvasHandlers.onSelectPath}
                openComponent={session.openComponent}
                setNodeInline={props.setNodeInline}
                history={props.history}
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
                  <Panel.Rail
                    groups={inspectorRailGroups(view.selectsComponentOrLayout)}
                    matchCommand={(event) => matchEvent(event, session.appMode)}
                  />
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
