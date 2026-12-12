// consumer: Welcome dialog that lists GitHub repos and clones the one you pick
import { useState } from 'react';
import { useLoad } from '../../framework/index.ts';
import { ipc } from '../../platform/ipc';

export type GithubOpenDialogProps = {
  onClose: () => void;
  onOpen: (projectPath: string) => void;
};

export default function GithubOpenDialog({ onClose, onOpen }: GithubOpenDialogProps) {
  const [chosen, setChosen] = useState('');
  const [pasted, setPasted] = useState('');
  const [cloning, setCloning] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const listing = useLoad(() => ipc.project.listGithubRepos(), []);
  const result = listing.status === 'ready' ? listing.value : null;
  const loading = result === null;
  const message = !result ? null : !result.ok ? result.error.message : result.value.ok ? null : result.value.message;
  const repos = result?.ok && result.value.ok ? result.value.repos.map((repo) => repo.nameWithOwner) : [];

  const clone = async (repo: string) => {
    if (cloning) return;
    setFailed(null);
    const parentResult = await ipc.project.parentDialog();
    if (!parentResult.ok) {
      setFailed(parentResult.error.message);
      return;
    }
    const parent = parentResult.value;
    if (parent.canceled) return;
    if (parent.error) {
      setFailed(parent.error);
      return;
    }
    if (typeof parent.parentPath !== 'string') return;
    setCloning(true);
    const cloned = await ipc.project.cloneGithub({ parentPath: parent.parentPath, repo });
    if (!cloned.ok) {
      setCloning(false);
      setFailed(cloned.error.message);
      return;
    }
    onOpen(cloned.value.projectPath);
  };

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && !cloning && onClose()}>
      <div className="modal new-project-modal" role="dialog" aria-modal="true" aria-label="Open from GitHub">
        <div className="modal-header">Open from GitHub</div>
        <div className="modal-body">
          {loading && <div className="hint-text">Checking GitHub CLI…</div>}
          {message && <div className="error-text">{message}</div>}
          {!loading && !message && (
            <>
              <label className="starter-field">
                <span>Repository</span>
                <select
                  aria-label="Repository"
                  value={chosen}
                  disabled={cloning}
                  onChange={(e) => setChosen(e.target.value)}
                >
                  <option value="">Choose a repository</option>
                  {repos.map((repo) => (
                    <option key={repo} value={repo}>
                      {repo}
                    </option>
                  ))}
                </select>
              </label>
              <label className="starter-field">
                <span>owner/repo or GitHub URL</span>
                <input
                  value={pasted}
                  spellCheck={false}
                  disabled={cloning}
                  onChange={(e) => setPasted(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (pasted.trim() || chosen)) void clone(pasted.trim() || chosen);
                  }}
                />
              </label>
            </>
          )}
          {failed && <div className="error-text">{failed}</div>}
        </div>
        <div className="modal-footer">
          <button type="button" className="ghost" onClick={onClose} disabled={cloning}>
            Cancel
          </button>
          {!message && (
            <button
              type="button"
              className="primary"
              onClick={() => void clone(pasted.trim() || chosen)}
              disabled={cloning || loading || !(pasted.trim() || chosen)}
            >
              {cloning ? 'Cloning…' : 'Clone'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
