// consumer: Manager rail panel — WordPress headless data sources management
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { usePanelViewHead } from '../ui/Panel.tsx';
import { ipc, type WpSourceEntry } from '../ipc/ipc';
import { confirmDialog } from '../ui/ConfirmDialog.tsx';
import type { ShowToast } from '../page/usePageModel.ts';
import {
  PlusIcon,
  RefreshIcon,
  GearIcon,
  TrashIcon,
  PencilIcon,
  CheckIcon,
  CloseIcon,
  ExternalIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  WarnIcon,
} from '../icons/index.ts';

interface DataSourcesPanelProps {
  project: { path: string };
  showToast: ShowToast;
  onOpenCms?: () => void;
}

type WpErrorKind = 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types';

type ContentTypeRef = { restBase: string; label: string };

// ── Setup flow state ────────────────────────────────────────────────────────

type SetupStep =
  | { phase: 'url'; error?: WpErrorKind | null }
  | { phase: 'testing' }
  | { phase: 'checklist'; url: string; contentTypes: ContentTypeRef[] }
  | { phase: 'saving' };

function errorMessage(kind: WpErrorKind): string {
  switch (kind) {
    case 'invalid-url': return 'Invalid URL format.';
    case 'host-unreachable': return 'Host is unreachable. Check the URL and try again.';
    case 'not-wordpress': return 'WordPress was not detected at that URL.';
    case 'no-public-types': return 'No public content types found on this site.';
  }
}

function isValidUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

// ── Type manager state ───────────────────────────────────────────────────────

type TypeManagerMode = 'closed' | 'open' | 'refreshing';

// ── URL edit state ───────────────────────────────────────────────────────────

type UrlEditPhase = 'idle' | 'editing' | 'testing' | 'saving';

// ── Main component ───────────────────────────────────────────────────────────

export default function DataSourcesPanel({ project, showToast, onOpenCms }: DataSourcesPanelProps) {
  const [sources, setSources] = useState<WpSourceEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Setup flow for adding a new source
  const [adding, setAdding] = useState(false);
  const [setup, setSetup] = useState<SetupStep>({ phase: 'url' });
  const [urlInput, setUrlInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [checkedTypes, setCheckedTypes] = useState<Set<string>>(new Set());

  // Per-source: type manager
  const [typeManagerId, setTypeManagerId] = useState<string | null>(null);
  const [typeManagerMode, setTypeManagerMode] = useState<TypeManagerMode>('closed');
  const [typeManagerTypes, setTypeManagerTypes] = useState<ContentTypeRef[]>([]);
  const [typeManagerChecked, setTypeManagerChecked] = useState<Set<string>>(new Set());

  // Per-source: URL edit
  const [urlEditId, setUrlEditId] = useState<string | null>(null);
  const [urlEditInput, setUrlEditInput] = useState('');
  const [urlEditPhase, setUrlEditPhase] = useState<UrlEditPhase>('idle');
  const [urlEditError, setUrlEditError] = useState<WpErrorKind | null>(null);

  // Force re-render on external change
  const [tick, dispatch] = useReducer((n: number) => n + 1, 0);

  const refresh = useCallback(async () => {
    setLoading(true);
    const result = await ipc.wordpress.readSources();
    setLoading(false);
    if (result.ok) {
      const data = result.value as { sources?: WpSourceEntry[] } | null;
      setSources(data?.sources ?? []);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return ipc.wordpress.onChanged(() => dispatch());
  }, [refresh]);

  useEffect(() => {
    if (tick > 0) void refresh();
  }, [tick, refresh]);

  usePanelViewHead(
    <h2>Data Sources</h2>,
    !adding ? (
      <button className="ghost" title="Add WordPress source" onClick={() => { setAdding(true); setSetup({ phase: 'url' }); setUrlInput(''); setLabelInput(''); setCheckedTypes(new Set()); }}>
        <PlusIcon size={14} />
      </button>
    ) : undefined,
  );

  const cancelAdd = () => {
    setAdding(false);
    setSetup({ phase: 'url' });
    setUrlInput('');
    setLabelInput('');
    setCheckedTypes(new Set());
  };

  // ── Setup flow handlers ────────────────────────────────────────────────────

  const startTest = async () => {
    if (!isValidUrl(urlInput)) {
      setSetup({ phase: 'url', error: 'invalid-url' });
      return;
    }
    setSetup({ phase: 'testing' });
    const result = await ipc.wordpress.test({ url: urlInput });
    if (!result.ok) {
      setSetup({ phase: 'url', error: 'host-unreachable' });
      return;
    }
    const inner = result.value;
    if (!inner.ok) {
      setSetup({ phase: 'url', error: inner.kind });
      return;
    }
    const all = new Set(inner.contentTypes.map((t) => t.restBase));
    setCheckedTypes(all);
    setSetup({ phase: 'checklist', url: urlInput, contentTypes: inner.contentTypes });
  };

  const confirmSetup = async () => {
    if (setup.phase !== 'checklist') return;
    const selected = setup.contentTypes.filter((t) => checkedTypes.has(t.restBase));
    setSetup({ phase: 'saving' });
    const trimmedLabel = labelInput.trim();
    const result = await ipc.wordpress.save({
      url: setup.url,
      ...(trimmedLabel ? { label: trimmedLabel } : {}),
      contentTypes: selected,
    });
    if (!result.ok) {
      showToast(result.error.message, 'error');
      setSetup({ phase: 'url' });
      return;
    }
    cancelAdd();
    void refresh();
  };

  // ── Sync ──────────────────────────────────────────────────────────────────

  const syncSource = async (id: string) => {
    const result = await ipc.wordpress.sync({ id });
    if (!result.ok) {
      showToast(result.error.message, 'error');
      return;
    }
    const inner = result.value;
    if (!inner.ok) {
      showToast(errorMessage(inner.kind), 'error');
      return;
    }
    void refresh();
  };

  // ── URL edit handlers ─────────────────────────────────────────────────────

  const beginUrlEdit = (source: WpSourceEntry) => {
    setUrlEditId(source.id);
    setUrlEditInput(source.url);
    setUrlEditPhase('editing');
    setUrlEditError(null);
  };

  const cancelUrlEdit = () => {
    setUrlEditId(null);
    setUrlEditPhase('idle');
    setUrlEditError(null);
  };

  const commitUrlEdit = async (id: string) => {
    if (!isValidUrl(urlEditInput)) {
      setUrlEditError('invalid-url');
      return;
    }
    setUrlEditPhase('testing');
    setUrlEditError(null);
    const testResult = await ipc.wordpress.test({ url: urlEditInput });
    if (!testResult.ok) {
      setUrlEditError('host-unreachable');
      setUrlEditPhase('editing');
      return;
    }
    const inner = testResult.value;
    if (!inner.ok) {
      setUrlEditError(inner.kind);
      setUrlEditPhase('editing');
      return;
    }
    setUrlEditPhase('saving');
    const saveResult = await ipc.wordpress.save({ id, url: urlEditInput, contentTypes: inner.contentTypes });
    if (!saveResult.ok) {
      showToast(saveResult.error.message, 'error');
      setUrlEditPhase('editing');
      return;
    }
    cancelUrlEdit();
    void refresh();
  };

  // ── Type manager handlers ─────────────────────────────────────────────────

  const openTypeManager = (source: WpSourceEntry) => {
    setTypeManagerId(source.id);
    setTypeManagerTypes(source.contentTypes);
    setTypeManagerChecked(new Set(source.contentTypes.map((t) => t.restBase)));
    setTypeManagerMode('open');
  };

  const closeTypeManager = () => {
    setTypeManagerId(null);
    setTypeManagerMode('closed');
  };

  const toggleType = async (id: string, restBase: string, checked: boolean) => {
    const next = new Set(typeManagerChecked);
    if (checked) next.add(restBase); else next.delete(restBase);
    setTypeManagerChecked(next);
    const selected = typeManagerTypes.filter((t) => next.has(t.restBase));
    const source = sources.find((s) => s.id === id);
    if (!source) return;
    await ipc.wordpress.save({ id, url: source.url, contentTypes: selected });
    void refresh();
  };

  const refreshTypes = async (id: string) => {
    const source = sources.find((s) => s.id === id);
    if (!source) return;
    setTypeManagerMode('refreshing');
    const result = await ipc.wordpress.test({ url: source.url });
    if (!result.ok || !result.value.ok) {
      showToast('Could not refresh types — connection failed.', 'error');
      setTypeManagerMode('open');
      return;
    }
    const all = result.value.contentTypes;
    const nextChecked = new Set(typeManagerChecked);
    for (const t of all) {
      if (!typeManagerTypes.some((e) => e.restBase === t.restBase)) {
        nextChecked.add(t.restBase);
      }
    }
    setTypeManagerTypes(all);
    setTypeManagerChecked(nextChecked);
    setTypeManagerMode('open');
  };

  // ── Disconnect / reconnect / remove ──────────────────────────────────────

  const disconnect = async (id: string) => {
    const source = sources.find((s) => s.id === id);
    if (!source) return;
    const cfgManaged = true; // we always try to manage content.config.ts
    if (!cfgManaged) {
      showToast('Remove the wordpress import from content.config.ts manually.', 'info');
    }
    await ipc.wordpress.disable({ id });
    void refresh();
  };

  const reconnect = async (id: string) => {
    await ipc.wordpress.enable({ id });
    void refresh();
  };

  const removeFull = async (id: string, label: string) => {
    const ok = await confirmDialog({
      title: `Remove "${label}"?`,
      body: 'This will permanently delete the source and remove the generated loader file.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    await ipc.wordpress.remove({ id });
    void refresh();
  };

  if (loading) {
    return <div className="panel__body__view props-empty">Loading…</div>;
  }

  // ── Type manager view ─────────────────────────────────────────────────────

  if (typeManagerId !== null && typeManagerMode !== 'closed') {
    const source = sources.find((s) => s.id === typeManagerId);
    return (
      <div className="panel__body__view ds-type-manager">
        <div className="ds-type-manager__head">
          <button className="ghost" title="Back" onClick={closeTypeManager}>
            <ChevronLeftIcon size={14} />
          </button>
          <span className="ds-type-manager__title">Content types</span>
          <button
            className="ghost"
            title="Refresh types from server"
            disabled={typeManagerMode === 'refreshing'}
            onClick={() => void refreshTypes(typeManagerId)}
          >
            <RefreshIcon size={14} />
          </button>
        </div>
        {typeManagerTypes.map((t) => (
          <label key={t.restBase} className="ds-type-row">
            <input
              type="checkbox"
              checked={typeManagerChecked.has(t.restBase)}
              onChange={(e) => void toggleType(typeManagerId, t.restBase, e.target.checked)}
            />
            <span>{t.label}</span>
            <code className="ds-type-rest">{t.restBase}</code>
          </label>
        ))}
        {typeManagerTypes.length === 0 && (
          <div className="props-empty">No content types.</div>
        )}
        {source && (
          <div className="ds-type-manager__footer">
            <span className="ds-label-hint">{source.url}</span>
          </div>
        )}
      </div>
    );
  }

  // ── Setup flow view ───────────────────────────────────────────────────────

  if (adding) {
    return (
      <div className="panel__body__view ds-setup">
        <div className="ds-setup__head">
          <span className="ds-setup__title">Add WordPress source</span>
          <button className="ghost" title="Cancel" onClick={cancelAdd}>
            <CloseIcon size={14} />
          </button>
        </div>

        {(setup.phase === 'url' || setup.phase === 'testing') && (
          <div className="ds-setup__step">
            {setup.phase === 'url' && setup.error && (
              <div className="ds-inline-error" role="alert">
                <WarnIcon size={12} /> {errorMessage(setup.error)}
              </div>
            )}
            <label className="ds-field-label">Site URL</label>
            <input
              className="ds-url-input"
              type="url"
              autoFocus
              placeholder="https://your-site.com"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              disabled={setup.phase === 'testing'}
              onKeyDown={(e) => { if (e.key === 'Enter') void startTest(); }}
            />
            <label className="ds-field-label">Label (optional)</label>
            <input
              className="ds-label-input"
              type="text"
              placeholder="My WordPress site"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              disabled={setup.phase === 'testing'}
            />
            <div className="ds-setup__actions">
              <button
                className="primary"
                disabled={setup.phase === 'testing' || !urlInput.trim()}
                onClick={() => void startTest()}
              >
                {setup.phase === 'testing' ? 'Connecting…' : 'Connect'}
              </button>
            </div>
          </div>
        )}

        {setup.phase === 'checklist' && (
          <div className="ds-setup__step">
            <div className="ds-setup__success">Connected to <strong>{setup.url}</strong></div>
            <label className="ds-field-label">Content types to include</label>
            {setup.contentTypes.map((t) => (
              <label key={t.restBase} className="ds-type-row">
                <input
                  type="checkbox"
                  checked={checkedTypes.has(t.restBase)}
                  onChange={(e) => {
                    const next = new Set(checkedTypes);
                    if (e.target.checked) next.add(t.restBase); else next.delete(t.restBase);
                    setCheckedTypes(next);
                  }}
                />
                <span>{t.label}</span>
                <code className="ds-type-rest">{t.restBase}</code>
              </label>
            ))}
            <div className="ds-setup__actions">
              <button className="ghost" onClick={() => setSetup({ phase: 'url' })}>Back</button>
              <button
                className="primary"
                onClick={() => void confirmSetup()}
              >
                Save
              </button>
            </div>
          </div>
        )}

        {setup.phase === 'saving' && (
          <div className="ds-setup__step props-empty">Saving…</div>
        )}
      </div>
    );
  }

  // ── Sources list ─────────────────────────────────────────────────────────

  if (sources.length === 0) {
    return (
      <div className="panel__body__view props-empty">
        No data sources configured.
        <div style={{ marginTop: 10 }}>
          <button className="primary" onClick={() => { setAdding(true); setSetup({ phase: 'url' }); setUrlInput(''); setLabelInput(''); setCheckedTypes(new Set()); }}>
            Add WordPress source
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="panel__body__view">
      {sources.map((source) => {
        const label = source.label || new URL(source.url).hostname;
        const isConnected = source.enabled !== false;
        const needsSync = isConnected && source.contentTypes.length === 0;

        // URL edit row
        if (urlEditId === source.id) {
          return (
            <div key={source.id} className="ds-card ds-card--editing">
              {urlEditError && (
                <div className="ds-inline-error" role="alert">
                  <WarnIcon size={12} /> {errorMessage(urlEditError)}
                </div>
              )}
              <input
                className="ds-url-input"
                type="url"
                autoFocus
                value={urlEditInput}
                disabled={urlEditPhase === 'testing' || urlEditPhase === 'saving'}
                onChange={(e) => setUrlEditInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void commitUrlEdit(source.id);
                  if (e.key === 'Escape') cancelUrlEdit();
                }}
              />
              <div className="ds-card__actions">
                <button
                  className="ghost"
                  title="Save URL"
                  disabled={urlEditPhase === 'testing' || urlEditPhase === 'saving'}
                  onClick={() => void commitUrlEdit(source.id)}
                >
                  {urlEditPhase === 'testing' ? 'Testing…' : urlEditPhase === 'saving' ? 'Saving…' : <CheckIcon size={13} />}
                </button>
                <button className="ghost" title="Cancel" onClick={cancelUrlEdit}>
                  <CloseIcon size={13} />
                </button>
              </div>
            </div>
          );
        }

        return (
          <div key={source.id} className={`ds-card ${isConnected ? 'ds-card--connected' : 'ds-card--disconnected'}`}>
            <div className="ds-card__header">
              <span className="ds-card__label">{label}</span>
              {!isConnected && <span className="badge ds-badge--disconnected">disconnected</span>}
            </div>
            <div className="ds-card__url">{source.url}</div>
            {isConnected && (
              <div className="ds-card__meta">
                {source.contentTypes.length === 1
                  ? '1 content type'
                  : `${source.contentTypes.length} content types`}
              </div>
            )}
            {!isConnected && source.contentTypes.length > 0 && (
              <div className="ds-card__meta ds-card__meta--muted">
                {source.contentTypes.map((t) => t.label).join(', ')}
              </div>
            )}

            {needsSync && (
              <div className="ds-sync-needed" role="status">
                Content types not configured — run Sync to discover them.
              </div>
            )}

            <div className="ds-card__actions">
              {isConnected && (
                <>
                  <button
                    className="ghost"
                    title="Sync content types"
                    onClick={() => void syncSource(source.id)}
                  >
                    <RefreshIcon size={13} />
                  </button>
                  <button
                    className="ghost"
                    title="Edit URL"
                    onClick={() => beginUrlEdit(source)}
                  >
                    <PencilIcon size={13} />
                  </button>
                  <button
                    className="ghost"
                    title="Manage content types"
                    onClick={() => openTypeManager(source)}
                  >
                    <GearIcon size={13} />
                    <ChevronRightIcon size={10} />
                  </button>
                  <button
                    className="ghost"
                    title="Disconnect"
                    onClick={() => void disconnect(source.id)}
                  >
                    Disconnect
                  </button>
                  {onOpenCms && (
                    <button
                      className="ghost"
                      title="View in CMS"
                      onClick={onOpenCms}
                    >
                      <ExternalIcon size={13} />
                    </button>
                  )}
                </>
              )}
              {!isConnected && (
                <>
                  <button className="primary" onClick={() => void reconnect(source.id)}>
                    Reconnect
                  </button>
                  <button
                    className="ghost ds-btn--danger"
                    title="Remove source"
                    onClick={() => void removeFull(source.id, label)}
                  >
                    <TrashIcon size={13} />
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
