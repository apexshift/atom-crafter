import React, { useState } from 'react';

export type SwitchBranchModalProps = {
  from: string;
  to: string;
  files: string[];
  busy?: string | null;
  onCancel: () => void;
  onLeaveHere: () => void;
  onCommitFirst: (message: string) => void;
};

// Shown when a branch switch would drag uncommitted work along. Deliberately
// has no default action: taking changes with you and leaving them behind are
// both reasonable, and picking one silently is how the edits ended up on the
// wrong branch in the first place.
export default function SwitchBranchModal({
  from,
  to,
  files,
  busy,
  onCancel,
  onLeaveHere,
  onCommitFirst,
}: SwitchBranchModalProps) {
  const [message, setMessage] = useState('');
  const working = !!busy;
  const shown = files.slice(0, 5);
  const rest = files.length - shown.length;
  const fallback = `Update ${from}`;

  const commitFirst = () => {
    if (working) return;
    onCommitFirst(message.trim() || fallback);
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !working && onCancel()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="Switch branch">
        <div className="modal-header">These changes can’t come with you</div>
        <div className="modal-body">
          <div className="hint-text">
            {from} and {to} have different versions of{' '}
            {files.length === 1 ? 'this file' : 'these files'}, so your unsaved work can’t
            follow you across. It can wait here until you come back — no commit needed.
          </div>

          {shown.length > 0 && (
            <ul className="dirty-files">
              {shown.map((f) => (
                <li key={f}>{f}</li>
              ))}
              {rest > 0 && <li className="more">+{rest} more</li>}
            </ul>
          )}

          <div>
            <label htmlFor="switch-branch-commit-msg">Or commit them first</label>
            <input
              id="switch-branch-commit-msg"
              autoFocus
              placeholder={fallback}
              value={message}
              disabled={working}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitFirst();
              }}
            />
          </div>

          {working && (
            <div className="publish-progress">
              <span className="mini-spinner" />
              <span>{busy}</span>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" onClick={onCancel} disabled={working}>
            Cancel
          </button>
          <button
            type="button"
            onClick={commitFirst}
            disabled={working}
            title={`Commit to ${from}, then switch`}
          >
            Commit first
          </button>
          <button
            type="button"
            className="primary"
            disabled={working}
            onClick={() => {
              if (!working) onLeaveHere();
            }}
            title={`Set them aside on ${from} and pick them up when you return`}
          >
            Leave them here
          </button>
        </div>
      </div>
    </div>
  );
}
