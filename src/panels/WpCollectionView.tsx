// consumer: center-frame panel for a WordPress collection (read-only entry list + detail)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ipc } from '../ipc/ipc';
import type { WpCollectionSchema, WpFieldMapping, WpSourcesResult } from '../ipc/ipc';
import type { CmsFieldType } from '../schema/cmsSchema.js';
import { ChevronRightIcon, CloseIcon, HideIcon } from '../icons/index.ts';
import { labelize } from '../schema/cmsSchema.js';
import { confirmDialog } from '../ui/ConfirmDialog.tsx';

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

/** Field types available in WP field mappings (excludes 'code'). */
const WP_FIELD_TYPES: Array<Exclude<CmsFieldType, 'code' | 'empty' | 'objects'>> = [
  'text', 'longtext', 'number', 'boolean', 'date', 'image', 'link', 'email', 'phone', 'color', 'list', 'object',
];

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
  // ── Browse tab state ──────────────────────────────────────────────────────
  const [entries, setEntries] = useState<WpEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  const [query, setQuery] = useState('');

  // ── Tab state ─────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'browse' | 'fields'>('browse');

  // ── Fields tab state ──────────────────────────────────────────────────────
  const [localMappings, setLocalMappings] = useState<WpFieldMapping[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [inferring, setInferring] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inferError, setInferError] = useState<'unreachable' | 'no-entries' | null>(null);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [addPickerKey, setAddPickerKey] = useState('');
  const [addPickerType, setAddPickerType] = useState<Exclude<CmsFieldType, 'code'>>('text');

  // ── Load browse entries ───────────────────────────────────────────────────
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

  // Load saved schema on mount or when sourceId/restBase changes
  useEffect(() => {
    const loadSchema = async () => {
      const result = await ipc.wordpress.readSources();
      if (!result.ok || !result.value) return;
      const data = result.value as WpSourcesResult;
      const source = data.sources?.find((s) => s.id === sourceId);
      const schema: WpCollectionSchema | undefined = source?.schemas?.[restBase];
      setLocalMappings(schema?.mappings ?? null);
      setDirty(false);
    };
    loadSchema();
  }, [sourceId, restBase]);

  useEffect(() => {
    setSel(0);
    setQuery('');
  }, [sourceId, restBase]);

  // ── Browse tab computed ───────────────────────────────────────────────────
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

  // ── Fields tab: available fields for "Add field" picker ──────────────────
  const availableFieldKeys = useMemo(() => {
    if (!allEntries.length) return [];
    const mappedKeys = new Set(localMappings?.map((m) => m.key) ?? []);
    const first = allEntries[0] ?? {};
    const keys: string[] = [];
    // core fields
    for (const k of Object.keys(first)) {
      if (!SUPPRESS_FIELDS.has(k) && !PLUGIN_KEYS.has(k) && !mappedKeys.has(k)) {
        keys.push(k);
      }
    }
    // acf fields
    const acf = first['acf'];
    if (acf && typeof acf === 'object' && !Array.isArray(acf)) {
      for (const k of Object.keys(acf as Record<string, unknown>)) {
        const compositeKey = `acf.${k}`;
        if (!mappedKeys.has(compositeKey)) keys.push(compositeKey);
      }
    }
    return keys;
  }, [allEntries, localMappings]);

  // ── Fields tab handlers ───────────────────────────────────────────────────
  const handleInfer = async () => {
    if (dirty) {
      const ok = await confirmDialog({
        title: 'Discard changes?',
        body: 'Re-inferring will discard your changes — continue?',
        confirmLabel: 'Continue',
      });
      if (!ok) return;
    }
    setInferring(true);
    setInferError(null);
    const result = await ipc.wordpress.inferSchema({ sourceId, restBase });
    setInferring(false);
    if (!result.ok) {
      setInferError('unreachable');
      return;
    }
    if (!result.value.ok) {
      setInferError(result.value.kind === 'no-entries' ? 'no-entries' : 'unreachable');
      return;
    }
    setLocalMappings(result.value.schema.mappings);
    setDirty(true);
  };

  const handleSave = async () => {
    if (!localMappings) return;
    setSaving(true);
    const schema: WpCollectionSchema = {
      mappings: localMappings,
      inferredAt: new Date().toISOString(),
    };
    await ipc.wordpress.saveSchema({ sourceId, restBase, schema });
    setSaving(false);
    setDirty(false);
  };

  const handleToggleInclude = (key: string) => {
    setLocalMappings((prev) =>
      prev ? prev.map((m) => m.key === key ? { ...m, included: !m.included } : m) : prev
    );
    setDirty(true);
  };

  const handleTypeChange = (key: string, type: Exclude<CmsFieldType, 'code'>) => {
    setLocalMappings((prev) =>
      prev ? prev.map((m) => m.key === key ? { ...m, type } : m) : prev
    );
    setDirty(true);
  };

  const handleAddField = () => {
    if (!addPickerKey.trim()) return;
    const key = addPickerKey.trim();
    const isAcf = key.startsWith('acf.');
    const newMapping: WpFieldMapping = {
      key,
      namespace: isAcf ? 'acf' : 'core',
      type: addPickerType,
      label: labelize(isAcf ? key.slice(4) : key),
      included: true,
    };
    setLocalMappings((prev) => prev ? [...prev, newMapping] : [newMapping]);
    setDirty(true);
    setShowAddPicker(false);
    setAddPickerKey('');
    setAddPickerType('text');
  };

  // ── Derived fields tab data ───────────────────────────────────────────────
  const coreMappings = localMappings?.filter((m) => m.namespace === 'core') ?? [];
  const acfMappings = localMappings?.filter((m) => m.namespace === 'acf') ?? [];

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
          </>
        )}

        {/* Fields tab sidebar */}
        {activeTab === 'fields' && (
          <>
            <div className="wp-fields-list">
              {/* Core mappings */}
              {coreMappings.map((m) => (
                <div
                  key={m.key}
                  className={`wp-field-row-sidebar${m.included ? '' : ' excluded'}`}
                >
                  <button
                    type="button"
                    className={`cms-toggle${m.included ? ' on' : ''}`}
                    aria-label={`Include ${m.label}`}
                    aria-pressed={m.included}
                    onClick={() => handleToggleInclude(m.key)}
                  >
                    <span className="cms-toggle-knob" />
                  </button>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.label}
                  </span>
                </div>
              ))}

              {/* ACF section */}
              {acfMappings.length > 0 && (
                <>
                  <div className="wp-fields-section-label">Advanced Custom Fields</div>
                  {acfMappings.map((m) => (
                    <div
                      key={m.key}
                      className={`wp-field-row-sidebar${m.included ? '' : ' excluded'}`}
                    >
                      <button
                        type="button"
                        className={`cms-toggle${m.included ? ' on' : ''}`}
                        aria-label={`Include ${m.label}`}
                        aria-pressed={m.included}
                        onClick={() => handleToggleInclude(m.key)}
                      >
                        <span className="cms-toggle-knob" />
                      </button>
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {m.label}
                      </span>
                    </div>
                  ))}
                </>
              )}

              {/* Add field */}
              {!showAddPicker && (
                <button className="wp-add-field-btn" onClick={() => setShowAddPicker(true)}>
                  + Add field
                </button>
              )}

              {showAddPicker && (
                <div className="wp-add-field-picker">
                  {availableFieldKeys.length > 0 ? (
                    <select
                      value={addPickerKey}
                      onChange={(e) => setAddPickerKey(e.target.value)}
                      aria-label="Field key"
                    >
                      <option value="">— select field —</option>
                      {availableFieldKeys.map((k) => (
                        <option key={k} value={k}>{k}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={addPickerKey}
                      placeholder="Field key (e.g. custom_field)"
                      style={{ fontSize: 12, height: 28, padding: '0 6px' }}
                      onChange={(e) => setAddPickerKey(e.target.value)}
                    />
                  )}
                  <select
                    value={addPickerType}
                    onChange={(e) => setAddPickerType(e.target.value as Exclude<CmsFieldType, 'code'>)}
                    aria-label="Field type"
                  >
                    {WP_FIELD_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <div className="wp-add-field-picker-actions">
                    <button className="ghost" style={{ fontSize: 12 }} onClick={() => { setShowAddPicker(false); setAddPickerKey(''); }}>Cancel</button>
                    <button className="primary" style={{ fontSize: 12 }} onClick={handleAddField} disabled={!addPickerKey.trim()}>Add</button>
                  </div>
                </div>
              )}
            </div>

            <div className="wp-fields-footer">
              <button
                className="ghost"
                style={{ fontSize: 12 }}
                disabled={inferring}
                onClick={handleInfer}
              >
                {inferring ? 'Inferring…' : '↺ Infer from live data'}
              </button>
              <button
                className="primary"
                style={{ fontSize: 12 }}
                disabled={!dirty || saving}
                onClick={handleSave}
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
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
            {activeTab === 'fields' ? `${label} — Fields` : (entry ? titleOf(entry, sel) : label)}
          </span>
        </div>

        {/* Browse detail body */}
        {activeTab === 'browse' && (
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
        )}

        {/* Fields detail body */}
        {activeTab === 'fields' && (
          <div className="cms-detail-body">
            {/* Error states */}
            {inferError === 'unreachable' && (
              <div className="props-empty">
                WordPress site unreachable.
                <div style={{ marginTop: 8 }}>
                  <button className="primary" style={{ marginRight: 8 }} onClick={handleInfer}>Retry</button>
                  {onOpenDataSources && (
                    <button className="ghost" onClick={onOpenDataSources}>Check connection in Data Sources</button>
                  )}
                </div>
              </div>
            )}

            {inferError === 'no-entries' && !inferring && (
              <div className="props-empty">
                No published entries found. Publish some content in WordPress, then infer again.
              </div>
            )}

            {/* Empty state */}
            {!inferError && !localMappings && !inferring && (
              <div className="props-empty">
                No fields mapped yet. Click ↺ Infer from live data to get started.
              </div>
            )}

            {inferring && (
              <div className="props-empty">Inferring field types from live data…</div>
            )}

            {/* Fields table */}
            {!inferError && localMappings && !inferring && (
              <table className="wp-field-table">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th>WP key</th>
                    <th>Type</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {localMappings.map((m) => (
                    <tr key={m.key} className={m.included ? '' : 'excluded'}>
                      <td>
                        {m.label}
                        <span className={`wp-namespace-badge${m.namespace === 'acf' ? ' acf' : ''}`}>
                          {m.namespace}
                        </span>
                      </td>
                      <td><span className="wp-wp-key">{m.key}</span></td>
                      <td>
                        <select
                          className="wp-type-select"
                          value={m.type}
                          aria-label={`Type for ${m.label}`}
                          onChange={(e) => handleTypeChange(m.key, e.target.value as Exclude<CmsFieldType, 'code'>)}
                        >
                          {WP_FIELD_TYPES.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <span className={`wp-status-pill ${m.included ? 'included' : 'excluded'}`}>
                          {m.included ? 'Included' : 'Excluded'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
