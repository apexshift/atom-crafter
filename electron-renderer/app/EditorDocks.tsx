// consumer: editor shell — dock slot: terminal, code dock, and the floating file window (#706)
import React from "react";
import { clampDockHeight } from "./bottomDockHeight.ts";
import TerminalDock from "../features/terminal/TerminalDock.tsx";
import CodeDock from "../features/code/CodeDock.tsx";
import CodeWindow from "../primitives/ui/CodeWindow.jsx";
import { editTargetChrome } from "../features/code/codeDockEditTarget.ts";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { useCanvasStore } from "../client/canvas/useCanvasStore";
import { usePageStore, filePathOf } from "../client/page/usePageStore";
import type { EditorPageState } from "../features/pages/usePageModel";

const workspace = () => useWorkspaceStore.getState();
const setDockHeight = (h: number) => workspace().setDockHeight(h);

export type EditorDocksProps = {
  projectPath: string;
  /** Docks unmount entirely in IDE mode (#590); the file window does not. */
  ideMode: boolean;
  pageState: EditorPageState;
  applyDockSource: (src: string) => void;
  openImportFile: (name: string) => void;
  setAssetFileText: (text: string) => void;
  commitCodeWin: () => void;
};

/**
 * Below `.main`, so the docks span the full window rather than being boxed in
 * by the panels. Always mounted but inert until opened: the terminal spawns no
 * shell until then; both docks hide rather than unmount so state (scrollback /
 * editors) survives toggles. Mutually exclusive.
 */
export function EditorDocks({
  projectPath,
  ideMode,
  pageState,
  applyDockSource,
  openImportFile,
  setAssetFileText,
  commitCodeWin,
}: EditorDocksProps) {
  const termOpen = useWorkspaceStore((s) => s.termOpen);
  const codeOpen = useWorkspaceStore((s) => s.codeOpen);
  const codeFullscreen = useWorkspaceStore((s) => s.codeFullscreen);
  const dockHeight = useWorkspaceStore((s) => s.dockHeight);
  const codeWin = useWorkspaceStore((s) => s.codeWin);
  const codeWinBuffer = useWorkspaceStore((s) => s.codeWinBuffer);
  const fileText = useWorkspaceStore((s) => s.fileText);
  const canvasSeq = useCanvasStore((s) => s.canvasSeq);
  const currentPage = usePageStore((s) => s.currentPage);

  const fileWin = codeWin?.kind === "file" ? codeWin : null;
  const isStagedWin = fileWin?.["staged"] === true;
  const codeWinValue = fileWin ? (isStagedWin ? (codeWinBuffer ?? fileText) : fileText) : null;

  return (
    <>
      {!ideMode && (
        <>
          <TerminalDock
            projectPath={projectPath}
            open={termOpen}
            onClose={() => workspace().closeTerminal()}
            height={dockHeight}
            onHeightChange={setDockHeight}
            clampDockHeight={clampDockHeight}
          />
          <CodeDock
            open={codeOpen}
            fullscreen={codeFullscreen}
            onToggleFullscreen={() => workspace().toggleCodeFullscreen()}
            onClose={() => workspace().closeCode()}
            height={dockHeight}
            onHeightChange={setDockHeight}
            source={pageState?.source}
            docKey={pageState?.path}
            format={pageState?.model?.format}
            canvasSeq={canvasSeq}
            onApplySource={applyDockSource}
            editTarget={editTargetChrome({
              kind: currentPage?.kind || "",
              name: currentPage?.name || "",
              path: filePathOf(currentPage) ?? undefined,
              projectPath,
            })}
            onImportClick={openImportFile}
          />
        </>
      )}

      {fileWin && codeWinValue !== null && (
        <CodeWindow
          title={fileWin.title}
          language={fileWin.language}
          value={codeWinValue}
          editorKey={`file:${fileWin.rel}`}
          revealLine={fileWin.revealLine}
          onChange={isStagedWin ? (v) => workspace().setCodeWinBuffer(v) : setAssetFileText}
          onSave={isStagedWin ? commitCodeWin : undefined}
          isDirty={isStagedWin ? codeWinBuffer !== null : undefined}
          onClose={() => {
            workspace().setCodeWin(null);
            workspace().setCodeWinBuffer(null);
          }}
        />
      )}
    </>
  );
}
