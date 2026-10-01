// Variant E — Prop definitions folded into the Settings tab (no third tab).
// Settings is context-sensitive: in component-editing mode it shows prop
// definitions; in usage/page mode it shows instance prop values.
// A toggle at the top lets you switch between the two contexts in the prototype.
import React, { useState, useRef } from 'react';
import { COMMON_TYPES } from './model.js';
import {
  PlusIcon,
  PencilIcon,
  TrashIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DragIcon,
  ElementComponentIcon,
} from '../../icons/index.ts';

export const NAME = 'Props folded into Settings';

// Simulates the two contexts Settings can find itself in.
const CONTEXTS = [
  { id: 'component', label: 'Props', sublabel: 'Button.astro', desc: 'Define the props this component accepts — name, type, default, and whether they\'re required.' },
  { id: 'usage', label: 'Content', sublabel: '<Button title="Hello" />', desc: 'Set the values passed to this component on the current page.' },
];

function TypeInput({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const matches = COMMON_TYPES.filter((t) => t.startsWith(value) && t !== value);

  return (
    <div className="cpe-type-wrap">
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

function ContextBanner({ ctx, onSwitch }) {
  return (
    <div className="cpe-e-banner">
      <div className="cpe-e-banner-left">
        <span className={`cpe-e-banner-dot ${ctx.id}`} />
        <span className="cpe-e-banner-sublabel">{ctx.sublabel}</span>
      </div>
      <div className="cpe-e-toggle">
        {CONTEXTS.map((c) => (
          <button
            key={c.id}
            className={`cpe-e-toggle-btn${ctx.id === c.id ? ' on' : ''}`}
            onClick={() => ctx.id !== c.id && onSwitch()}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function UsagePlaceholder() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <div style={{ overflow: 'hidden auto', display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
      {/* Component title — matches .props-title exactly */}
      <div className="props-title">
        <ElementComponentIcon size={16} className="props-title-icon" />
        Button
      </div>

      <div className="panel__body__view" style={{ padding: 0 }}>
        {/* title prop — string text input */}
        <div className="props-field">
          <label>
            <span className="prop-label set">title</span>
            <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--color-text-tertiary)', fontWeight: 400 }}>string</span>
          </label>
          <input defaultValue="Get started" style={{ width: '100%' }} />
        </div>

        {/* variant prop — select */}
        <div className="props-field">
          <label>
            <span className="prop-label set">variant</span>
            <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--color-text-tertiary)', fontWeight: 400 }}>'primary' | 'ghost'</span>
          </label>
          <div style={{ position: 'relative' }}>
            <select defaultValue="primary" style={{ width: '100%', appearance: 'none' }}>
              <option value="primary">primary</option>
              <option value="ghost">ghost</option>
            </select>
            <span style={{ position: 'absolute', right: 7, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--color-text-tertiary)', fontSize: 9 }}>▾</span>
          </div>
        </div>

        {/* count prop — number */}
        <div className="props-field">
          <label>
            <span className="prop-label">count</span>
            <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--color-text-tertiary)', fontWeight: 400 }}>number</span>
          </label>
          <input type="number" defaultValue="0" style={{ width: '100%' }} />
        </div>

        {/* disabled prop — boolean toggle */}
        <div className="props-field">
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 0 }}>
            <span className="prop-label">disabled</span>
            <input type="checkbox" style={{ accentColor: 'var(--color-selection-bg)', width: 'auto' }} />
          </label>
        </div>

        {/* items prop — string[] */}
        <div className="props-field">
          <label>
            <span className="prop-label">items</span>
            <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--color-text-tertiary)', fontWeight: 400 }}>string[]</span>
          </label>
          <input placeholder="Add item…" style={{ width: '100%' }} />
        </div>

        {/* Settings collapsible group — class, comment */}
        <div className={`props-group${settingsOpen ? ' open' : ''}`}>
          <button
            type="button"
            className="props-group-head"
            onClick={() => setSettingsOpen((v) => !v)}
          >
            <span className="props-group-name">Settings</span>
            {!settingsOpen && (
              <span className="props-group-count">1</span>
            )}
            <ChevronRightIcon size={11} className="props-group-chevron" />
          </button>
        </div>

        {settingsOpen && (
          <>
            <div className="props-field">
              <label>
                <span className="prop-label set">class</span>
              </label>
              <input defaultValue="btn-primary" style={{ width: '100%' }} />
            </div>
            <div className="props-field">
              <label>
                <span className="prop-label">Comment</span>
              </label>
              <textarea rows={2} placeholder="Add a note above this element…" style={{ width: '100%', resize: 'none' }} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function VariantE({ s }) {
  const {
    props, selected, selectedId, setSelectedId,
    update, add, remove, moveUp, moveDown,
    renameState, setRenameState, startRename, confirmRename, cancelRename,
  } = s;

  const [ctxIdx, setCtxIdx] = useState(0);
  const ctx = CONTEXTS[ctxIdx];
  const switchCtx = () => setCtxIdx((i) => (i + 1) % CONTEXTS.length);

  return (
    <div className="cpe-c-root">
      <ContextBanner ctx={ctx} onSwitch={switchCtx} />
      <div className="cpe-e-desc">
        <span className="cpe-e-desc-icon">ℹ</span>
        <span>{ctx.desc}</span>
      </div>

      {ctx.id === 'usage' ? (
        <UsagePlaceholder />
      ) : (
        <>
          {/* Table list */}
          <div className="cpe-section-head" style={{ borderTop: '1px solid var(--color-border-default)' }}>
            Props
            <button className="cpe-icon-btn" title="Add prop" onClick={add}>
              <PlusIcon size={12} />
            </button>
          </div>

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
                <span className="cpe-c-item-drag" title="Drag to reorder">
                  <DragIcon size={10} />
                </span>
                <span className="cpe-c-item-name">{prop.name}</span>
                <span className="cpe-c-item-type" title={prop.type}>{prop.type}</span>
                <span className="cpe-c-item-req">{prop.required ? '*' : ''}</span>
              </div>
            ))}

            {props.length === 0 && (
              <div style={{ padding: '16px 12px', textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 11 }}>
                <button style={{ color: 'var(--color-selection-bg)', background: 'transparent', fontSize: 11 }} onClick={add}>
                  + Add first prop
                </button>
              </div>
            )}
          </div>

          {/* Form pane */}
          {selected ? (
            <div className="cpe-c-form">
              <div className="cpe-c-form-head">
                <strong style={{ flex: 1 }}>{selected.name}</strong>
                <button className="cpe-icon-btn" title="Rename across project" onClick={() => startRename(selected.id)}>
                  <PencilIcon size={12} />
                </button>
                <button className="cpe-icon-btn cpe-icon-btn--danger" title="Delete prop" onClick={() => remove(selected.id)}>
                  <TrashIcon size={12} />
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
                <input className="cpe-in" value={selected.name} onChange={(e) => update(selected.id, { name: e.target.value })} />
              </label>

              <label className="cpe-label">
                Type
                <TypeInput value={selected.type} onChange={(v) => update(selected.id, { type: v })} />
              </label>

              <label className="cpe-label">
                Default
                <input className="cpe-in" value={selected.defaultVal} onChange={(e) => update(selected.id, { defaultVal: e.target.value })} placeholder="undefined" />
              </label>

              <label className="cpe-check-row">
                <input type="checkbox" checked={selected.required} onChange={(e) => update(selected.id, { required: e.target.checked })} />
                Required
              </label>

              <label className="cpe-label">
                Description
                <input className="cpe-in" value={selected.description} onChange={(e) => update(selected.id, { description: e.target.value })} placeholder="Optional JSDoc description" />
              </label>

              <div style={{ display: 'flex', gap: 4, paddingTop: 4, borderTop: '1px solid var(--color-border-default)' }}>
                <button className="cpe-icon-btn" title="Move up" onClick={() => moveUp(selected.id)}>
                  <ChevronUpIcon size={12} />
                </button>
                <button className="cpe-icon-btn" title="Move down" onClick={() => moveDown(selected.id)}>
                  <ChevronDownIcon size={12} />
                </button>
              </div>
            </div>
          ) : (
            <div className="cpe-c-form-none">Select a prop to edit it</div>
          )}
        </>
      )}
    </div>
  );
}
