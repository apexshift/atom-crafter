// consumer: center-frame panel for a WordPress collection (read-only entry list + detail)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ipc } from '../ipc/ipc';
import { ChevronRightIcon, CloseIcon, HideIcon } from '../icons/index.ts';
import { labelize } from '../schema/cmsSchema.js';

type WpEntry = Record<string, unknown>;

/** Fields shown first in the detail view. */
const PRIORITY_FIELDS = ['title', 'slug', 'date', 'status', 'link', 'excerpt', 'content'];

/** Fields to suppress (too noisy or already represented). */
const SUPPRESS_FIELDS = new Set(['_links', 'guid', 'yoast_head', 'yoast_head_json', 'yoast_breadcrumbs']);

function titleOf(entry: WpEntry, index: number): string {
  if (typeof entry['title'] === 'string' && entry['title']) return entry['title'];
  if (typeof entry['slug'] === 'string' && entry['slug']) return entry['slug'];
  if (typeof entry['id'] !== 'undefined') return String(entry['id']);
  return `Entry ${index + 1}`;
}

/** Strip HTML tags and trim for display. */
function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, '').trim();
}

function asDisplayString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function FieldRow({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'object') return null; // skip nested objects

  let display = asDisplayString(value);
  // Strip HTML for content-heavy fields
  if (label === 'content' || label === 'excerpt') {
    display = stripHtml(display);
  }
  if (!display) return null;

  return (
    <div className="cms-field text">
      <div className="cms-field-head">
        <label>{labelize(label)}</label>
      </div>
      <div className="content-read">{display}</div>
    </div>
  );
}

interface WpCollectionViewProps {
  name: string;
  sourceId: string;
  restBase: string;
  hidden?: boolean;
  onClose: () => void;
  onOpenDataSources?: () => void;
}

export default function WpCollectionView({
  name,
  sourceId,
  restBase,
  hidden,
  onClose,
  onOpenDataSources,
}: WpCollectionViewProps) {
  const [entries, setEntries] = useState<WpEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setEntries(null);
    setError(null);
    const result = await ipc.wordpress.collections({ sourceId, restBase });
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setEntries(result.value.entries || []);
    setSel(0);
  }, [sourceId, restBase]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setSel(0);
    setQuery('');
  }, [sourceId, restBase]);

  const allEntries = entries ?? [];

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

  const orderedFields = useMemo(() => {
    if (!entry) return [];
    const keys = Object.keys(entry).filter((k) => !SUPPRESS_FIELDS.has(k));
    const prioritized = PRIORITY_FIELDS.filter((k) => k in entry);
    const rest = keys.filter((k) => !PRIORITY_FIELDS.includes(k));
    return [...prioritized, ...rest];
  }, [entry]);

  return (
    <div className={`cms-view content-view ${hidden ? 'hidden' : ''}`}>
      <div className="cms-items">
        <div className="cms-items-head">
          <span className="cms-items-title">{labelize(name)}</span>
          <span className="content-count">{allEntries.length}</span>
        </div>

        {entries === null && !error && (
          <div className="props-empty">Loading…</div>
        )}

        {error && (
          <div className="props-empty">
            WordPress site unreachable.
            <div style={{ marginTop: 8 }}>
              <button className="primary" style={{ marginRight: 8 }} onClick={load}>Retry</button>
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
            <div
              className="cms-item-list"
              role="listbox"
              aria-label={`${labelize(name)} entries`}
            >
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
      </div>

      <div className="cms-detail">
        <div className="cms-detail-head">
          <button className="ghost cms-back" title="Close" aria-label="Close" onClick={onClose}>
            <CloseIcon size={13} />
          </button>
          <span className="cms-detail-title">
            {entry ? titleOf(entry, sel) : labelize(name)}
          </span>
        </div>

        <div className="cms-detail-body">
          {entry && (
            <div className="content-banner">
              <HideIcon size={12} />
              <span>WordPress — read-only</span>
            </div>
          )}
          {entry && orderedFields.map((key) => (
            <FieldRow key={key} label={key} value={entry[key]} />
          ))}
          {!entry && entries !== null && !error && (
            <div className="props-empty">Select an entry to view its fields.</div>
          )}
        </div>
      </div>
    </div>
  );
}
