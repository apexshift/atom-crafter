import React, { useRef, useState } from 'react';
import { useSubscription } from '../../framework';
import { cleanError } from '../cleanError.js';
import { createAstroProject, subscribeCreateLog } from '../../platform/welcomeBridge.ts';
import CreateLog, { appendCreateLog } from './CreateLog.tsx';

// The choices `npm create astro@latest` asks for interactively.
export const TEMPLATES = [
  { value: 'basics', label: 'Basics', hint: 'A basic, helpful starter project' },
  { value: 'blog', label: 'Blog', hint: 'Content collections and post routing' },
  { value: 'starlight', label: 'Docs (Starlight)', hint: "Astro's documentation theme" },
  { value: 'minimal', label: 'Empty', hint: 'Nothing but the essentials' },
] as const;

export type NewProjectWizardProps = {
  directory: string;
  onClose: () => void;
  onDone: (directory: string) => void;
};

// Runs the real create-astro CLI with the answers collected here, streaming
// its output so it reads like the terminal session it replaces.
export default function NewProjectWizard({ directory, onClose, onDone }: NewProjectWizardProps) {
  const [template, setTemplate] = useState<string>('basics');
  const [install, setInstall] = useState(true);
  const [git, setGit] = useState(true);
  const [ai, setAi] = useState(false);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const logRef = useRef<HTMLPreElement | null>(null);

  useSubscription(() => subscribeCreateLog((chunk) => setLog((prev) => appendCreateLog(prev, chunk))), []);

  const run = async () => {
    setRunning(true);
    setFailed(null);
    setLog('');
    try {
      await createAstroProject({ directory, template, install, git, ai });
      onDone(directory);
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

  const showForm = !running && !failed;

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !running && onClose()}
    >
      <div className="modal new-project-modal" role="dialog" aria-modal="true" aria-label="New Astro Project">
        <div className="modal-header">New Astro Project</div>
        <div className="modal-body">
          <div className="new-project-dir" title={directory}>
            {directory}
          </div>

          {showForm && (
            <>
              <div>
                <div id="template-group-label">How would you like to start your new project?</div>
                <div className="template-list" role="radiogroup" aria-labelledby="template-group-label">
                  {TEMPLATES.map((t) => (
                    <div
                      key={t.value}
                      className={`template-option ${template === t.value ? 'on' : ''}`}
                      role="radio"
                      tabIndex={template === t.value ? 0 : -1}
                      aria-checked={template === t.value}
                      onClick={() => setTemplate(t.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setTemplate(t.value) } }}
                    >
                      <div className="template-name">{t.label}</div>
                      <div className="template-hint">{t.hint}</div>
                    </div>
                  ))}
                </div>
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={install}
                  disabled={running}
                  onChange={(e) => setInstall(e.target.checked)}
                />
                Install dependencies
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={git}
                  disabled={running}
                  onChange={(e) => setGit(e.target.checked)}
                />
                Initialize a new git repository
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={ai}
                  disabled={running}
                  onChange={(e) => setAi(e.target.checked)}
                />
                Add AI agent files
              </label>
            </>
          )}

          {(running || failed || log) && <CreateLog log={log} logRef={logRef} />}
          {failed && <div className="error-text">{failed}</div>}
        </div>
        <div className="modal-footer">
          <button type="button" onClick={onClose} disabled={running}>
            {failed ? 'Close' : 'Cancel'}
          </button>
          <button type="button" className="primary" onClick={primaryAction} disabled={running}>
            {running ? 'Creating…' : failed ? 'Try again' : 'Create Project'}
          </button>
        </div>
      </div>
    </div>
  );
}
