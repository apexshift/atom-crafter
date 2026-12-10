import React, { useState, type ChangeEvent, type DragEvent, type ReactElement } from 'react';
import { colorRamp } from '../../primitives/tokens/framework-engine.ts';
import type { FrameworkColorToken } from '../../../shared/frameworkSettings';
import Tooltip from '../../primitives/ui/Tooltip.tsx';
import SectionBlock from '../../primitives/ui/SectionBlock.tsx';
import { ChevronDownIcon, ChevronUpIcon, CopyIcon, PlusIcon, TrashIcon } from '../../primitives/icons/index.ts';

export type FrameworkColorSwatch = React.ComponentType<{
  value: string;
  onChange: (color: string, live: boolean) => void;
  ariaLabel?: string;
}>;

// Color groups laid out after Core Framework's Color System: a heading per
// category, compact rows (swatch, --slug, value, chevron), extras behind the
// chevron, and + under the last colour in the group.

const UNGROUPED = 'Ungrouped';

function patchToken(
  colors: FrameworkColorToken[],
  index: number,
  patch: Partial<FrameworkColorToken>
): FrameworkColorToken[] {
  return colors.map((t, at) => (at === index ? { ...t, ...patch } : t));
}

function clampCount(raw: string): number | null {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(12, n));
}

function reorder(
  list: FrameworkColorToken[],
  from: number | null | undefined,
  to: number | null | undefined
): FrameworkColorToken[] {
  if (from === to || from == null || to == null) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

function groupName(token: FrameworkColorToken): string {
  return (token.category || '').trim() || UNGROUPED;
}

type GroupedItem = { token: FrameworkColorToken; index: number };
type ColorGroup = { name: string; items: GroupedItem[] };

function grouped(list: FrameworkColorToken[], extraGroups: string[]): ColorGroup[] {
  const order: string[] = [];
  const buckets = new Map<string, GroupedItem[]>();
  const add = (name: string) => {
    if (!buckets.has(name)) {
      buckets.set(name, []);
      order.push(name);
    }
  };
  list.forEach((token, index) => {
    const name = groupName(token);
    add(name);
    const bucket = buckets.get(name);
    if (bucket) bucket.push({ token, index });
  });
  for (const extra of extraGroups) add(extra);
  return order.map((name) => ({ name, items: buckets.get(name) || [] }));
}

interface CheckProps {
  label: string;
  caption: string;
  on: boolean;
  onToggle: () => void;
}

function Check({ label, caption, on, onToggle }: CheckProps) {
  return (
    <label className="framework-color-check">
      <input type="checkbox" aria-label={label} checked={on} onChange={onToggle} />
      <span>{caption}</span>
    </label>
  );
}

interface IconTipProps {
  label: string;
  children: ReactElement;
}

function IconTip({ label, children }: IconTipProps) {
  return (
    <Tooltip
      side="top"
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

interface RampProps {
  colors: string[];
  names: string[];
}

function Ramp({ colors, names }: RampProps) {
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

interface ColorRowProps {
  token: FrameworkColorToken;
  index: number;
  list: FrameworkColorToken[];
  onChange: (next: FrameworkColorToken[]) => void;
  slugCounts: Map<string, number>;
  dragFrom: number | null;
  setDragFrom: (index: number | null) => void;
  setDragOver: (updater: number | null | ((at: number | null) => number | null)) => void;
  dragOver: number | null;
  ColorSwatch: FrameworkColorSwatch;
}

function ColorRow({
  token,
  index,
  list,
  onChange,
  slugCounts,
  dragFrom,
  setDragFrom,
  setDragOver,
  dragOver,
  ColorSwatch,
}: ColorRowProps) {
  const hasExtras = !!(token.shadeCount || token.tintCount || token.generateTransparent);
  const [open, setOpen] = useState(hasExtras);
  const ramp = colorRamp(token);
  const slug = token.slug || 'token';

  return (
    <div
      className={`framework-color-row ${dragFrom === index ? 'is-dragging' : ''} ${dragOver === index ? 'is-drop-target' : ''} ${open ? 'is-open' : ''}`}
      onDragOver={(e: DragEvent) => {
        e.preventDefault();
        setDragOver(index);
      }}
      onDragLeave={() => setDragOver((at) => (at === index ? null : at))}
      onDrop={(e: DragEvent) => {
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
          onDragStart={(e: DragEvent) => {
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
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                onChange(patchToken(list, index, { slug: e.target.value }))
              }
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
            onChange={(e: ChangeEvent<HTMLInputElement>) =>
              onChange(patchToken(list, index, { value: e.target.value }))
            }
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
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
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
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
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

export interface FrameworkColorsTabProps {
  colors: FrameworkColorToken[] | null | undefined;
  onChange: (next: FrameworkColorToken[]) => void;
  ColorSwatch: FrameworkColorSwatch;
}

export default function FrameworkColorsTab({ colors, onChange, ColorSwatch }: FrameworkColorsTabProps) {
  const list = colors || [];
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [extraGroups, setExtraGroups] = useState<string[]>([]);
  const [newGroup, setNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const slugCounts = new Map<string, number>();
  for (const token of list) {
    const slug = token.slug ?? '';
    if (!slug) continue;
    slugCounts.set(slug, (slugCounts.get(slug) ?? 0) + 1);
  }
  const groups = grouped(
    list,
    list.length === 0 && extraGroups.length === 0 ? [UNGROUPED] : extraGroups
  );

  const renameGroup = (from: string, to: string) => {
    if (to === from) return;
    onChange(list.map((t) => (groupName(t) === from ? { ...t, category: to === UNGROUPED ? '' : to } : t)));
    setExtraGroups((gs) => gs.map((g) => (g === from ? to : g)));
  };

  const deleteGroup = (name: string) => {
    onChange(list.filter((t) => groupName(t) !== name));
    setExtraGroups((gs) => gs.filter((g) => g !== name));
  };

  const addToGroup = (name: string) => {
    onChange([...list, { slug: 'color', value: '#000000', category: name === UNGROUPED ? '' : name }]); // token-lint: user-data
  };

  return (
    <div className="framework-colors">
      {groups.map((group) => (
        <SectionBlock
          key={group.name}
          defaultOpen={groups.length === 1}
          label={group.name}
          onRename={(name) => renameGroup(group.name, name)}
          renameAriaLabel={`Category ${group.name}`}
          headerAction={
            <IconTip label="Delete group">
              <button
                type="button"
                className="titlebar-btn"
                aria-label={`Delete group ${group.name}`}
                onClick={() => deleteGroup(group.name)}
              >
                <TrashIcon size={14} />
              </button>
            </IconTip>
          }
        >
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
              ColorSwatch={ColorSwatch}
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
        </SectionBlock>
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
            onChange={(e: ChangeEvent<HTMLInputElement>) => setNewGroupName(e.target.value)}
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
