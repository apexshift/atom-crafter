// PROTOTYPE (throwaway) — Variant B: Step-by-step wizard, one hunk at a time.
import React, { useState, useMemo } from 'react';
import { MOCK, clashesOf, contestedIn, defaultPick, contextAround, clashLabel, initialPicks } from './model.js';

export const NAME = 'Step-by-step wizard';

// Flatten all clashes across all files into a linear sequence for wizard navigation.
function buildSteps(conflict) {
  const steps = [];
  for (const file of conflict.files) {
    if (!file.parts) {
      steps.push({ file, clash: null, clashIndex: 0, isWhole: true });
    } else {
      clashesOf(file).forEach((clash, i) => {
        steps.push({ file, clash, clashIndex: i, isWhole: false });
      });
    }
  }
  return steps;
}

export default function VariantB() {
  const conflict = MOCK;
  const steps = useMemo(() => buildSteps(conflict), []);
  const [stepIndex, setStepIndex] = useState(0);
  const [picks, setPicks] = useState(() => initialPicks(conflict));

  const step = steps[stepIndex];
  const { file, clash, clashIndex, isWhole } = step;
  const pick = isWhole ? picks[file.path]?.[0] : picks[file.path]?.[clashIndex];
  const progress = ((stepIndex + 1) / steps.length) * 100;

  const totalContested = conflict.files.reduce((n, f) => n + contestedIn(f), 0);
  const fileStepCount = steps.filter((s) => s.file.path === file.path).length;
  const fileStepIndex = steps.filter((s, i) => s.file.path === file.path && i <= stepIndex).length;

  const setPick = (path, i, value) =>
    setPicks((cur) => ({ ...cur, [path]: cur[path].map((v, n) => (n === i ? value : v)) }));

  const jumpToFile = (path) => {
    const i = steps.findIndex((s) => s.file.path === path);
    if (i !== -1) setStepIndex(i);
  };

  return (
    <div className="modal-overlay" style={{ pointerEvents: 'none' }}>
      <div className="modal mcpr-b-modal" style={{ pointerEvents: 'all' }}>
        <div className="modal-header">
          {totalContested === 0
            ? 'Everything worked out on its own'
            : `Resolve ${totalContested} conflict${totalContested === 1 ? '' : 's'}`}
        </div>

        {/* File jump tabs + step counter */}
        <div className="mcpr-b-progress">
          <div className="mcpr-b-file-tabs">
            {conflict.files.map((f) => {
              const n = contestedIn(f);
              return (
                <button
                  key={f.path}
                  className={`mcpr-b-file-tab ${f.path === file.path ? 'on' : ''}`}
                  onClick={() => jumpToFile(f.path)}
                  title={f.path}
                >
                  {f.path.split('/').pop()}
                  {n > 0 && <span style={{ marginLeft: 4, opacity: 0.6 }}>·{n}</span>}
                </button>
              );
            })}
          </div>
          <span className="mcpr-b-counter">
            {stepIndex + 1} of {steps.length}
          </span>
        </div>

        {/* Progress bar */}
        <div className="mcpr-b-progressbar">
          <div className="mcpr-b-progressbar-fill" style={{ width: `${progress}%` }} />
        </div>

        {/* Current hunk */}
        <div className="mcpr-b-hunk-area">
          {isWhole ? (
            <>
              <div className="mcpr-b-hunk-label">Binary or non-text file</div>
              <p style={{ fontSize: 11.5, color: 'var(--color-text-tertiary)', marginBottom: 12 }}>
                This file can only be taken whole — there's no text to compare.
              </p>
              <div className="mcpr-b-choice">
                <button
                  className={pick !== 'theirs' ? 'on' : ''}
                  onClick={() => setPicks((c) => ({ ...c, [file.path]: ['ours'] }))}
                >
                  Keep {conflict.from}
                </button>
                <button
                  className={pick === 'theirs' ? 'on' : ''}
                  onClick={() => setPicks((c) => ({ ...c, [file.path]: ['theirs'] }))}
                >
                  Use {conflict.branch}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={`mcpr-b-hunk-label ${clash.merged != null ? 'auto' : ''}`}>
                {clashLabel(conflict, clash)}
                {fileStepCount > 1 && (
                  <span style={{ marginLeft: 8, fontWeight: 400, textTransform: 'none', opacity: 0.7 }}>
                    — conflict {fileStepIndex} of {fileStepCount} in {file.path.split('/').pop()}
                  </span>
                )}
              </div>

              {/* Context */}
              {contextAround(file.parts, clashIndex).before && (
                <div className="mcpr-ctx" style={{ marginBottom: 4 }}>
                  {contextAround(file.parts, clashIndex).before}
                </div>
              )}

              {/* Large choice buttons */}
              <div className="mcpr-b-choice">
                {clash.merged != null && (
                  <button
                    className={pick === 'merged' ? 'on' : ''}
                    onClick={() => setPick(file.path, clashIndex, 'merged')}
                    title="Keep both edits — they don't overlap"
                  >
                    Both edits (auto-combined)
                  </button>
                )}
                <button
                  className={pick === 'ours' ? 'on' : ''}
                  onClick={() => setPick(file.path, clashIndex, 'ours')}
                >
                  Keep {conflict.from}
                </button>
                <button
                  className={pick === 'theirs' ? 'on' : ''}
                  onClick={() => setPick(file.path, clashIndex, 'theirs')}
                >
                  Use {conflict.branch}
                </button>
                {clash.changedBy === 'both' && clash.merged == null && (
                  <button
                    className={pick === 'both' ? 'on' : ''}
                    onClick={() => setPick(file.path, clashIndex, 'both')}
                    title="Keep both versions, one after the other"
                  >
                    Keep both
                  </button>
                )}
              </div>

              {/* Side-by-side preview */}
              {(pick === 'merged' && clash.merged != null) ? (
                <div className="mcpr-side kept" style={{ marginTop: 8 }}>
                  <div className="mcpr-side-label">both edits, combined</div>
                  <pre className="mcpr-code">{clash.merged}</pre>
                </div>
              ) : (
                <div className="mcpr-sides" style={{ marginTop: 8 }}>
                  {[
                    { id: 'ours', label: conflict.from, text: clash.ours },
                    { id: 'theirs', label: conflict.branch, text: clash.theirs },
                  ].map((s) => (
                    <div
                      key={s.id}
                      className={`mcpr-side ${pick === s.id || pick === 'both' ? 'kept' : ''}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setPick(file.path, clashIndex, s.id)}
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

              {contextAround(file.parts, clashIndex).after && (
                <div className="mcpr-ctx" style={{ marginTop: 4 }}>
                  {contextAround(file.parts, clashIndex).after}
                </div>
              )}
            </>
          )}
        </div>

        {/* Navigation */}
        <div className="mcpr-b-nav">
          <button
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => i - 1)}
          >
            ← Previous
          </button>
          <span className="mcpr-b-nav-hint">
            {file.path.split('/').pop()}
          </span>
          {stepIndex < steps.length - 1 ? (
            <button
              className="primary"
              onClick={() => setStepIndex((i) => i + 1)}
            >
              Next →
            </button>
          ) : (
            <button className="primary">Merge with choices</button>
          )}
        </div>
      </div>
    </div>
  );
}
