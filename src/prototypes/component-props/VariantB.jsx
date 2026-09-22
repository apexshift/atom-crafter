// Variant B — Card rows + bottom inspector sheet
// Answers: prop list as cards with type badge + default preview visible;
// type as inline badge (click card to inspect); whole-row drag affordance;
// rename in the inspector with dedicated button (not a link).
import React from 'react';
import { COMMON_TYPES } from './model.js';

export const NAME = 'Cards + bottom inspector';

function Inspector({ prop, update, remove, renameState, setRenameState, startRename, confirmRename, cancelRename }) {
  if (!prop) {
    return <div className="cpe-b-none">Select a prop to inspect it</div>;
  }

  return (
    <div className="cpe-b-inspector">
      <div className="cpe-b-inspector-head">
        <strong>{prop.name}</strong>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <button
            style={{ fontSize: 10.5, color: 'var(--color-text-secondary)', padding: '2px 8px', borderRadius: 4, background: 'var(--color-bg-inset)' }}
            onClick={() => startRename(prop.id)}
            title="Rename this prop across all files that use this component"
          >
            ↻ Rename
          </button>
          <button
            className="cpe-del-btn"
            onClick={() => remove(prop.id)}
            title="Delete prop"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="cpe-b-inspector-body">
        {renameState && renameState.propId === prop.id && (
          <div className="cpe-rename-box">
            {renameState.step === 'done' ? (
              <p className="cpe-rename-done"><span>✓</span> Renamed to "{renameState.newName}" in 3 files</p>
            ) : (
              <>
                <p>Rename <em>"{prop.name}"</em> in all files that reference this component?</p>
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
              </>
            )}
          </div>
        )}

        <div className="cpe-row">
          <label className="cpe-label">
            Name
            <input
              className="cpe-in"
              value={prop.name}
              onChange={(e) => update(prop.id, { name: e.target.value })}
            />
          </label>
        </div>

        <div className="cpe-row">
          <label className="cpe-label">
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
          <label className="cpe-label">
            Default
            <input
              className="cpe-in"
              value={prop.defaultVal}
              onChange={(e) => update(prop.id, { defaultVal: e.target.value })}
              placeholder="undefined"
            />
          </label>
        </div>

        {!COMMON_TYPES.includes(prop.type) && (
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

        <label className="cpe-check-row">
          <input
            type="checkbox"
            checked={prop.required}
            onChange={(e) => update(prop.id, { required: e.target.checked })}
          />
          Required
        </label>

        <label className="cpe-label">
          Description
          <input
            className="cpe-in"
            value={prop.description}
            onChange={(e) => update(prop.id, { description: e.target.value })}
            placeholder="Optional JSDoc description"
          />
        </label>
      </div>
    </div>
  );
}

export default function VariantB({ s }) {
  const { props, selected, selectedId, setSelectedId, update, add, remove, renameState, setRenameState, startRename, confirmRename, cancelRename } = s;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', minHeight: 0 }}>
      <div className="cpe-section-head">
        Props
        <button title="Add prop" onClick={add}>+</button>
      </div>

      {/* Card list — scrollable, shrinks to make room for inspector */}
      <div className="cpe-b-list">
        {props.map((prop) => (
          <div
            key={prop.id}
            className={`cpe-b-card${selectedId === prop.id ? ' on' : ''}`}
            onClick={() => setSelectedId(selectedId === prop.id ? null : prop.id)}
          >
            <span className="cpe-b-card-drag" title="Drag to reorder">⠿</span>
            <span className="cpe-b-card-name">{prop.name}</span>
            <div className="cpe-b-card-meta">
              {prop.defaultVal && (
                <span className="cpe-b-default-preview" title={`Default: ${prop.defaultVal}`}>{prop.defaultVal}</span>
              )}
              <span className="cpe-b-type-badge" title={prop.type}>{prop.type}</span>
              {prop.required && <span className="cpe-b-req-dot" title="Required" />}
            </div>
          </div>
        ))}

        {props.length === 0 && (
          <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 11 }}>
            No props defined.<br />
            <button style={{ marginTop: 8, color: 'var(--color-selection-bg)', background: 'transparent', fontSize: 11 }} onClick={add}>
              + Add first prop
            </button>
          </div>
        )}
      </div>

      {/* Inspector sheet — pinned to bottom */}
      <Inspector
        prop={selected}
        update={update}
        remove={remove}
        renameState={renameState}
        setRenameState={setRenameState}
        startRename={startRename}
        confirmRename={confirmRename}
        cancelRename={cancelRename}
      />
    </div>
  );
}
