import React, { useRef, useState } from 'react';
import { useBeforePaint, useDomListener } from '../../../framework/index.ts';
import { SearchIcon, FilterIcon } from '../../../primitives/icons/index.ts';
import { setFilter, setSearch, useRowPrototype, type StructureFilter } from './structureRowPrototype.ts';

const TAG_FAMILIES: readonly (readonly string[])[] = [
  ['p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'label', 'strong', 'em', 'small', 'figcaption'],
  ['div', 'section', 'article', 'aside', 'header', 'footer', 'main', 'nav', 'figure', 'address'],
  ['ul', 'ol'],
  ['li', 'dt', 'dd'],
  ['a', 'button'],
];

export function relatedTags(tag: string): readonly string[] {
  const t = tag.toLowerCase();
  return TAG_FAMILIES.find((f) => f.includes(t)) ?? [];
}

function useDismiss(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  useDomListener(() => document, 'mousedown', (e) => {
    if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) onClose();
  });
  useDomListener(() => document, 'keydown', (e) => {
    if (e instanceof KeyboardEvent && e.key === 'Escape') onClose();
  });
}

export function TagPicker({ current, options, onPick, onClose }: {
  current: string;
  options: readonly string[];
  onPick: (tag: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  useDismiss(ref, onClose);
  void options;
  const pool = relatedTags(current);
  const shown = pool.filter((t) => t !== current && t.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div ref={ref} className="proto-tag-picker" role="dialog" aria-label="Change tag" onClick={(e) => e.stopPropagation()}>
      <input
        autoFocus
        className="proto-tag-input"
        placeholder={`Change <${current}> to…`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && shown[0]) onPick(shown[0]);
          if (e.key === 'Escape') onClose();
        }}
      />
      {shown.length === 0 ? <div className="proto-tag-empty">{pool.length ? 'No related tag matches' : `<${current}> has no related tags`}</div> : null}
      <div className="proto-tag-list" role="listbox">
        {shown.map((t) => (
          <button key={t} type="button" role="option" aria-selected={false} className="proto-tag-option" onClick={() => onPick(t)}>
            {t}{t === 'a' ? <span className="proto-muted"> [Link]</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

export type MenuItem =
  | { kind: 'item'; label: string; shortcut?: string; danger?: boolean; disabled?: boolean; run: () => void }
  | { kind: 'move'; left?: () => void; right?: () => void; up?: () => void; down?: () => void }
  | { kind: 'divider' };

export function ElementMenu({ x, y, title, items, onClose }: {
  x: number;
  y: number;
  title: string;
  items: MenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose);
  useBeforePaint(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
  }, [x, y]);
  const run = (fn?: () => void) => () => {
    if (!fn) return;
    fn();
    onClose();
  };
  const arrow = (label: string, fn: (() => void) | undefined, icon: React.ReactNode) => (
    <button type="button" className="proto-move-btn" aria-label={label} title={label} disabled={!fn} onClick={run(fn)}>{icon}</button>
  );
  return (
    <div ref={ref} className="proto-menu" role="menu" aria-label="Element actions" style={{ left: x, top: y }}>
      <div className="proto-menu-title">{title}</div>
      {items.map((it, i) => {
        if (it.kind === 'divider') return <div key={i} className="proto-menu-divider" role="separator" />;
        if (it.kind === 'move') {
          return (
            <div key={i} className="proto-menu-row">
              <span>Move</span>
              <span className="proto-move">
                {arrow('Move out of parent', it.left, '←')}
                {arrow('Move into previous sibling', it.right, '→')}
                {arrow('Move up', it.up, '↑')}
                {arrow('Move down', it.down, '↓')}
              </span>
            </div>
          );
        }
        return (
          <button key={i} type="button" role="menuitem" className={`proto-menu-item ${it.danger ? 'is-danger' : ''}`} disabled={it.disabled} onClick={run(it.run)}>
            <span>{it.label}</span>
            {it.shortcut ? <span className="proto-muted">{it.shortcut}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

const FILTERS: { key: StructureFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'elements', label: 'Elements' },
  { key: 'components', label: 'Components' },
  { key: 'text', label: 'Text' },
  { key: 'hidden', label: 'Hidden' },
  { key: 'labelled', label: 'Labelled' },
];

export function SearchBar() {
  const { search, filter } = useRowPrototype();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, () => setOpen(false));
  return (
    <div className="proto-search" ref={ref}>
      <label className="proto-search-field">
        <SearchIcon size={13} />
        <input
          aria-label="Search structure"
          placeholder="Search structure"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setSearch(''); }}
        />
      </label>
      <button type="button" className={`proto-filter-btn ${filter !== 'all' ? 'is-on' : ''}`} aria-label="Filter structure" title="Filter" onClick={() => setOpen((o) => !o)}>
        <FilterIcon size={13} />
      </button>
      {open ? (
        <div className="proto-filter-menu" role="menu" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" role="menuitemradio" aria-checked={filter === f.key} className={`proto-menu-item ${filter === f.key ? 'is-checked' : ''}`} onClick={() => { setFilter(f.key); setOpen(false); }}>
              <span>{f.label}</span>
              {filter === f.key ? <span>✓</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
