import React, { useEffect, useState } from 'react';
import { cleanError } from '../../app/cleanError.js';
import { slugifyRepoName } from './gitPublishWorkflow.ts';
import { CheckIcon, ExternalIcon } from '../../primitives/icons/index.ts';
import { ipc, type GitGhStatus } from '../../platform/ipc';

export type PublishRequest = {
  repoName: string;
  isPrivate: boolean;
  onStep: (step: string) => void;
};

export type PublishModalProps = {
  defaultName: string;
  branch: string;
  onClose: () => void;
  /** Returns the published repo URL on success; throws or rejects on failure. */
  onPublish: (req: PublishRequest) => Promise<string | null>;
  openExternal: (url: string) => void;
};

function repoSlug(url: string): string {
  const m = String(url || '').match(/github\.com[:/]+([^/]+\/[^/]+?)(?:\.git)?$/i);
  return m ? m[1] : url;
}

// Preflight via `git:ghStatus`, then form → progress → success/error. Auth is
// the gh CLI only — this dialog is the entire auth surface.
export default function PublishModal({
  defaultName,
  branch,
  onClose,
  onPublish,
  openExternal,
}: PublishModalProps) {
  const [name, setName] = useState(() => slugifyRepoName(defaultName));
  const [isPrivate, setIsPrivate] = useState(true);
  const [gh, setGh] = useState<GitGhStatus | null>(null); // null = still checking
  const [phase, setPhase] = useState<'form' | 'publishing' | 'done'>('form');
  const [step, setStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    ipc.git.ghStatus().then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setGh({ installed: false, authed: false });
        return;
      }
      setGh(r.value);
    });
    return () => {
      alive = false;
    };
  }, []);

  const publishing = phase === 'publishing';
  const ready = !!(gh?.installed && gh?.authed);

  const go = async () => {
    setError(null);
    setPhase('publishing');
    setStep('Preparing…');
    try {
      const result = await onPublish({
        repoName: name.trim(),
        isPrivate,
        onStep: setStep,
      });
      setUrl(result);
      setPhase('done');
    } catch (err) {
      setError(cleanError(err));
      setPhase('form');
    }
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !publishing && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="Publish to GitHub">
        <div className="modal-header">
          {phase === 'done' ? 'Published to GitHub' : 'Publish to GitHub'}
        </div>

        {phase === 'done' ? (
          <>
            <div className="modal-body">
              <div className="publish-done">
                <CheckIcon size={14} />
                <span>
                  {name} is on GitHub and <strong>{branch}</strong> has been pushed.
                </span>
              </div>
              {url && (
                <button type="button" className="repo-link" onClick={() => openExternal(url)}>
                  <span className="repo-slug">{repoSlug(url)}</span>
                  <ExternalIcon size={11} />
                </button>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="modal-body">
              <div>
                <label htmlFor="publish-repo-name">Repository name</label>
                <input
                  id="publish-repo-name"
                  autoFocus
                  value={name}
                  disabled={publishing}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && name.trim() && ready && !publishing) void go();
                  }}
                />
              </div>

              <label className="check-row">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  disabled={publishing}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                />
                Private repository
              </label>

              {gh === null && <div className="hint-text">Checking GitHub CLI…</div>}

              {gh && !gh.installed && (
                <div className="error-text">
                  GitHub CLI (gh) isn’t installed. Install it from{' '}
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => openExternal('https://cli.github.com')}
                  >
                    cli.github.com
                  </button>
                  , then run <code>gh auth login</code>.
                </div>
              )}
              {gh?.installed && !gh.authed && (
                <div className="error-text">
                  GitHub CLI isn’t signed in. Run <code>gh auth login</code> in a terminal,
                  then reopen this dialog.
                </div>
              )}
              {ready && !publishing && !error && (
                <div className="hint-text">
                  Commits any pending changes, creates the repo as{' '}
                  {isPrivate ? 'private' : 'public'}, and pushes <strong>{branch}</strong>
                  {gh.user ? ` to ${gh.user}` : ''}.
                </div>
              )}

              {publishing && (
                <div className="publish-progress">
                  <span className="mini-spinner" />
                  <span>{step}</span>
                </div>
              )}

              {error && <div className="error-text">{error}</div>}
            </div>

            <div className="modal-footer">
              <button type="button" onClick={onClose} disabled={publishing}>
                Cancel
              </button>
              <button
                type="button"
                className="primary"
                disabled={!name.trim() || !ready || publishing}
                onClick={() => void go()}
              >
                {publishing ? 'Publishing…' : error ? 'Try again' : 'Publish'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
