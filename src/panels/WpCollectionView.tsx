// consumer: center-frame panel for a WordPress collection (read-only entry list + detail)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ipc } from '../ipc/ipc';
import { ChevronRightIcon, CloseIcon, HideIcon } from '../icons/index.ts';
import { labelize } from '../schema/cmsSchema.js';

type WpEntry = Record<string, unknown>;

/** Core WP REST fields shown first. */
const PRIORITY_FIELDS = ['title', 'slug', 'date', 'status', 'link', 'excerpt', 'content'];

/**
 * Plugin namespaces that contain custom field objects — flattened into their
 * own labelled section in the detail view.
 *   acf          → Advanced Custom Fields
 *   meta         → Metabox / WP core meta
 *   yoast_head_json → Yoast SEO structured data
 *   rank_math    → RankMath SEO
 *   rank_math_seo→ RankMath (alternate key)
 */
const PLUGIN_SECTIONS: { key: string; label: string }[] = [
  { key: 'acf',             label: 'ACF' },
  { key: 'meta',            label: 'Meta' },
  { key: 'yoast_head_json', label: 'Yoast SEO' },
  { key: 'rank_math',       label: 'RankMath' },
  { key: 'rank_math_seo',   label: 'RankMath SEO' },
];

const PLUGIN_KEYS = new Set(PLUGIN_SECTIONS.map((s) => s.key));

/** Fields to suppress entirely — raw HTML blobs and internal WP noise. */
const SUPPRESS_FIELDS = new Set(['_links', 'guid', 'yoast_head', 'yoast_breadcrumbs']);

function titleOf(entry: WpEntry, index: number): string {
  if (typeof entry['title'] === 'string' && entry['title']) return entry['title'];
  if (typeof entry['slug'] === 'string' && entry['slug']) return entry['slug'];
  if (typeof entry['id'] !== 'undefined') return String(entry['id']);
  return `Entry ${index + 1}`;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, '').trim();
}

function asDisplayString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function FieldRow({ label, value, htmlFields }: { label: string; value: unknown; htmlFields?: boolean }) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'object' || Array.isArray(value)) return null;

  let display = asDisplayString(value);
  if (htmlFields || label === 'content' || label === 'excerpt') {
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

/** Renders a flat plugin namespace (acf, yoast_head_json, etc.) as a labelled section. */
function PluginSection({ label, data }: { label: string; data: unknown }) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const fields = Object.entries(data as Record<string, unknown>).filter(([, v]) =>
    v !== null && v !== undefined && v !== '' && typeof v !== 'object' && !Array.isArray(v)
  );
  if (!fields.length) return null;

  return (
    <>
      <div className="cms-field-group-label" style={{ padding: '8px 12px 2px', fontSize: '11px', opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </div>
      {fields.map(([key, value]) => (
        <FieldRow key={key} label={key} value={value} />
      ))}
    </>
  );
}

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

  useEffect(() => { load(); }, [load]);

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

  // Core scalar fields (priority first, then rest, excluding plugin namespaces + suppressed)
  const coreFields = useMemo(() => {
    if (!entry) return [];
    const excluded = new Set([...SUPPRESS_FIELDS, ...PLUGIN_KEYS, ...PRIORITY_FIELDS]);
    const prioritized = PRIORITY_FIELDS.filter((k) => k in entry);
    const rest = Object.keys(entry).filter((k) => !excluded.has(k) && typeof entry[k] !== 'object');
    return [...prioritized, ...rest];
  }, [entry]);

  // Plugin sections present in this entry
  const pluginSections = useMemo(() => {
    if (!entry) return [];
    return PLUGIN_SECTIONS.filter((s) => s.key in entry && entry[s.key] !== null);
  }, [entry]);

  return (
    <div className={`cms-view content-view ${hidden ? 'hidden' : ''}`}>
      <div className="cms-items">
        <div className="cms-items-head">
          <span className="cms-items-title">{label}</span>
          <span className="badge">WP</span>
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
      </div>

      <div className="cms-detail">
        <div className="cms-detail-head">
          <button className="ghost cms-back" title="Close" aria-label="Close" onClick={onClose}>
            <CloseIcon size={13} />
          </button>
          <span className="cms-detail-title">
            {entry ? titleOf(entry, sel) : label}
          </span>
        </div>

        <div className="cms-detail-body">
          {entry && (
            <div className="content-banner">
              <HideIcon size={12} />
              <span>WordPress — read-only</span>
            </div>
          )}

          {entry && coreFields.map((key) => (
            <FieldRow key={key} label={key} value={entry[key]} />
          ))}

          {entry && pluginSections.map((section) => (
            <PluginSection key={section.key} label={section.label} data={entry[section.key]} />
          ))}

          {!entry && entries !== null && !error && (
            <div className="props-empty">Select an entry to view its fields.</div>
          )}
        </div>
      </div>
    </div>
  );
}
