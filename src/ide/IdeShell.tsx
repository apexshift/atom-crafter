// consumer: IDE-mode workspace — Monaco buffer + status bar (#590/#591).

import { useCallback, useState, useSyncExternalStore } from 'react';
import type { IdeModeController } from './ideModeController.ts';
import MonacoEditor from './MonacoEditor.tsx';
import IdeStatusBar from './IdeStatusBar.tsx';

export type IdeShellProps = {
  controller: IdeModeController;
  onSaveActive: () => void;
};

export default function IdeShell({ controller, onSaveActive }: IdeShellProps) {
  // Re-render when buffers / mode change.
  useSyncExternalStore(controller.subscribe, () => {
    const active = controller.getActiveBuffer();
    return `${active?.path ?? ''}|${active?.text.length ?? 0}|${active?.dirty ? 1 : 0}`;
  });

  const active = controller.getActiveBuffer();
  const [cursor, setCursor] = useState({ line: 1, column: 1 });

  const onChange = useCallback(
    (text: string) => {
      controller.setActiveText(text);
    },
    [controller],
  );

  return (
    <div className="ide-shell" role="region" aria-label="IDE">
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
