import React, { useState } from 'react';
import ColorSwatch from '../style-panel/components/ColorSwatch.tsx';
import { colorRamp } from '../framework-engine.ts';
import MoreMenu from '../ui/MoreMenu.jsx';
import Tooltip from '../shortcuts/Tooltip.tsx';
import { ChevronDownIcon, ChevronUpIcon, CopyIcon, PlusIcon, TrashIcon } from '../ui/Icons.jsx';
import '../style-panel/tokens.css';
import '../style-panel/utilities.css';

// Color groups laid out after Core Framework's Color System: a heading per
// category, compact rows (swatch, --slug, value, chevron), extras behind the
// chevron, and + under the last colour in the group.

const UNGROUPED = 'Ungrouped';

function patchToken(colors, index, patch) {
  return colors.map((t, at) => (at === index ? { ...t, ...patch } : t));
}

function clampCount(raw) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(12, n));
}

function reorder(list, from, to) {
  if (from === to || from == null || to == null) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

function groupName(token) {
  return (token.category || '').trim() || UNGROUPED;
}

function grouped(list, extraGroups) {
  const order = [];
  const buckets = new Map();
  const add = (name) => {
    if (!buckets.has(name)) {
      buckets.set(name, []);
      order.push(name);
    }
  };
  list.forEach((token, index) => {
    const name = groupName(token);
    add(name);
    buckets.get(name).push({ token, index });
  });
  for (const extra of extraGroups) add(extra);
  return order.map((name) => ({ name, items: buckets.get(name) || [] }));
}

function Check({ label, caption, on, onToggle }) {
  return (
    <label className="framework-color-check">
      <input type="checkbox" aria-label={label} checked={on} onChange={onToggle} />
      <span>{caption}</span>
    </label>
  );
}

function IconTip({ label, children }) {
  return (
    <Tooltip
      placement="top"
      content={
        <div className="s-tooltip-body">
          <div className="s-tooltip-row">
            <span className="s-tooltip-label">{label}</span>
          </div>
        </div>
      }
    >
      {children}
    </Tooltip>
  );
}

function Ramp({ colors, names }) {
  if (!colors.length) return null;
  return (
    <div className="framework-color-ramp">
      {colors.map((c, i) => (
        <span
          key={i}
          className="framework-color-ramp-swatch"
          style={{ background: c }}
          title={names[i]}
        />
      ))}
    </div>
  );
}

function ColorRow({ token, index, list, onChange, slugCounts, dragFrom, setDragFrom, setDragOver, dragOver }) {
  const hasExtras = !!(token.shadeCount || token.tintCount || token.generateTransparent);
  const [open, setOpen] = useState(hasExtras);
  const ramp = colorRamp(token);
  const slug = token.slug || 'token';

  return (
    <div
      className={`framework-color-row ${dragFrom === index ? 'is-dragging' : ''} ${dragOver === index ? 'is-drop-target' : ''} ${open ? 'is-open' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(index);
      }}
      onDragLeave={() => setDragOver((at) => (at === index ? null : at))}
      onDrop={(e) => {
        e.preventDefault();
        if (dragFrom != null) {
          let next = reorder(list, dragFrom, index);
          const movedAt = dragFrom < index ? index - 1 : index;
          const targetCat = groupName(list[index]);
          if (groupName(list[dragFrom]) !== targetCat) {
            next = patchToken(next, movedAt, { category: list[index].category || '' });
          }
          onChange(next);
        }
        setDragFrom(null);
        setDragOver(null);
      }}
    >
      <div className="framework-color-main">
        <span
          className="framework-color-grip"
          draggable
          aria-label="Drag to reorder"
          onDragStart={(e) => {
            setDragFrom(index);
            e.dataTransfer.effectAllowed = 'move';
            try { e.dataTransfer.setData('text/plain', String(index)); } catch { /* Firefox needs a payload */ }
          }}
          onDragEnd={() => {
            setDragFrom(null);
            setDragOver(null);
          }}
        >
          <ColorSwatch
            value={token.value || ''}
            ariaLabel={`Colour for ${slug}`}
            onChange={(color) => onChange(patchToken(list, index, { value: color }))}
          />
        </span>
        <div className="framework-color-fields">
          <div className="framework-color-slug-wrap">
            <span className="framework-color-prefix">--</span>
            <input
              className="framework-color-slug"
              aria-label={`Slug for ${slug}`}
              value={token.slug ?? ''}
              placeholder="primary"
              spellCheck={false}
              onChange={(e) => onChange(patchToken(list, index, { slug: e.target.value }))}
            />
            <button
              type="button"
              className="ghost framework-color-copy"
              aria-label={`Copy var(--${slug})`}
              onClick={() => {
                if (typeof navigator === 'undefined' || !navigator.clipboard) return;
                void navigator.clipboard.writeText(`var(--${token.slug || ''})`).catch(() => {});
              }}
            >
              <CopyIcon size={11} />
            </button>
          </div>
          <input
            className="framework-color-value"
            aria-label={`Value for ${slug}`}
            value={token.value ?? ''}
            spellCheck={false}
            onChange={(e) => onChange(patchToken(list, index, { value: e.target.value }))}
          />
        </div>
        <button
          type="button"
          className="framework-color-expand"
          aria-label={`Extra options for ${slug}`}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronDownIcon size={12} />
        </button>
      </div>
      {open && (
        <div className="framework-color-extras">
          <div className="framework-color-extra">
            <Check
              label="Transparent steps"
              caption="Generate transparent variants"
              on={!!token.generateTransparent}
              onToggle={() =>
                onChange(patchToken(list, index, { generateTransparent: !token.generateTransparent }))
              }
            />
          </div>
          {token.generateTransparent ? (
            <Ramp
              colors={ramp.transparents}
              names={ramp.transparents.map((_, i) => `--${slug}-${(i + 1) * 10}`)}
            />
          ) : null}
          <div className="framework-color-extra">
            <Check
              label="Shades"
              caption="Generate shades"
              on={!!token.shadeCount}
              onToggle={() =>
                onChange(patchToken(list, index, { shadeCount: token.shadeCount ? undefined : 3 }))
              }
            />
            {token.shadeCount ? (
              <input
                type="number"
                className="framework-color-count"
                aria-label="Shade count"
                min={1}
                max={12}
                value={token.shadeCount}
                onChange={(e) => {
                  const next = clampCount(e.target.value);
                  if (next != null) onChange(patchToken(list, index, { shadeCount: next }));
                }}
              />
            ) : null}
          </div>
          {token.shadeCount ? (
            <Ramp
              colors={ramp.shades}
              names={ramp.shades.map((_, i) => `--${slug}-d-${i + 1}`)}
            />
          ) : null}
          <div className="framework-color-extra">
            <Check
              label="Tints"
              caption="Generate tints"
              on={!!token.tintCount}
              onToggle={() =>
                onChange(patchToken(list, index, { tintCount: token.tintCount ? undefined : 3 }))
              }
            />
            {token.tintCount ? (
              <input
                type="number"
                className="framework-color-count"
                aria-label="Tint count"
                min={1}
                max={12}
                value={token.tintCount}
                onChange={(e) => {
                  const next = clampCount(e.target.value);
                  if (next != null) onChange(patchToken(list, index, { tintCount: next }));
                }}
              />
            ) : null}
          </div>
          {token.tintCount ? (
            <Ramp
              colors={ramp.tints}
              names={ramp.tints.map((_, i) => `--${slug}-l-${i + 1}`)}
            />
          ) : null}
        </div>
      )}
      {token.slug && (slugCounts.get(token.slug) ?? 0) > 1 ? (
        <p className="framework-color-dup">Duplicate slug — CSS will use a unique name.</p>
      ) : null}
      {open ? (
        <div className="framework-color-row-footer">
          <div className="framework-color-row-footer-group">
            <IconTip label="Move up">
              <button
                type="button"
                className="titlebar-btn"
                aria-label="Move up"
                disabled={index === 0}
                onClick={() => onChange(reorder(list, index, index - 1))}
              >
                <ChevronUpIcon size={14} />
              </button>
            </IconTip>
            <IconTip label="Move down">
              <button
                type="button"
                className="titlebar-btn"
                aria-label="Move down"
                disabled={index === list.length - 1}
                onClick={() => onChange(reorder(list, index, index + 1))}
              >
                <ChevronDownIcon size={14} />
              </button>
            </IconTip>
            <IconTip label="Duplicate">
              <button
                type="button"
                className="titlebar-btn"
                aria-label="Duplicate"
                onClick={() => {
                  const copy = { ...token, slug: token.slug ? `${token.slug}-copy` : 'color' };
                  const next = [...list];
                  next.splice(index + 1, 0, copy);
                  onChange(next);
                }}
              >
                <CopyIcon size={14} />
              </button>
            </IconTip>
          </div>
          <IconTip label="Delete">
            <button
              type="button"
              className="titlebar-btn framework-color-row-delete"
              aria-label={`Delete ${slug}`}
              onClick={() => onChange(list.filter((_, at) => at !== index))}
            >
              <TrashIcon size={14} />
            </button>
          </IconTip>
        </div>
      ) : null}
    </div>
  );
}

export default function FrameworkColorsTab({ colors, onChange }) {
  const list = colors || [];
  const [dragFrom, setDragFrom] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [extraGroups, setExtraGroups] = useState([]);
  const [newGroup, setNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const slugCounts = new Map();
  for (const token of list) {
    const slug = token.slug ?? '';
    if (!slug) continue;
    slugCounts.set(slug, (slugCounts.get(slug) ?? 0) + 1);
  }
  const groups = grouped(
    list,
    list.length === 0 && extraGroups.length === 0 ? [UNGROUPED] : extraGroups
  );

  const renameGroup = (from, to) => {
    const name = to.trim();
    if (!name || name === from) return;
    onChange(list.map((t) => (groupName(t) === from ? { ...t, category: name === UNGROUPED ? '' : name } : t)));
    setExtraGroups((gs) => gs.map((g) => (g === from ? name : g)).filter((g) => g !== from || name === from));
  };

  const addToGroup = (name) => {
    onChange([...list, { slug: 'color', value: '#000000', category: name === UNGROUPED ? '' : name }]);
  };

  return (
    <div className="framework-colors">
      {groups.map((group) => (
        <section key={group.name} className="framework-color-group">
          <div className="framework-color-group-head">
            <input
              className="framework-color-group-title"
              aria-label={`Category ${group.name}`}
              value={group.name}
              spellCheck={false}
              onChange={(e) => renameGroup(group.name, e.target.value)}
            />
            <MoreMenu
              title={`Options for ${group.name}`}
              items={[
                {
                  label: 'Delete group',
                  danger: true,
                  onSelect: () => {
                    onChange(list.filter((t) => groupName(t) !== group.name));
                    setExtraGroups((gs) => gs.filter((g) => g !== group.name));
                  },
                },
              ]}
            />
          </div>
          {group.items.map(({ token, index }) => (
            <ColorRow
              key={index}
              token={token}
              index={index}
              list={list}
              onChange={onChange}
              slugCounts={slugCounts}
              dragFrom={dragFrom}
              setDragFrom={setDragFrom}
              setDragOver={setDragOver}
              dragOver={dragOver}
            />
          ))}
          <button
            type="button"
            className="framework-color-add"
            aria-label="Add color"
            onClick={() => addToGroup(group.name)}
          >
            <PlusIcon size={12} />
          </button>
        </section>
      ))}
      {newGroup ? (
        <form
          className="framework-color-new-group"
          onSubmit={(e) => {
            e.preventDefault();
            const name = newGroupName.trim();
            if (name) setExtraGroups((gs) => (gs.includes(name) ? gs : [...gs, name]));
            setNewGroupName('');
            setNewGroup(false);
          }}
        >
          <input
            className="framework-color-group-title"
            aria-label="New group name"
            value={newGroupName}
            placeholder="Group name"
            autoFocus
            spellCheck={false}
            onChange={(e) => setNewGroupName(e.target.value)}
          />
        </form>
      ) : (
        <button type="button" className="framework-color-create-group" onClick={() => setNewGroup(true)}>
          Create a color group
        </button>
      )}
    </div>
  );
}
