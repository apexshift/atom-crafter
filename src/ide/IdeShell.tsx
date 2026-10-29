// consumer: IDE-mode workspace — tabs, Monaco buffer, status bar (#590–#592).

import { useCallback, useState, useSyncExternalStore } from 'react';
import { confirmDialog } from '../ui/ConfirmDialog.tsx';
import { fileName } from './fileName.ts';
import type { IdeModeController } from './ideModeController.ts';
import IdeTabStrip from './IdeTabStrip.tsx';
import MonacoEditor from './MonacoEditor.tsx';
import IdeStatusBar from './IdeStatusBar.tsx';

export type IdeShellProps = {
  controller: IdeModeController;
  onSaveActive: () => void;
  showToast: (msg: string, kind?: string) => void;
};

export default function IdeShell({
  controller,
  onSaveActive,
  showToast,
}: IdeShellProps) {
  // Re-render when buffers / mode / active tab change.
  useSyncExternalStore(controller.subscribe, () => {
    const buffers = controller.getBuffers();
    const active = controller.getActiveBuffer();
    return buffers
      .map((b) => `${b.path}:${b.dirty ? 1 : 0}:${b.text.length}`)
      .join('|')
      .concat(`#${active?.path ?? ''}`);
  });

  const buffers = controller.getBuffers();
  const active = controller.getActiveBuffer();
  const [cursor, setCursor] = useState({ line: 1, column: 1 });

  const onChange = useCallback(
    (text: string) => {
      controller.setActiveText(text);
    },
    [controller],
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
      <IdeTabStrip
        buffers={buffers}
        activePath={active?.path ?? null}
        onActivate={(path) => controller.activateTab(path)}
        onClose={(path) => void closeTab(path)}
      />
      <div className="ide-shell-editor">
        {active ? (
          <MonacoEditor
            path={active.path}
            value={active.text}
            language={active.language}
            onChange={onChange}
            onCursorChange={setCursor}
            onSave={onSaveActive}
          />
        ) : (
          <div className="ide-shell-placeholder">
            <p className="ide-shell-placeholder-title">IDE</p>
            <p className="ide-shell-placeholder-body">
              No file open. The File tree will land next — Mode toggle or ⌘\ returns to Visual.
            </p>
          </div>
        )}
      </div>
      <IdeStatusBar
        line={cursor.line}
        column={cursor.column}
        language={active?.language ?? null}
        path={active?.path ?? null}
      />
    </div>
  );
}
