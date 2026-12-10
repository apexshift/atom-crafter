import React, { useState } from 'react';
import Code from '../../primitives/ui/Code.jsx';
import {
  type WireConflictResult,
  type AllPicks,
  type ConflictPick,
  initialConflictPicks,
  choicesForSend,
  conflictHunks,
  contestedIn,
} from './gitConflictModel';

type Props = {
  conflict: WireConflictResult;
  busy?: string | null;
  onCancel: () => void;
  onResolve: (choices: ReturnType<typeof choicesForSend>) => void;
};

export default function MergeConflictModal({ conflict, busy, onCancel, onResolve }: Props) {
  const [resolving, setResolving] = useState(false);
  const working = !!busy || resolving;

  const [picks, setPicks] = useState<AllPicks>(() => initialConflictPicks(conflict));
  const [openPath, setOpenPath] = useState<string>(conflict.files[0]?.path ?? '');

  const file = conflict.files.find((f) => f.path === openPath) ?? conflict.files[0];
  const hunks = file?.parts ? conflictHunks(file.parts) : [];

  const setOne = (path: string, i: number, side: ConflictPick) =>
    setPicks((cur) => ({ ...cur, [path]: cur[path].map((v, n) => (n === i ? side : v)) }));
  const setAll = (path: string, side: ConflictPick) =>
    setPicks((cur) => ({ ...cur, [path]: cur[path].map(() => side) }));

  const totalContested = conflict.files.reduce((n, f) => n + contestedIn(f), 0);

  const clashLabel = (changedBy: 'ours' | 'theirs' | 'both', merged: string | undefined) => {
    if (merged != null) return 'Both branches changed this line, in different places';
    if (changedBy === 'both') return 'Both branches changed this';
    return `Only ${changedBy === 'theirs' ? conflict.branch : conflict.from} changed this`;
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !working && onCancel()}
    >
      <div className="modal conflict-modal" role="dialog" aria-modal="true" aria-label="Merge conflict">
        <div className="modal-header">Both branches changed the same thing</div>
        <div className="conflict-intro hint-text">
          {totalContested === 0 ? (
            <>
              Every difference could be worked out on its own — each change was made on only one
              branch, or in a different part of the same line. Look it over and merge.
            </>
          ) : (
            <>
              {totalContested === 1 ? 'One place' : `${totalContested} places`} where{' '}
              <strong>{conflict.from}</strong> and <strong>{conflict.branch}</strong> really
              disagree. The rest is already worked out.
            </>
          )}
        </div>

        <div className="conflict-split">
          <div className="conflict-files">
            {conflict.files.map((f) => {
              const left = contestedIn(f);
              return (
                <button
                  key={f.path}
                  type="button"
                  className={`conflict-file-row ${f.path === openPath ? 'on' : ''}`}
                  onClick={() => setOpenPath(f.path)}
                  title={f.path}
                  aria-label={`View conflict in ${f.path}`}
                  aria-pressed={f.path === openPath}
                >
                  <span className="conflict-file-name">{f.path.split('/').pop()}</span>
                  <span className="conflict-file-dir">{f.path.split('/').slice(0, -1).join('/')}</span>
                  <span className={`conflict-file-badge ${left ? 'warn' : ''}`}>
                    {left ? `${left} to decide` : 'sorted'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="conflict-detail">
            {!file?.parts && (
              <div className="conflict-whole">
                This one can only be taken whole — there's no text in it to compare.
                <div className="conflict-choice" style={{ marginTop: 8 }}>
                  <button
                    className={picks[file?.path]?.[0] !== 'theirs' ? 'on' : ''}
                    onClick={() => setPicks((c) => ({ ...c, [file.path]: ['ours'] }))}
                  >
                    {conflict.from}
                  </button>
                  <button
                    className={picks[file?.path]?.[0] === 'theirs' ? 'on' : ''}
                    onClick={() => setPicks((c) => ({ ...c, [file.path]: ['theirs'] }))}
                  >
                    {conflict.branch}
                  </button>
                </div>
              </div>
            )}

            {file?.parts && (
              <>
                <div className="conflict-detail-head">
                  <span className="conflict-detail-path">{file.path}</span>
                  <div className="conflict-choice">
                    <button disabled={working} onClick={() => setAll(file.path, 'ours')}>
                      All {conflict.from}
                    </button>
                    <button disabled={working} onClick={() => setAll(file.path, 'theirs')}>
                      All {conflict.branch}
                    </button>
                  </div>
                </div>

                {hunks.map(({ clash: c, before, after }, i) => {
                  const pick = picks[file.path]?.[i];
                  return (
                    <div className={`conflict-hunk ${c.merged != null ? 'combined' : ''}`} key={i}>
                      <div className="conflict-hunk-head">
                        <span className="conflict-hunk-n">{clashLabel(c.changedBy, c.merged)}</span>
                        <div className="conflict-choice">
                          {c.merged != null && (
                            <button
                              className={pick === 'merged' ? 'on' : ''}
                              disabled={working}
                              onClick={() => setOne(file.path, i, 'merged')}
                              title="Keep both edits — they don't overlap"
                            >
                              Both edits
                            </button>
                          )}
                          <button
                            className={pick === 'ours' ? 'on' : ''}
                            disabled={working}
                            onClick={() => setOne(file.path, i, 'ours')}
                          >
                            {conflict.from}
                          </button>
                          <button
                            className={pick === 'theirs' ? 'on' : ''}
                            disabled={working}
                            onClick={() => setOne(file.path, i, 'theirs')}
                          >
                            {conflict.branch}
                          </button>
                          {c.changedBy === 'both' && c.merged == null && (
                            <button
                              className={pick === 'both' ? 'on' : ''}
                              disabled={working}
                              onClick={() => setOne(file.path, i, 'both')}
                              title="Keep both versions, one after the other"
                            >
                              Both
                            </button>
                          )}
                        </div>
                      </div>

                      {before && <div className="conflict-ctx">{before}</div>}

                      {c.merged != null && pick === 'merged' ? (
                        <div className="conflict-side kept">
                          <div className="conflict-side-label">both edits, combined</div>
                          <Code text={c.merged} language={undefined} filename={file.path} maxHeight={160} />
                        </div>
                      ) : (
                        <div className="conflict-sides">
                          {(
                            [
                              { id: 'ours', label: conflict.from, text: c.ours },
                              { id: 'theirs', label: conflict.branch, text: c.theirs },
                            ] as const
                          ).map((s) => (
                            <div
                              className={`conflict-side ${pick === s.id || pick === 'both' ? 'kept' : ''}`}
                              key={s.id}
                            >
                              <div className="conflict-side-label">{s.label}</div>
                              {s.text ? (
                                <Code text={s.text} language={undefined} filename={file.path} maxHeight={160} />
                              ) : (
                                <div className="conflict-empty">(nothing)</div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {after && <div className="conflict-ctx">{after}</div>}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {working && (
          <div className="publish-progress" style={{ padding: '0 16px 8px' }}>
            <span className="mini-spinner" />
            <span>{busy ?? 'Merging…'}</span>
          </div>
        )}
        <div className="modal-footer">
          <button onClick={onCancel} disabled={working}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={working}
            onClick={async () => {
              setResolving(true);
              try {
                await onResolve(choicesForSend(conflict, picks));
              } finally {
                setResolving(false);
              }
            }}
          >
            Merge with these choices
          </button>
        </div>
      </div>
    </div>
  );
}
