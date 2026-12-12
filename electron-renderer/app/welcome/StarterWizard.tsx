import React, { useRef, useState } from 'react';
import { useSubscription } from '../../framework';
import { cleanError } from '../cleanError.js';
import { createStarterProject, subscribeCreateLog } from '../../platform/welcomeBridge.ts';
import CreateLog, { appendCreateLog } from './CreateLog.tsx';

const NAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const NAME_MAX = 255;

export type StarterWizardProps = {
  parentPath: string;
  onClose: () => void;
  onDone: (directory: string) => void;
};

// Starting from the Lumos starter: a name for the site, the folder it lands in,
// and the scaffolder itself with its output where it can be read. The name is
// the folder's name, so it is checked the way a folder name has to be.
export default function StarterWizard({ parentPath, onClose, onDone }: StarterWizardProps) {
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
      const { projectPath } = await createStarterProject(parentPath, cleanName);
      onDone(projectPath);
    } catch (err) {
      setRunning(false);
      setFailed(cleanError(err));
    }
  };

  const primaryAction = () => {
    if (failed) {
      setFailed(null);
      setLog('');
      return;
    }
    void run();
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !running && onClose()}
    >
      <div className="modal new-project-modal" role="dialog" aria-modal="true" aria-label="Start from Lumos">
        <div className="modal-header">Start from Lumos</div>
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
          <div className="starter-note">
            Runs <code>npm create lumos@latest</code>, then starts a git history of its
            own — so publishing it later publishes your site, not a fork of the starter.
          </div>

          {(running || failed || log) && <CreateLog log={log} logRef={logRef} />}
          {failed && <div className="error-text">{failed}</div>}
        </div>
        <div className="modal-footer">
          <button type="button" className="ghost" onClick={onClose} disabled={running}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            onClick={primaryAction}
            disabled={running || (!failed && invalid)}
          >
            {running ? 'Creating…' : failed ? 'Try again' : 'Create site'}
          </button>
        </div>
      </div>
    </div>
  );
}
