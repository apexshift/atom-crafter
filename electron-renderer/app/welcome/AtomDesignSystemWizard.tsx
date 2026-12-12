// consumer: Welcome wizard that creates an Atom Design System project
import { useRef, useState } from 'react';
import { useSubscription } from '../../framework';
import { cleanError } from '../cleanError.js';
import { createAtomDesignSystemProject, subscribeCreateLog } from '../../platform/welcomeBridge.ts';
import { atomDesignSystemBundle } from './atomDesignSystemBundle.ts';
import CreateLog, { appendCreateLog } from './CreateLog.tsx';

const NAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const NAME_MAX = 255;

export type AtomDesignSystemWizardProps = {
  parentPath: string;
  onClose: () => void;
  onDone: (directory: string) => void;
};

export default function AtomDesignSystemWizard({ parentPath, onClose, onDone }: AtomDesignSystemWizardProps) {
  const [name, setName] = useState('my-site');
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [log, setLog] = useState('');
  const logRef = useRef<HTMLPreElement | null>(null);

  useSubscription(() => subscribeCreateLog((chunk) => setLog((prev) => appendCreateLog(prev, chunk))), []);

  const cleanName = name.trim();
  const invalid = !cleanName || cleanName.length > NAME_MAX || !NAME_PATTERN.test(cleanName);
  const resolvedPath = `${parentPath}/${cleanName || 'my-site'}`;

  const run = async () => {
    if (invalid || running) return;
    setRunning(true);
    setFailed(null);
    setLog('');
    try {
      const { projectPath } = await createAtomDesignSystemProject(parentPath, cleanName, atomDesignSystemBundle());
      onDone(projectPath);
    } catch (err) {
      setRunning(false);
      setFailed(cleanError(err));
    }
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !running && onClose()}
    >
      <div className="modal new-project-modal" role="dialog" aria-modal="true" aria-label="Atom Design System">
        <div className="modal-header">Atom Design System</div>
        <div className="modal-body">
          <label className="starter-field">
            <span>Site name</span>
            <input
              autoFocus
              value={name}
              spellCheck={false}
              disabled={running}
              maxLength={NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !invalid && !running && !failed) void run();
              }}
            />
          </label>
          <div className="new-project-dir" title={resolvedPath}>
            {resolvedPath}
          </div>
          {(running || failed || log) && <CreateLog log={log} logRef={logRef} />}
          {failed && <div className="error-text">{failed}</div>}
        </div>
        <div className="modal-footer">
          <button type="button" className="ghost" onClick={onClose} disabled={running}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={() => void run()} disabled={running || invalid}>
            {running ? 'Creating…' : 'Create site'}
          </button>
        </div>
      </div>
    </div>
  );
}
