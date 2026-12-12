// consumer: center-frame panel for a WordPress collection (read-only entry list + detail)
import React, { useMemo, useState } from 'react';
import { useLoad } from '../../framework';
import { ipc } from '../../platform/ipc';
import { ChevronRightIcon, CloseIcon } from '../../primitives/icons/index.ts';
import { titleOf } from './wpEntryFields.ts';
import WpEntryDetail from './WpEntryDetail.tsx';
import { useWpFieldMappings } from './useWpFieldMappings.ts';
import { WpFieldsDetail, WpFieldsSidebar } from './WpFieldsTab.tsx';

interface WpCollectionViewProps {
  name: string;
  label: string;
  sourceId: string;
  restBase: string;
  hidden?: boolean;
  onClose: () => void;
  onOpenDataSources?: () => void;
}

export default function WpCollectionView({
  name,
  label,
  sourceId,
  restBase,
  hidden,
  onClose,
  onOpenDataSources,
}: WpCollectionViewProps) {
  // ── Browse tab state ──────────────────────────────────────────────────────
  const [sel, setSel] = useState(0);
  const [query, setQuery] = useState('');

  // ── Tab state ─────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'browse' | 'fields'>('browse');

  // ── Load browse entries ───────────────────────────────────────────────────
  const [attempt, setAttempt] = useState(0);
  const loaded = useLoad(async () => {
    const result = await ipc.wordpress.collections({ sourceId, restBase });
    if (!result.ok) throw new Error(result.error.message);
    return result.value.entries || [];
  }, [sourceId, restBase, attempt]);
  const entries = loaded.status === 'ready' ? loaded.value : null;
  const error = loaded.status === 'error' ? String(loaded.error instanceof Error ? loaded.error.message : loaded.error) : null;

  const [shownFor, setShownFor] = useState({ sourceId, restBase });
  if (shownFor.sourceId !== sourceId || shownFor.restBase !== restBase) {
    setShownFor({ sourceId, restBase });
    setSel(0);
    setQuery('');
  }

  const retry = () => {
    setSel(0);
    setAttempt((n) => n + 1);
  };

  const allEntries = entries ?? [];

  // ── Fields tab state (owned here so unsaved edits survive tab switches) ──
  const fields = useWpFieldMappings(sourceId, restBase, allEntries);
  const { dirty } = fields;

  // ── Browse tab computed ───────────────────────────────────────────────────

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries.map((entry, index) => ({ entry, index }));
    return allEntries
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry, index }) =>
        titleOf(entry, index).toLowerCase().includes(q) ||
        (typeof entry['slug'] === 'string' && entry['slug'].toLowerCase().includes(q))
      );
  }, [allEntries, query]);

  const entry = allEntries[sel] ?? null;

  return (
    <div className={`cms-view content-view ${hidden ? 'hidden' : ''}`}>
      <div className="cms-items">
        <div className="cms-items-head">
          <span className="cms-items-title">{label}</span>
          <span className="badge">WP</span>
          <span className="content-count">{allEntries.length}</span>
        </div>

        {/* Tab bar */}
        <div className="wp-tab-bar" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === 'browse'}
            className={`wp-tab${activeTab === 'browse' ? ' on' : ''}`}
            onClick={() => setActiveTab('browse')}
          >
            Browse
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'fields'}
            className={`wp-tab${activeTab === 'fields' ? ' on' : ''}`}
            onClick={() => setActiveTab('fields')}
          >
            Fields
            {dirty && <span className="wp-tab-dirty" aria-label="unsaved changes">●</span>}
          </button>
        </div>

        {/* Browse tab content */}
        {activeTab === 'browse' && (
          <>
            {entries === null && !error && (
              <div className="props-empty">Loading…</div>
            )}

            {error && (
              <div className="props-empty">
                WordPress site unreachable.
                <div style={{ marginTop: 8 }}>
                  <button className="primary" style={{ marginRight: 8 }} onClick={retry}>Retry</button>
                  {onOpenDataSources && (
                    <button className="ghost" onClick={onOpenDataSources}>Check connection in Data Sources</button>
                  )}
                </div>
              </div>
            )}

            {entries !== null && !error && (
              <>
                {allEntries.length > 7 && (
                  <div className="cms-search">
                    <input
                      value={query}
                      placeholder="Search entries"
                      aria-label="Search entries"
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                )}
                <div className="cms-item-list" role="listbox" aria-label={`${label} entries`}>
                  {filtered.map(({ entry: row, index }) => (
                    <div
                      key={index}
                      role="option"
                      aria-selected={index === sel}
                      className={`cms-item ${index === sel ? 'on' : ''}`}
                      onClick={() => setSel(index)}
                    >
                      <span className="cms-item-title">{titleOf(row, index)}</span>
                      <ChevronRightIcon size={10} />
                    </div>
                  ))}
                  {!allEntries.length && (
                    <div className="props-empty">No entries found.</div>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {/* Fields tab sidebar */}
        {activeTab === 'fields' && <WpFieldsSidebar fields={fields} />}
      </div>

      <div className="cms-detail">
        <div className="cms-detail-head">
          <button className="ghost cms-back" title="Close" aria-label="Close" onClick={onClose}>
            <CloseIcon size={13} />
          </button>
          <span className="cms-detail-title">
            {activeTab === 'fields' ? `${label} — Fields` : (entry ? titleOf(entry, sel) : label)}
          </span>
        </div>

        {/* Browse detail body */}
        {activeTab === 'browse' && (
          <div className="cms-detail-body">
            {entry && <WpEntryDetail entry={entry} />}

            {!entry && entries !== null && !error && (
              <div className="props-empty">Select an entry to view its fields.</div>
            )}
          </div>
        )}

        {/* Fields detail body */}
        {activeTab === 'fields' && (
          <WpFieldsDetail fields={fields} onOpenDataSources={onOpenDataSources} />
        )}
      </div>
    </div>
  );
}
