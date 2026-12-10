// consumer: IDE-mode workspace — File tree CRUD, tabs, Monaco, status (#590–#594).

import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type * as monaco from 'monaco-editor';
import { confirmDialog } from '../../primitives/ui/ConfirmDialog.tsx';
import { fileName } from './fileName.ts';
import type { IdeModeController } from './ideModeController.ts';
import IdeFileTree from './IdeFileTree.tsx';
import IdeTabStrip from './IdeTabStrip.tsx';
import MonacoEditor, { type MonacoEditorHandle } from './MonacoEditor.tsx';
import IdeStatusBar from './IdeStatusBar.tsx';
import IdeProblemsPanel from './IdeProblemsPanel.tsx';
import { importCandidates } from './importLinks.ts';
import { useImportAliases } from './useImportAliases.ts';
import { useIdeFileTreeActions } from './useIdeFileTreeActions.ts';

const PANEL_HEIGHT_DEFAULT = 200;
const PANEL_HEIGHT_MIN = 80;
const PANEL_HEIGHT_MAX = 0.7;

export type IdeShellProps = {
  controller: IdeModeController;
  projectPath: string;
  onSaveActive: () => void;
  showToast: (msg: string, kind?: string) => void;
};

function relFromAbs(root: string, abs: string | null): string | null {
  if (!abs) return null;
  const prefix = root.endsWith('/') ? root : `${root}/`;
  if (!abs.startsWith(prefix)) return null;
  return abs.slice(prefix.length);
}

export default function IdeShell({
  controller,
  projectPath,
  onSaveActive,
  showToast,
}: IdeShellProps) {
  const [markers, setMarkers] = useState<monaco.editor.IMarker[]>([]);
  const errorCount = markers.filter((m) => m.severity === 8).length;
  const warningCount = markers.filter((m) => m.severity === 4).length;

  // Re-render when buffers / active change.
  useSyncExternalStore(controller.subscribe, () => {
    const buffers = controller.getBuffers();
    const active = controller.getActiveBuffer();
    const leaveError = controller.getLeaveError();
    const showAll = controller.getShowAllFiles() ? 1 : 0;
    const panelOpen = controller.getPanelOpen() ? 1 : 0;
    const panelH = controller.getPanelHeight() ?? PANEL_HEIGHT_DEFAULT;
    return buffers
      .map((b) => `${b.path}:${b.dirty ? 1 : 0}:${b.text.length}`)
      .join('|')
      .concat(`#${active?.path ?? ''}|e:${leaveError?.message ?? ''}|all:${showAll}|err:${errorCount}|warn:${warningCount}|panel:${panelOpen}|ph:${panelH}`);
  });

  const buffers = controller.getBuffers();
  const active = controller.getActiveBuffer();
  const leaveError = controller.getLeaveError();
  const panelOpen = controller.getPanelOpen();
  const panelHeight = controller.getPanelHeight() ?? PANEL_HEIGHT_DEFAULT;
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const monacoRef = useRef<MonacoEditorHandle>(null);

  const onNavigate = useCallback(
    async (path: string, line: number, column: number) => {
      const result = await controller.openTab(path);
      if (!result.ok) {
        showToast(result.error || `Couldn't open file`, 'error');
        return;
      }
      requestAnimationFrame(() => {
        monacoRef.current?.reveal(line, column);
      });
    },
    [controller, showToast],
  );

  const [activeTab, setActiveTab] = useState<'problems'>('problems');

  const onHandleDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startY = e.clientY;
      const startHeight = panelHeight;
      const maxHeight = Math.floor(window.innerHeight * PANEL_HEIGHT_MAX);
      const onMove = (ev: PointerEvent) => {
        const next = Math.min(
          maxHeight,
          Math.max(PANEL_HEIGHT_MIN, startHeight + (startY - ev.clientY)),
        );
        controller.setPanelHeight(next);
      };
      const onUp = (ev: PointerEvent) => {
        onMove(ev);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [controller, panelHeight],
  );

  const { rels, listError, openRel, createFileAt, createFolderAt, renameAt, deleteAt } =
    useIdeFileTreeActions(controller, projectPath, showToast);

  const onChange = useCallback(
    (text: string) => {
      controller.setActiveText(text);
    },
    [controller],
  );

  const importAliases = useImportAliases(projectPath);

  // Cmd+click an import: open the first candidate file that exists.
  const openImport = useCallback(
    async (fromPath: string, specifier: string) => {
      for (const candidate of importCandidates(fromPath, specifier, projectPath, importAliases)) {
        if (!candidate.startsWith(`${projectPath}/`)) continue;
        const result = await controller.openTab(candidate);
        if (result.ok) return;
      }
      showToast(`Couldn't find ${specifier}`, 'error');
    },
    [controller, projectPath, importAliases, showToast],
  );

  const closeTab = useCallback(
    async (path: string) => {
      const first = await controller.closeTab(path);
      if (first.ok) return;
      if (!('reason' in first) || first.reason !== 'dirty') {
        showToast(('error' in first && first.error) || "Couldn't close tab", 'error');
        return;
      }

      const answer = await confirmDialog({
        title: 'Save changes?',
        body: `Save changes to ${fileName(path)} before closing?`,
        confirmLabel: 'Save',
        secondaryLabel: 'Discard',
        cancelLabel: 'Cancel',
      });
      if (answer === false) return;

      const action = answer === 'secondary' ? 'discard' : 'save';
      const second = await controller.closeTab(path, { action });
      if (!second.ok && 'error' in second) {
        showToast(second.error || "Couldn't close tab", 'error');
      }
    },
    [controller, showToast],
  );

  return (
    <div className="ide-shell" role="region" aria-label="IDE">
      <div className="ide-shell-body">
        {/* Zone 1 — file tree */}
        <div className="ide-shell-tree">
          <IdeFileTree
            rels={rels}
            activeRel={relFromAbs(projectPath, active?.path ?? null)}
            onOpenRel={(rel) => void openRel(rel)}
            onCreateFile={(parent, name) => createFileAt(parent, name)}
            onCreateFolder={(parent, name) => createFolderAt(parent, name)}
            onRename={(from, name) => renameAt(from, name)}
            onDelete={(rel) => deleteAt(rel)}
            showAllFiles={controller.getShowAllFiles()}
            onShowAllFilesChange={(showAll) => controller.setShowAllFiles(showAll)}
            error={listError}
          />
        </div>

        {/* Zones 2 + 3 stacked in ide-shell-main */}
        <div className="ide-shell-main">
          {/* Zone 2 — editor column */}
          <div className="ide-shell-editor-col">
            {leaveError ? (
              <div className="ide-leave-banner" role="alert">
                <span className="ide-leave-banner-text">
                  <strong>Couldn't reload the page model.</strong>{' '}
                  {leaveError.applied
                    ? 'Your changes are saved to disk — fix the source and leave IDE again.'
                    : 'Your edits are still here — fix the source and leave IDE again.'}{' '}
                  {leaveError.message}
                </span>
                <button
                  type="button"
                  className="ide-leave-banner-dismiss"
                  onClick={() => controller.dismissLeaveError()}
                >
                  Dismiss
                </button>
              </div>
            ) : null}
            <IdeTabStrip
              buffers={buffers}
              activePath={active?.path ?? null}
              onActivate={(path) => controller.activateTab(path)}
              onClose={(path) => void closeTab(path)}
            />
            <div className="ide-shell-editor">
              {active ? (
                <MonacoEditor
                  ref={monacoRef}
                  path={active.path}
                  value={active.text}
                  language={active.language}
                  onChange={onChange}
                  onCursorChange={setCursor}
                  onSave={onSaveActive}
                  onOpenImport={(from, specifier) => void openImport(from, specifier)}
                  importAliases={importAliases}
                  onMarkersChange={setMarkers}
                />
              ) : (
                <div className="ide-shell-placeholder">
                  <p className="ide-shell-placeholder-title">IDE</p>
                  <p className="ide-shell-placeholder-body">
                    No file open. Pick a file in the File tree, or use Mode toggle / ⌘\ to
                    return to Visual.
                  </p>
                </div>
              )}
            </div>
            <IdeStatusBar
              line={cursor.line}
              column={cursor.column}
              language={active?.language ?? null}
              path={active?.path ?? null}
              errorCount={errorCount}
              warningCount={warningCount}
              onToggleProblems={() => controller.setPanelOpen(!controller.getPanelOpen())}
            />
          </div>

          {/* Resize handle — boundary between zone 2 and zone 3 */}
          {panelOpen && (
            <div
              className="ide-bottom-dock-handle"
              onPointerDown={onHandleDown}
              onDoubleClick={() => controller.setPanelHeight(PANEL_HEIGHT_DEFAULT)}
              title="Drag to resize · Double-click to reset"
            />
          )}

          {/* Zone 3 — bottom dock */}
          {panelOpen && (
            <div className="ide-bottom-dock" style={{ height: panelHeight }}>
              <div className="ide-bottom-dock-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'problems'}
                  className={`ide-bottom-dock-tab${activeTab === 'problems' ? ' ide-bottom-dock-tab--active' : ''}`}
                  onClick={() => setActiveTab('problems')}
                >
                  Problems
                </button>
              </div>
              <div className="ide-bottom-dock-content">
                {activeTab === 'problems' && (
                  <IdeProblemsPanel
                    markers={markers}
                    projectPath={projectPath}
                    onNavigate={(path, line, col) => void onNavigate(path, line, col)}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
