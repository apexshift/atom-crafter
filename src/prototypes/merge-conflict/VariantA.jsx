// PROTOTYPE (throwaway) — Variant A: Scrollable split modal, faithful to props-gate baseline.
import React, { useState } from 'react';
import { MOCK, clashesOf, contestedIn, defaultPick, contextAround, clashLabel, initialPicks } from './model.js';

export const NAME = 'Scrollable split';

export default function VariantA() {
  const conflict = MOCK;
  const [picks, setPicks] = useState(() => initialPicks(conflict));
  const [openPath, setOpenPath] = useState(conflict.files[0].path);
  const file = conflict.files.find((f) => f.path === openPath) ?? conflict.files[0];
  const clashes = clashesOf(file);
  const totalContested = conflict.files.reduce((n, f) => n + contestedIn(f), 0);

  const setOne = (path, i, side) =>
    setPicks((cur) => ({ ...cur, [path]: cur[path].map((v, n) => (n === i ? side : v)) }));
  const setAll = (path, side) =>
    setPicks((cur) => ({ ...cur, [path]: cur[path].map(() => side) }));

  return (
    <div className="modal-overlay" style={{ pointerEvents: 'none' }}>
      <div className="modal mcpr-a-modal" style={{ pointerEvents: 'all' }}>
        <div className="modal-header">Both branches changed the same thing</div>
        <div className="mcpr-a-intro">
          {totalContested === 0 ? (
            'Every difference could be worked out on its own. Look it over and merge.'
          ) : (
            <>
              <strong>{totalContested === 1 ? 'One place' : `${totalContested} places`}</strong>{' '}
              where <strong>{conflict.from}</strong> and <strong>{conflict.branch}</strong> really disagree.
              The rest is already worked out.
            </>
          )}
        </div>

        <div className="mcpr-a-split">
          <div className="mcpr-a-files">
            {conflict.files.map((f) => {
              const left = contestedIn(f);
              return (
                <button
                  key={f.path}
                  className={`mcpr-a-file-row ${f.path === openPath ? 'on' : ''}`}
                  onClick={() => setOpenPath(f.path)}
                  title={f.path}
                >
                  <span className="mcpr-a-fname">{f.path.split('/').pop()}</span>
                  <span className="mcpr-a-fdir">{f.path.split('/').slice(0, -1).join('/')}</span>
                  <span className={`mcpr-a-badge ${left ? 'warn' : ''}`}>
                    {left ? `${left} to decide` : 'sorted'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mcpr-a-detail">
            {!file.parts ? (
              <div className="mcpr-whole">
                This one can only be taken whole — there's no text in it to compare.
                <div className="mcpr-choice" style={{ marginTop: 8 }}>
                  <button
                    className={picks[file.path]?.[0] !== 'theirs' ? 'on' : ''}
                    onClick={() => setPicks((c) => ({ ...c, [file.path]: ['ours'] }))}
                  >
                    {conflict.from}
                  </button>
                  <button
                    className={picks[file.path]?.[0] === 'theirs' ? 'on' : ''}
                    onClick={() => setPicks((c) => ({ ...c, [file.path]: ['theirs'] }))}
                  >
                    {conflict.branch}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mcpr-a-detail-head">
                  <span className="mcpr-a-path">{file.path}</span>
                  <div className="mcpr-choice">
                    <button onClick={() => setAll(file.path, 'ours')}>All {conflict.from}</button>
                    <button onClick={() => setAll(file.path, 'theirs')}>All {conflict.branch}</button>
                  </div>
                </div>
                {clashes.map((c, i) => {
                  const pick = picks[file.path]?.[i];
                  const { before, after } = contextAround(file.parts, i);
                  return (
                    <div className="mcpr-hunk" key={i}>
                      <div className="mcpr-hunk-head">
                        <span className={`mcpr-hunk-label ${c.merged != null ? 'auto' : ''}`}>
                          {clashLabel(conflict, c)}
                        </span>
                        <div className="mcpr-choice">
                          {c.merged != null && (
                            <button
                              className={pick === 'merged' ? 'on' : ''}
                              onClick={() => setOne(file.path, i, 'merged')}
                              title="Keep both edits — they don't overlap"
                            >
                              Both edits
                            </button>
                          )}
                          <button
                            className={pick === 'ours' ? 'on' : ''}
                            onClick={() => setOne(file.path, i, 'ours')}
                          >
                            {conflict.from}
                          </button>
                          <button
                            className={pick === 'theirs' ? 'on' : ''}
                            onClick={() => setOne(file.path, i, 'theirs')}
                          >
                            {conflict.branch}
                          </button>
                          {c.changedBy === 'both' && c.merged == null && (
                            <button
                              className={pick === 'both' ? 'on' : ''}
                              onClick={() => setOne(file.path, i, 'both')}
                              title="Keep both versions, one after the other"
                            >
                              Both
                            </button>
                          )}
                        </div>
                      </div>
                      {before && <div className="mcpr-ctx">{before}</div>}
                      {c.merged != null && pick === 'merged' ? (
                        <div className="mcpr-side kept">
                          <div className="mcpr-side-label">both edits, combined</div>
                          <pre className="mcpr-code">{c.merged}</pre>
                        </div>
                      ) : (
                        <div className="mcpr-sides">
                          {[
                            { id: 'ours', label: conflict.from, text: c.ours },
                            { id: 'theirs', label: conflict.branch, text: c.theirs },
                          ].map((s) => (
                            <div
                              className={`mcpr-side ${pick === s.id || pick === 'both' ? 'kept' : ''}`}
                              key={s.id}
                            >
                              <div className="mcpr-side-label">{s.label}</div>
                              {s.text ? (
                                <pre className="mcpr-code">{s.text}</pre>
                              ) : (
                                <div className="mcpr-empty">(nothing)</div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {after && <div className="mcpr-ctx">{after}</div>}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button>Cancel</button>
          <button className="primary">Merge with these choices</button>
        </div>
      </div>
    </div>
  );
}
