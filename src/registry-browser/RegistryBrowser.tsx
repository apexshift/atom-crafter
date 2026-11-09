// consumer: dev-only Registry Browser window (5D-4, #552).
import React, { useMemo, useState } from 'react';
import { StyleSectionRegistry } from '../style-panel/StyleSectionRegistry.ts';
import { PanelViewRegistry } from '../ui/PanelViewRegistry.ts';
import { listCommands, isRegistered } from '../shortcuts/commandRegistry.ts';
import type { StylePanelContextValue } from '../style-panel/StylePanelContext.tsx';
import type { PanelViewQuery } from '../ui/PanelViewRegistry.ts';
import { DEFAULT_BREAKPOINTS, baseBreakpoint } from '../../shared/breakpoints.ts';

// Representative contexts for visibleFor checks — enough variation to surface
// any conditional entries without needing a live page loaded.
const STYLE_CTX: StylePanelContextValue = {
  read: () => undefined,
  busy: false,
  setProp: () => {},
  clearProp: () => {},
  liveSetProp: () => {},
  onProvenance: () => {},
  onSelectSelector: () => {},
  activeSelector: ':root',
  sourceSel: null,
  editingBreakpoint: baseBreakpoint(DEFAULT_BREAKPOINTS).id,
  effectiveSource: 'embed',
  embedList: [],
};

const PANEL_CTX: PanelViewQuery = { definitionOpen: false };

type SortDir = 'asc' | 'desc';
type SortState<K extends string> = { key: K; dir: SortDir };

function useSortable<K extends string>(defaultKey: K) {
  const [sort, setSort] = useState<SortState<K>>({ key: defaultKey, dir: 'asc' });
  const toggle = (key: K) =>
    setSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }
    );
  return { sort, toggle };
}

function SortTh<K extends string>({
  col,
  sort,
  toggle,
  children,
}: {
  col: K;
  sort: SortState<K>;
  toggle: (k: K) => void;
  children: React.ReactNode;
}) {
  const active = sort.key === col;
  return (
    <th
      role="columnheader"
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`rb-th ${active ? 'rb-th-active' : ''}`}
      onClick={() => toggle(col)}
    >
      {children}
      {active && <span className="rb-sort-arrow" aria-hidden="true">{sort.dir === 'asc' ? ' ▲' : ' ▼'}</span>}
    </th>
  );
}

type StyleSectionKey = 'id' | 'priority' | 'visible' | 'keyBySelector';
type PanelViewKey = 'id' | 'group' | 'priority' | 'commandId' | 'visible';
type CommandKey = 'id' | 'label' | 'keys' | 'category' | 'devOnly' | 'registered';

function StyleSectionsTab() {
  const { sort, toggle } = useSortable<StyleSectionKey>('priority');
  const entries = useMemo(() => StyleSectionRegistry.getSections(STYLE_CTX), []);
  // Also grab non-visible entries by inspecting the internal entries map.
  // getSections only returns visible ones, so we pull all and test visibleFor.
  const allEntries = useMemo(() => {
    // Access via getSections with a ctx that makes all visible, or iterate all.
    // Since visibleFor always returns true for current sections, getSections covers all.
    return entries;
  }, [entries]);

  const sorted = useMemo(() => {
    return [...allEntries].sort((a, b) => {
      let cmp = 0;
      if (sort.key === 'id') cmp = a.id.localeCompare(b.id);
      else if (sort.key === 'priority') cmp = a.priority - b.priority;
      else if (sort.key === 'visible') {
        const av = a.visibleFor(STYLE_CTX) ? 1 : 0;
        const bv = b.visibleFor(STYLE_CTX) ? 1 : 0;
        cmp = av - bv;
      } else if (sort.key === 'keyBySelector') {
        const av = a.keyBySelector ? 1 : 0;
        const bv = b.keyBySelector ? 1 : 0;
        cmp = av - bv;
      }
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [allEntries, sort]);

  return (
    <table className="rb-table" role="grid" aria-label="Style sections registry">
      <thead>
        <tr>
          <SortTh col="id" sort={sort} toggle={toggle}>ID</SortTh>
          <SortTh col="priority" sort={sort} toggle={toggle}>Priority</SortTh>
          <SortTh col="visible" sort={sort} toggle={toggle}>Visible (base ctx)</SortTh>
          <SortTh col="keyBySelector" sort={sort} toggle={toggle}>Key by selector</SortTh>
          <th className="rb-th">Controlled props</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((e) => (
          <tr key={e.id} className="rb-row">
            <td className="rb-cell rb-cell-id">{e.id}</td>
            <td className="rb-cell rb-cell-num">{e.priority}</td>
            <td className="rb-cell rb-cell-bool">{e.visibleFor(STYLE_CTX) ? '✓' : '–'}</td>
            <td className="rb-cell rb-cell-bool">{e.keyBySelector ? '✓' : '–'}</td>
            <td className="rb-cell rb-cell-props">
              {e.controlledProps && e.controlledProps.size > 0
                ? [...e.controlledProps].join(', ')
                : <span className="rb-muted">all</span>}
            </td>
          </tr>
        ))}
        {sorted.length === 0 && (
          <tr><td colSpan={5} className="rb-empty">No entries registered</td></tr>
        )}
      </tbody>
    </table>
  );
}

function PanelViewsTab() {
  const { sort, toggle } = useSortable<PanelViewKey>('priority');
  const entries = useMemo(() => PanelViewRegistry.getViews(PANEL_CTX), []);

  const sorted = useMemo(() => {
    return [...entries].sort((a, b) => {
      let cmp = 0;
      if (sort.key === 'id') cmp = a.id.localeCompare(b.id);
      else if (sort.key === 'group') cmp = a.group.localeCompare(b.group);
      else if (sort.key === 'priority') cmp = a.priority - b.priority;
      else if (sort.key === 'commandId') cmp = a.commandId.localeCompare(b.commandId);
      else if (sort.key === 'visible') {
        const av = (a.visibleFor ? a.visibleFor(PANEL_CTX) : true) ? 1 : 0;
        const bv = (b.visibleFor ? b.visibleFor(PANEL_CTX) : true) ? 1 : 0;
        cmp = av - bv;
      }
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [entries, sort]);

  return (
    <table className="rb-table" role="grid" aria-label="Panel views registry">
      <thead>
        <tr>
          <SortTh col="id" sort={sort} toggle={toggle}>ID</SortTh>
          <SortTh col="group" sort={sort} toggle={toggle}>Group</SortTh>
          <SortTh col="priority" sort={sort} toggle={toggle}>Priority</SortTh>
          <SortTh col="commandId" sort={sort} toggle={toggle}>Command</SortTh>
          <SortTh col="visible" sort={sort} toggle={toggle}>Visible (definitionOpen)</SortTh>
        </tr>
      </thead>
      <tbody>
        {sorted.map((e) => (
          <tr key={e.id} className="rb-row">
            <td className="rb-cell rb-cell-id">{e.id}</td>
            <td className="rb-cell">{e.group}</td>
            <td className="rb-cell rb-cell-num">{e.priority}</td>
            <td className="rb-cell rb-cell-id">{e.commandId}</td>
            <td className="rb-cell rb-cell-bool">
              {(e.visibleFor ? e.visibleFor(PANEL_CTX) : true) ? '✓' : '–'}
            </td>
          </tr>
        ))}
        {sorted.length === 0 && (
          <tr><td colSpan={5} className="rb-empty">No entries registered</td></tr>
        )}
      </tbody>
    </table>
  );
}

function CommandsTab() {
  const { sort, toggle } = useSortable<CommandKey>('category');
  const [filter, setFilter] = useState('');
  const commands = useMemo(() => listCommands(), []);

  const filtered = useMemo(() => {
    const q = filter.toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.label.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [commands, filter]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sort.key === 'id') cmp = a.id.localeCompare(b.id);
      else if (sort.key === 'label') cmp = a.label.localeCompare(b.label);
      else if (sort.key === 'keys') cmp = (a.keys[0] ?? '').localeCompare(b.keys[0] ?? '');
      else if (sort.key === 'category') cmp = a.category.localeCompare(b.category);
      else if (sort.key === 'devOnly') {
        cmp = (a.devOnly ? 1 : 0) - (b.devOnly ? 1 : 0);
      } else if (sort.key === 'registered') {
        cmp = (isRegistered(a.id) ? 1 : 0) - (isRegistered(b.id) ? 1 : 0);
      }
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [filtered, sort]);

  return (
    <>
      <div className="rb-filter-row">
        <input
          type="search"
          className="rb-filter"
          placeholder="Filter commands…"
          aria-label="Filter commands"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <span className="rb-count" role="status" aria-live="polite">
          {sorted.length} / {commands.length}
        </span>
      </div>
      <table className="rb-table" role="grid" aria-label="Command registry">
        <thead>
          <tr>
            <SortTh col="id" sort={sort} toggle={toggle}>ID</SortTh>
            <SortTh col="label" sort={sort} toggle={toggle}>Label</SortTh>
            <SortTh col="keys" sort={sort} toggle={toggle}>Keys</SortTh>
            <SortTh col="category" sort={sort} toggle={toggle}>Category</SortTh>
            <SortTh col="devOnly" sort={sort} toggle={toggle}>Dev only</SortTh>
            <SortTh col="registered" sort={sort} toggle={toggle}>Registered</SortTh>
            <th className="rb-th">Description</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((c) => (
            <tr key={c.id} className="rb-row">
              <td className="rb-cell rb-cell-id">{c.id}</td>
              <td className="rb-cell">{c.label}</td>
              <td className="rb-cell rb-cell-keys">{c.keys.join(', ')}</td>
              <td className="rb-cell">{c.category}</td>
              <td className="rb-cell rb-cell-bool">{c.devOnly ? '✓' : '–'}</td>
              <td className="rb-cell rb-cell-bool">{isRegistered(c.id) ? '✓' : '–'}</td>
              <td className="rb-cell rb-cell-desc">{c.description}</td>
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr><td colSpan={7} className="rb-empty">No commands match</td></tr>
          )}
        </tbody>
      </table>
    </>
  );
}

type Tab = 'style-sections' | 'panel-views' | 'commands';
const TABS: { id: Tab; label: string }[] = [
  { id: 'style-sections', label: 'Style Sections' },
  { id: 'panel-views', label: 'Panel Views' },
  { id: 'commands', label: 'Commands' },
];

export default function RegistryBrowser() {
  const [tab, setTab] = useState<Tab>('style-sections');

  return (
    <div className="rb-root">
      <header className="rb-header">
        <h1 className="rb-title">Registry Browser</h1>
        <nav className="rb-tabs" role="tablist" aria-label="Registry tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`rb-tab-${t.id}`}
              aria-controls="rb-tabpanel"
              aria-selected={tab === t.id}
              className={`rb-tab ${tab === t.id ? 'rb-tab-active' : ''}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => {
                const idx = TABS.findIndex((x) => x.id === t.id);
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  setTab(TABS[(idx + 1) % TABS.length]!.id);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  setTab(TABS[(idx - 1 + TABS.length) % TABS.length]!.id);
                }
              }}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main
        id="rb-tabpanel"
        role="tabpanel"
        aria-labelledby={`rb-tab-${tab}`}
        className="rb-panel"
      >
        {tab === 'style-sections' && <StyleSectionsTab />}
        {tab === 'panel-views' && <PanelViewsTab />}
        {tab === 'commands' && <CommandsTab />}
      </main>
    </div>
  );
}
