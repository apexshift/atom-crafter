import React, { useState } from 'react';
import ColorSwatch from '../style-panel/components/ColorSwatch.tsx';
import { DragIcon, PlusIcon, TrashIcon } from '../ui/Icons.jsx';
import '../style-panel/tokens.css';
import '../style-panel/utilities.css';

// The Colors tab body: one row per colour token, edited in place.
// Settings stay in the panel; this only reports the next colours array.

const CATEGORIES = ['Brand', 'Background', 'Text', 'Base', 'Neutral', 'Status'];

function patchToken(colors, index, patch) {
  return colors.map((t, at) => (at === index ? { ...t, ...patch } : t));
}

function clampCount(raw) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(12, n));
}

function Toggle({ label, pressed, onToggle }) {
  return (
    <button
      type="button"
      className={`framework-color-toggle ${pressed ? 'on' : ''}`}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onToggle}
    >
      {label}
    </button>
  );
}

function CountInput({ label, value, onChange }) {
  return (
    <input
      type="number"
      className="framework-color-count"
      aria-label={label}
      min={1}
      max={12}
      value={value}
      onChange={(e) => {
        const next = clampCount(e.target.value);
        if (next != null) onChange(next);
      }}
    />
  );
}

function reorder(list, from, to) {
  if (from === to || from == null || to == null) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export default function FrameworkColorsTab({ colors, onChange }) {
  const list = colors || [];
  const [dragFrom, setDragFrom] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const slugCounts = new Map();
  for (const token of list) {
    const slug = token.slug ?? '';
    if (!slug) continue;
    slugCounts.set(slug, (slugCounts.get(slug) ?? 0) + 1);
  }
  return (
    <div className="framework-colors">
      {list.length === 0 ? (
        <p className="framework-colors-empty">No colour tokens yet.</p>
      ) : null}
      {list.map((token, i) => (
        <div
          key={i}
          className={`framework-color-row ${dragFrom === i ? 'is-dragging' : ''} ${dragOver === i ? 'is-drop-target' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(i);
          }}
          onDragLeave={() => setDragOver((at) => (at === i ? null : at))}
          onDrop={(e) => {
            e.preventDefault();
            if (dragFrom != null) onChange(reorder(list, dragFrom, i));
            setDragFrom(null);
            setDragOver(null);
          }}
        >
          <span
            className="framework-color-grip"
            draggable
            aria-label="Drag to reorder"
            onDragStart={(e) => {
              setDragFrom(i);
              e.dataTransfer.effectAllowed = 'move';
              try { e.dataTransfer.setData('text/plain', String(i)); } catch { /* Firefox needs a payload */ }
            }}
            onDragEnd={() => {
              setDragFrom(null);
              setDragOver(null);
            }}
          >
            <DragIcon size={12} />
          </span>
          <div className="framework-color-body">
            <div className="framework-color-head">
              <ColorSwatch
                value={token.value || ''}
                ariaLabel={`Colour for ${token.slug || 'token'}`}
                onChange={(color) => onChange(patchToken(list, i, { value: color }))}
              />
              <input
                className="framework-color-slug"
                aria-label={`Slug for ${token.slug || 'token'}`}
                value={token.slug ?? ''}
                placeholder="primary"
                spellCheck={false}
                onChange={(e) => onChange(patchToken(list, i, { slug: e.target.value }))}
              />
              <button
                type="button"
                className="ghost framework-color-remove"
                aria-label={`Delete ${token.slug || 'token'}`}
                onClick={() => onChange(list.filter((_, at) => at !== i))}
              >
                <TrashIcon size={12} />
              </button>
            </div>
            <input
              className="framework-color-category"
              aria-label={`Category for ${token.slug || 'token'}`}
              value={token.category ?? ''}
              placeholder="Brand"
              list="framework-color-categories"
              spellCheck={false}
              onChange={(e) => onChange(patchToken(list, i, { category: e.target.value }))}
            />
            <div className="framework-color-flags">
              <Toggle
                label="Shades"
                pressed={!!token.shadeCount}
                onToggle={() =>
                  onChange(patchToken(list, i, { shadeCount: token.shadeCount ? undefined : 3 }))
                }
              />
              {token.shadeCount ? (
                <CountInput
                  label="Shade count"
                  value={token.shadeCount}
                  onChange={(n) => onChange(patchToken(list, i, { shadeCount: n }))}
                />
              ) : null}
              <Toggle
                label="Tints"
                pressed={!!token.tintCount}
                onToggle={() =>
                  onChange(patchToken(list, i, { tintCount: token.tintCount ? undefined : 3 }))
                }
              />
              {token.tintCount ? (
                <CountInput
                  label="Tint count"
                  value={token.tintCount}
                  onChange={(n) => onChange(patchToken(list, i, { tintCount: n }))}
                />
              ) : null}
              <Toggle
                label="Transparent steps"
                pressed={!!token.generateTransparent}
                onToggle={() =>
                  onChange(patchToken(list, i, { generateTransparent: !token.generateTransparent }))
                }
              />
            </div>
            {token.slug && (slugCounts.get(token.slug) ?? 0) > 1 ? (
              <p className="framework-color-dup">Duplicate slug — CSS will use a unique name.</p>
            ) : null}
          </div>
        </div>
      ))}
      <datalist id="framework-color-categories">
        {CATEGORIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <button
        type="button"
        className="framework-color-add"
        onClick={() => onChange([...list, { slug: 'color', value: '#000000' }])}
      >
        <PlusIcon size={12} />
        Add token
      </button>
    </div>
  );
}
