// PROTOTYPE (throwaway) — Variant C: Side tray — no blocking overlay, canvas stays live.
import React, { useState } from 'react';
import { MOCK, clashesOf, contestedIn, defaultPick, contextAround, clashLabel, initialPicks } from './model.js';

export const NAME = 'Side tray (non-blocking)';

export default function VariantC() {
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
    <>
      {/* Light dim — doesn't block interaction */}
      <div className="mcpr-c-backdrop" />

      <div className="mcpr-c-tray">
        {/* Header */}
        <div className="mcpr-c-header">
          <div>
            <div className="mcpr-c-title">Merge conflicts</div>
            <div className="mcpr-c-subtitle">
              {conflict.branch} → {conflict.from}
              {totalContested > 0 && ` · ${totalContested} to decide`}
            </div>
          </div>
        </div>

        {/* File tabs */}
        <div className="mcpr-c-file-tabs">
          {conflict.files.map((f) => {
            const n = contestedIn(f);
            return (
              <button
                key={f.path}
                className={`mcpr-c-file-tab ${f.path === openPath ? 'on' : ''}`}
                onClick={() => setOpenPath(f.path)}
                title={f.path}
              >
                {f.path.split('/').pop()}
                {n > 0 && <span className="mcpr-c-badge">{n}</span>}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="mcpr-c-body">
          {!file.parts ? (
            <div className="mcpr-whole">
              Binary file — can only be taken whole.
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
              {/* Compact all-or-nothing row */}
              <div className="mcpr-c-all-row">
                <span className="mcpr-c-all-label">{file.path}</span>
                <div className="mcpr-choice">
                  <button onClick={() => setAll(file.path, 'ours')}>All {conflict.from}</button>
                  <button onClick={() => setAll(file.path, 'theirs')}>All {conflict.branch}</button>
                </div>
              </div>

              {/* Hunks — stacked, compact */}
              {clashes.map((c, i) => {
                const pick = picks[file.path]?.[i];
                const { before, after } = contextAround(file.parts, i);
                return (
                  <div className="mcpr-hunk" key={i}>
                    <div className="mcpr-hunk-head">
                      <span className={`mcpr-hunk-label ${c.merged != null ? 'auto' : ''}`} style={{ fontSize: 9.5 }}>
                        {clashLabel(conflict, c)}
                      </span>
                    </div>

                    {/* Compact inline choice row */}
                    <div className="mcpr-choice" style={{ marginBottom: 6 }}>
                      {c.merged != null && (
                        <button
                          className={pick === 'merged' ? 'on' : ''}
                          onClick={() => setOne(file.path, i, 'merged')}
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
                        >
                          Both
                        </button>
                      )}
                    </div>

                    {before && <div className="mcpr-ctx">{before}</div>}

                    {c.merged != null && pick === 'merged' ? (
                      <div className="mcpr-side kept">
                        <div className="mcpr-side-label">combined</div>
                        <pre className="mcpr-code">{c.merged}</pre>
                      </div>
                    ) : (
                      <div className="mcpr-sides">
                        {[
                          { id: 'ours', label: conflict.from, text: c.ours },
                          { id: 'theirs', label: conflict.branch, text: c.theirs },
                        ].map((s) => (
                          <div
                            key={s.id}
                            className={`mcpr-side ${pick === s.id || pick === 'both' ? 'kept' : ''}`}
                            style={{ cursor: 'pointer' }}
                            onClick={() => setOne(file.path, i, s.id)}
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

        {/* Footer — pinned */}
        <div className="mcpr-c-footer">
          <button>Cancel</button>
          <button className="primary">Merge with choices</button>
        </div>
      </div>
    </>
  );
}
