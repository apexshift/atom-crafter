// consumer: editor shell — what covers the canvas: CMS/variables views, the interactive preview, an old version (#706)
import React from "react";
import CmsView from "../features/cms/CmsView.jsx";
import ContentView from "../features/cms/ContentView.jsx";
import WpCollectionView from "../features/wordpress/WpCollectionView.jsx";
import VariablesView from "../features/variables/VariablesView.jsx";
import { variablesStyleParts } from "./variablesStyle.tsx";
import { relativeTime } from "../features/git/HistoryPanel.jsx";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { useGitStore } from "../client/git/useGitStore.ts";
import type { ProjectRef } from "../client/page/usePageStore";
import type { UndoCommand } from "../../engine/page/history";

const workspace = () => useWorkspaceStore.getState();

export type CanvasCoversProps = {
  project: ProjectRef;
  showToast: (msg: string, kind?: string) => void;
  pushCommand: (cmd: UndoCommand) => void;
};

/**
 * The CMS edits content, not layout — it covers the canvas rather than
 * replacing it, so the preview keeps its loaded page. Rendered inside the
 * canvas slot.
 */
export function CanvasCovers({ project, showToast, pushCommand }: CanvasCoversProps) {
  const leftTab = useWorkspaceStore((s) => s.manager.view);
  const varsGroup = useWorkspaceStore((s) => s.varsGroup);
  const contentName = useWorkspaceStore((s) => s.contentName);
  const wpCollectionMeta = useWorkspaceStore((s) => s.wpCollectionMeta);
  const cmsRel = useWorkspaceStore((s) => s.cmsRel);
  const cmsSettings = useWorkspaceStore((s) => s.cmsSettings);
  const bumpCmsTick = () => workspace().bumpCmsTick();

  return (
    <>
      {varsGroup && leftTab === "variables" && (
        <VariablesView
          project={project}
          selected={varsGroup}
          hidden={leftTab !== "variables"}
          showToast={showToast}
          onRecordUndo={pushCommand}
          onClose={() => workspace().setVarsGroup(null)}
          styleParts={variablesStyleParts}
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
          onClose={() => workspace().setContentName(null)}
        />
      )}

      {wpCollectionMeta && (
        <WpCollectionView
          name={wpCollectionMeta.name}
          label={wpCollectionMeta.label}
          sourceId={wpCollectionMeta.sourceId}
          restBase={wpCollectionMeta.restBase}
          hidden={leftTab !== "cms"}
          onClose={() => workspace().setWpCollectionMeta(null)}
          onOpenDataSources={() => workspace().setView("manager", "data-sources")}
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
          onCloseSettings={() => workspace().setCmsSettings(false)}
          onDeleted={() => {
            workspace().setCmsRel(null);
            workspace().setCmsSettings(false);
          }}
          onClose={() => workspace().setCmsRel(null)}
        />
      )}
    </>
  );
}

export type PreviewOverlaysProps = {
  previewIframeRef: React.RefObject<HTMLIFrameElement | null>;
  oldVersionUrl: string | null;
  exitCommitPreview: () => void;
};

/** Siblings of the canvas slot that cover it: the interactive preview and an old version. */
export function PreviewOverlays({ previewIframeRef, oldVersionUrl, exitCommitPreview }: PreviewOverlaysProps) {
  const inPreview = useWorkspaceStore((s) => s.inPreview);
  const previewSrc = useWorkspaceStore((s) => s.previewSrc);
  const previewInfo = useGitStore((s) => s.previewInfo);

  return (
    <>
      {inPreview && previewSrc && (
        <div className="preview-mode">
          <iframe ref={previewIframeRef} src={previewSrc} title="Site preview (interactive)" />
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
              You're looking at <strong>{String(previewInfo.subject ?? "")}</strong> — how the site was{" "}
              {relativeTime(String(previewInfo.when ?? ""))}. This is a look, not a place to work.
            </span>
            <button className="preview-banner-exit" onClick={exitCommitPreview}>
              Back to now
            </button>
          </div>
          <iframe src={oldVersionUrl} title="An earlier version of the site" />
        </div>
      )}
    </>
  );
}
