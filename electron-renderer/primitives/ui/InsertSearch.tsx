import React, { useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { HTML_TAGS } from '../../../engine/schema/elementSchemas.js';
import { rankInsertItems } from '../insertRank.js';
import { ASTRO_ASSETS } from '../../../engine/asset/astroAssets.js';
import {
  elementIcon,
  ElementComponentIcon,
  LayoutIcon,
  RepeatIcon,
  BranchIcon,
  TextIcon,
  CommentIcon,
  CodeIcon,
  SearchIcon,
  astroAssetIcon,
} from '../icons/index.ts';
import { useExternalSync } from '../../framework/index.ts';

const TABS = [
  { key: 'all', label: 'All results' },
  { key: 'components', label: 'Components' },
  { key: 'elements', label: 'Elements' },
  { key: 'other', label: 'Other' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

export interface InsertSearchComponent {
  name: string;
  folder?: string;
  isLayout?: boolean;
}

export type InsertSearchItem = {
  type: string;
  label: string;
  cat: string;
  icon: ReactNode;
  name?: string;
  sub?: string;
  search?: string;
  tag?: string;
};

export interface InsertSearchProps {
  components?: InsertSearchComponent[] | null;
  allowSlot?: boolean;
  onInsert: (item: InsertSearchItem) => void;
  onClose: () => void;
}

// Quick-insert palette (⌘F / ⌘E): fuzzy-searches components, HTML tags, and
// special node types; Enter or click inserts at the current selection.
export default function InsertSearch({ components, allowSlot, onInsert, onClose }: InsertSearchProps): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<TabKey>('all');
  const [highlight, setHighlight] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const allItems = useMemo(() => {
    // Layouts sit in the same list as components — they insert identically,
    // and their folder in `sub` both says where they came from and makes
    // them findable by typing "layouts".
    const comps: InsertSearchItem[] = (components || []).map((c) => ({
      type: 'component',
      name: c.name,
      label: c.name,
      sub: c.folder || 'component',
      cat: 'components',
      icon: c.isLayout ? (
        <LayoutIcon size={15} style={{ color: '#79e09c' }} />
      ) : (
        <ElementComponentIcon size={15} style={{ color: '#79e09c' }} />
      ),
    }));
    // Astro's own <Image>/<Picture>. They insert like a component (they need
    // an import) but come from astro:assets rather than a file in src, so they
    // are listed with the components and marked as Astro's.
    const assets: InsertSearchItem[] = ASTRO_ASSETS.map((a) => ({
      type: 'astroAsset',
      name: a.name,
      label: `<${a.name}>`,
      sub: 'astro:assets',
      search: `${a.name} astro assets image picture optimised responsive`,
      cat: 'components',
      icon: astroAssetIcon(a.name, 15),
    }));
    // <slot> only belongs in a component or layout — on a page it renders
    // nothing, since a page has no caller to pass it content.
    const tags: InsertSearchItem[] = (allowSlot ? [...HTML_TAGS, 'slot'].sort() : HTML_TAGS).map((tag) => ({
      type: 'element',
      tag,
      label: `<${tag}>`,
      search: tag === 'slot' ? 'slot children content' : tag,
      sub: tag === 'slot' ? 'what the caller passes in' : undefined,
      cat: 'elements',
      icon: elementIcon(tag, 14),
    }));
    const other: InsertSearchItem[] = [
      { type: 'map', label: 'Loop', sub: 'items.map', cat: 'other', icon: <RepeatIcon size={14} style={{ color: '#c4afff' }} /> },
      { type: 'cond', label: 'Condition', sub: 'if / else', search: 'condition if else ternary show hide', cat: 'other', icon: <BranchIcon size={14} style={{ color: '#c4afff' }} /> },
      { type: 'text', label: 'Text', cat: 'other', icon: <TextIcon size={14} /> },
      { type: 'comment', label: 'Comment', cat: 'other', icon: <CommentIcon size={14} /> },
      { type: 'expr', label: 'Code Expression', sub: '{ }', cat: 'other', icon: <CodeIcon size={14} /> },
      { type: 'doctype', label: 'Doctype', sub: '<!doctype html>', search: 'doctype html', cat: 'other', icon: <CodeIcon size={14} /> },
      { type: 'style', label: 'Style Block', sub: '<style>', cat: 'other', icon: <CodeIcon size={14} /> },
      { type: 'script', label: 'Script Block', sub: '<script>', cat: 'other', icon: <CodeIcon size={14} /> },
    ];
    // The project's own components first: a project is entitled to a
    // component called Image, and its own must not be shadowed by Astro's.
    return [...comps, ...assets, ...tags, ...other];
  }, [components, allowSlot]);

  // The words, and where they land: see src/insertRank.js. The trailing space
  // is meaningful, so the query is not trimmed on the way in.
  const results = useMemo(() => {
    const items = allItems.filter((i) => tab === 'all' || i.cat === tab);
    return rankInsertItems(items, query).slice(0, 60);
  }, [allItems, query, tab]);

  const changeQuery = (next: string) => {
    setQuery(next);
    setHighlight(0);
  };
  const changeTab = (next: TabKey) => {
    setTab(next);
    if (next !== tab) setHighlight(0);
  };

  // Keep the highlighted row scrolled into view.
  useExternalSync(() => {
    const el = listRef.current?.children[highlight];
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [highlight]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[highlight]) onInsert(results[highlight]);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const idx = TABS.findIndex((t) => t.key === tab);
      changeTab(TABS[(idx + (e.shiftKey ? TABS.length - 1 : 1)) % TABS.length].key);
    }
  };

  return (
    <div className="insert-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="insert-palette" data-tour="insert-trigger" role="dialog" aria-modal="true" aria-label="Insert element" onKeyDown={onKeyDown}>
        <div className="insert-search-row">
          <SearchIcon size={14} />
          <input
            autoFocus
            value={query}
            placeholder="Search components, elements…"
            spellCheck={false}
            onChange={(e) => changeQuery(e.target.value)}
          />
        </div>
        <div className="insert-tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              className={`insert-tab ${tab === t.key ? 'on' : ''}`}
              onClick={() => changeTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="insert-results" ref={listRef}>
          {results.map((item, i) => (
            <div
              key={`${item.type}-${item.label}`}
              className={`insert-item ${i === highlight ? 'highlight' : ''}`}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => onInsert(item)}
            >
              <span className="insert-item-icon">{item.icon}</span>
              <span className="insert-item-label">{item.label}</span>
              {item.sub && <span className="insert-item-sub">{item.sub}</span>}
            </div>
          ))}
          {results.length === 0 && <div className="props-empty">No matches.</div>}
        </div>
      </div>
    </div>
  );
}
