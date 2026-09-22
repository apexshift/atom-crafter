// Variant C — Table list + right-side form pane (simultaneous view)
// Answers: prop list as a compact table with column headers; type as text
// input with autocomplete dropdown; default visible in form pane alongside
// type; rename via icon button in form header; drag handle column.
import React, { useState, useRef } from 'react';
import { COMMON_TYPES } from './model.js';

export const NAME = 'Table + form pane';

function TypeInput({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const matches = COMMON_TYPES.filter((t) => t.startsWith(value) && t !== value);

  return (
    <div className="cpe-type-wrap" ref={ref}>
      <input
        className="cpe-in"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="string"
      />
      {open && matches.length > 0 && (
        <div className="cpe-type-suggestions">
          {matches.map((t) => (
            <button
              key={t}
              className="cpe-type-sug-item"
              onMouseDown={(e) => { e.preventDefault(); onChange(t); setOpen(false); }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function VariantC({ s }) {
  const { props, selected, selectedId, setSelectedId, update, add, remove, moveUp, moveDown, renameState, setRenameState, startRename, confirmRename, cancelRename } = s;

  return (
    <div className="cpe-c-root">
      <div className="cpe-section-head">
        Props
        <button title="Add prop" onClick={add}>+</button>
      </div>

      {/* Table list — top half */}
      <div className="cpe-c-list">
        <div className="cpe-c-col-head">
          <span />
          <span>Name</span>
          <span>Type</span>
          <span style={{ textAlign: 'center' }}>Req</span>
        </div>

        {props.map((prop) => (
          <div
            key={prop.id}
            className={`cpe-c-item${selectedId === prop.id ? ' on' : ''}`}
            onClick={() => setSelectedId(prop.id)}
          >
            <span className="cpe-c-item-drag" title="Drag to reorder">⠿</span>
            <span className="cpe-c-item-name">{prop.name}</span>
            <span className="cpe-c-item-type" title={prop.type}>{prop.type}</span>
            <span className="cpe-c-item-req">{prop.required ? '*' : ''}</span>
          </div>
        ))}

        {props.length === 0 && (
          <div style={{ padding: '16px 12px', textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 11 }}>
            <button style={{ color: 'var(--color-selection-bg)', background: 'transparent', fontSize: 11 }} onClick={add}>+ Add first prop</button>
          </div>
        )}
      </div>

      {/* Form pane — bottom half */}
      {selected ? (
        <div className="cpe-c-form">
          <div className="cpe-c-form-head">
            <strong style={{ flex: 1 }}>{selected.name}</strong>
            <button
              style={{ fontSize: 10.5, color: 'var(--color-text-secondary)', padding: '2px 8px', borderRadius: 4, background: 'var(--color-bg-inset)', flexShrink: 0 }}
              onClick={() => startRename(selected.id)}
              title="Rename across project"
            >
              ↻ Rename in project
            </button>
            <button
              className="cpe-del-btn"
              onClick={() => remove(selected.id)}
              style={{ marginLeft: 2 }}
            >
              ✕
            </button>
          </div>

          {renameState && renameState.propId === selected.id && (
            <div className="cpe-rename-box">
              {renameState.step === 'done' ? (
                <p className="cpe-rename-done"><span>✓</span> Renamed to "{renameState.newName}" across 3 files</p>
              ) : (
                <>
                  <p>Rename <em>"{selected.name}"</em> everywhere this component is used?</p>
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

          <label className="cpe-label">
            Name
            <input
              className="cpe-in"
              value={selected.name}
              onChange={(e) => update(selected.id, { name: e.target.value })}
            />
          </label>

          <label className="cpe-label">
            Type
            <TypeInput
              value={selected.type}
              onChange={(v) => update(selected.id, { type: v })}
            />
          </label>

          <label className="cpe-label">
            Default
            <input
              className="cpe-in"
              value={selected.defaultVal}
              onChange={(e) => update(selected.id, { defaultVal: e.target.value })}
              placeholder="undefined"
            />
          </label>

          <label className="cpe-check-row">
            <input
              type="checkbox"
              checked={selected.required}
              onChange={(e) => update(selected.id, { required: e.target.checked })}
            />
            Required
          </label>

          <label className="cpe-label">
            Description
            <input
              className="cpe-in"
              value={selected.description}
              onChange={(e) => update(selected.id, { description: e.target.value })}
              placeholder="Optional JSDoc description"
            />
          </label>

          <div style={{ display: 'flex', gap: 4, paddingTop: 4, borderTop: '1px solid var(--color-border-default)' }}>
            <button
              style={{ fontSize: 10.5, padding: '3px 8px', borderRadius: 4, background: 'var(--color-bg-inset)', color: 'var(--color-text-secondary)' }}
              onClick={() => moveUp(selected.id)}
              title="Move up"
            >
              ↑ Move up
            </button>
            <button
              style={{ fontSize: 10.5, padding: '3px 8px', borderRadius: 4, background: 'var(--color-bg-inset)', color: 'var(--color-text-secondary)' }}
              onClick={() => moveDown(selected.id)}
              title="Move down"
            >
              ↓ Move down
            </button>
          </div>
        </div>
      ) : (
        <div className="cpe-c-form-none">Select a prop to edit it</div>
      )}
    </div>
  );
}
