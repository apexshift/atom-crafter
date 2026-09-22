// Variant A — Compact rows + expand-below editor
// Answers: prop list as inline rows; type as select dropdown; default in
// expanded form below selected row; drag handle on left; rename via link → confirm.
import React, { Fragment } from 'react';
import { COMMON_TYPES } from './model.js';

export const NAME = 'Compact rows + expand-below editor';

function RenameFlow({ prop, renameState, setRenameState, startRename, confirmRename, cancelRename }) {
  if (!renameState || renameState.propId !== prop.id) {
    return (
      <button className="cpe-rename-trigger" onClick={() => startRename(prop.id)}>
        Rename "{prop.name}" in project…
      </button>
    );
  }
  if (renameState.step === 'done') {
    return (
      <p className="cpe-rename-done"><span>✓</span> Renamed to "{renameState.newName}" in 3 files</p>
    );
  }
  return (
    <div className="cpe-rename-box">
      <p>Rename <em>"{prop.name}"</em> across all files that use this component?</p>
      <input
        className="cpe-in"
        value={renameState.newName}
        onChange={(e) => setRenameState({ ...renameState, newName: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter') confirmRename(); if (e.key === 'Escape') cancelRename(); }}
        autoFocus
      />
      <div className="cpe-rename-actions">
        <button className="cpe-btn-ghost" onClick={cancelRename}>Cancel</button>
        <button className="cpe-btn-primary" onClick={confirmRename}>Rename in project</button>
      </div>
    </div>
  );
}

export default function VariantA({ s }) {
  const { props, selected, selectedId, setSelectedId, update, add, remove, renameState, setRenameState, startRename, confirmRename, cancelRename } = s;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', minHeight: 0 }}>
      <div className="cpe-section-head">
        Props
        <button title="Add prop" onClick={add}>+</button>
      </div>

      <div className="cpe-a-list">
        {props.map((prop) => (
          <Fragment key={prop.id}>
            {/* Row */}
            <div
              className={`cpe-a-row${selectedId === prop.id ? ' on' : ''}`}
              onClick={() => setSelectedId(selectedId === prop.id ? null : prop.id)}
            >
              <span className="cpe-a-drag" title="Drag to reorder">⠿</span>
              <span className="cpe-a-name">{prop.name}</span>
              <span className="cpe-a-type" title={prop.type}>{prop.type}</span>
              <span className="cpe-a-req">{prop.required ? '*' : ''}</span>
            </div>

            {/* Inline editor — expands below selected row */}
            {selectedId === prop.id && (
              <div className="cpe-a-editor">
                <div className="cpe-row">
                  <label className="cpe-label">
                    Name
                    <input
                      className="cpe-in"
                      value={prop.name}
                      onChange={(e) => update(prop.id, { name: e.target.value })}
                    />
                  </label>
                  <label className="cpe-label" style={{ width: 90, flexShrink: 0 }}>
                    Type
                    <div style={{ position: 'relative' }}>
                      <select
                        className="cpe-in"
                        value={COMMON_TYPES.includes(prop.type) ? prop.type : '__custom'}
                        onChange={(e) => {
                          if (e.target.value !== '__custom') update(prop.id, { type: e.target.value });
                        }}
                      >
                        {COMMON_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        <option value="__custom">custom…</option>
                      </select>
                      <span style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--color-text-tertiary)', fontSize: 9 }}>▾</span>
                    </div>
                  </label>
                </div>

                {(!COMMON_TYPES.includes(prop.type)) && (
                  <label className="cpe-label">
                    Custom type
                    <input
                      className="cpe-in"
                      value={prop.type}
                      onChange={(e) => update(prop.id, { type: e.target.value })}
                      placeholder="e.g. 'primary' | 'ghost'"
                    />
                  </label>
                )}

                <div className="cpe-row">
                  <label className="cpe-label">
                    Default
                    <input
                      className="cpe-in"
                      value={prop.defaultVal}
                      onChange={(e) => update(prop.id, { defaultVal: e.target.value })}
                      placeholder="undefined"
                    />
                  </label>
                  <label className="cpe-label" style={{ flexShrink: 0 }}>
                    &nbsp;
                    <label className="cpe-check-row">
                      <input
                        type="checkbox"
                        checked={prop.required}
                        onChange={(e) => update(prop.id, { required: e.target.checked })}
                      />
                      Required
                    </label>
                  </label>
                </div>

                <label className="cpe-label">
                  Description
                  <input
                    className="cpe-in"
                    value={prop.description}
                    onChange={(e) => update(prop.id, { description: e.target.value })}
                    placeholder="Optional JSDoc description"
                  />
                </label>

                <div className="cpe-rename-area" style={{ border: 'none', padding: 0, borderTop: '1px solid var(--color-border-default)', paddingTop: 8 }}>
                  <RenameFlow
                    prop={prop}
                    renameState={renameState}
                    setRenameState={setRenameState}
                    startRename={startRename}
                    confirmRename={confirmRename}
                    cancelRename={cancelRename}
                  />
                </div>

                <div className="cpe-a-editor-foot">
                  <button className="cpe-del-btn" onClick={() => remove(prop.id)}>Delete prop</button>
                </div>
              </div>
            )}
          </Fragment>
        ))}

        {props.length === 0 && (
          <div className="cpe-placeholder">
            No props defined yet.<br />
            <button style={{ marginTop: 8, color: 'var(--color-selection-bg)', background: 'transparent', fontSize: 11 }} onClick={add}>
              + Add first prop
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
