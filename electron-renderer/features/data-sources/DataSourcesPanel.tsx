// consumer: Manager rail panel — WordPress headless data sources management
import React, { useCallback, useState } from 'react';
import { useSubscription } from '../../framework';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import { ipc, type WpSourceEntry } from '../../platform/ipc';
import { confirmDialog } from '../../primitives/ui/ConfirmDialog.tsx';
import type { ShowToast } from '../../../engine/page/pageModel.ts';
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
  WarnIcon,
} from '../../primitives/icons/index.ts';
import { errorMessage, isValidUrl, type WpErrorKind } from './dataSourcesModel.ts';
import DataSourceSetup, { useDataSourceSetup } from './DataSourceSetup.tsx';
import DataSourceTypeManager, { useTypeManager } from './DataSourceTypeManager.tsx';

interface DataSourcesPanelProps {
  project: { path: string };
  showToast: ShowToast;
  onOpenCms?: () => void;
  onUpgradeStyles?: () => void;
}

function ProjectStyles({ onUpgradeStyles }: { onUpgradeStyles: () => void }) {
  return (
    <section aria-label="Project styles" style={{ marginTop: 16 }}>
      <button type="button" onClick={onUpgradeStyles}>
        Upgrade styles to cascade layers…
      </button>
    </section>
  );
}

// ── URL edit state ───────────────────────────────────────────────────────────

type UrlEditPhase = 'idle' | 'editing' | 'testing' | 'saving';

// ── Main component ───────────────────────────────────────────────────────────

export default function DataSourcesPanel({ project, showToast, onOpenCms, onUpgradeStyles }: DataSourcesPanelProps) {
  const [sources, setSources] = useState<WpSourceEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Per-source: URL edit
  const [urlEditId, setUrlEditId] = useState<string | null>(null);
  const [urlEditInput, setUrlEditInput] = useState('');
  const [urlEditPhase, setUrlEditPhase] = useState<UrlEditPhase>('idle');
  const [urlEditError, setUrlEditError] = useState<WpErrorKind | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const result = await ipc.wordpress.readSources();
    setLoading(false);
    // Typed by the bridge contract; main decodes sources.json before sending it.
    if (result.ok) setSources(result.value.sources);
  }, []);

  useSubscription(() => {
    void refresh();
    return ipc.wordpress.onChanged(() => void refresh());
  }, [refresh]);

  // Setup flow for adding a new source, and the per-source type manager.
  const setupFlow = useDataSourceSetup(showToast, () => void refresh());
  const typeManager = useTypeManager(sources, showToast, () => void refresh());

  usePanelViewHead(
    <h2>Data Sources</h2>,
    !setupFlow.adding ? (
      <button className="ghost" title="Add WordPress source" onClick={setupFlow.begin}>
        <PlusIcon size={14} />
      </button>
    ) : undefined,
  );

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

  if (typeManager.id !== null && typeManager.mode !== 'closed') {
    return (
      <DataSourceTypeManager
        manager={typeManager}
        sourceId={typeManager.id}
        source={sources.find((s) => s.id === typeManager.id)}
      />
    );
  }

  // ── Setup flow view ───────────────────────────────────────────────────────

  if (setupFlow.adding) {
    return <DataSourceSetup flow={setupFlow} />;
  }


  // ── Sources list ─────────────────────────────────────────────────────────

  if (sources.length === 0) {
    return (
      <div className="panel__body__view props-empty">
        No data sources configured.
        <div style={{ marginTop: 10 }}>
          <button className="primary" onClick={setupFlow.begin}>
            Add WordPress source
          </button>
        </div>
        {onUpgradeStyles && <ProjectStyles onUpgradeStyles={onUpgradeStyles} />}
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
                    onClick={() => typeManager.open(source)}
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
      {onUpgradeStyles && <ProjectStyles onUpgradeStyles={onUpgradeStyles} />}
    </div>
  );
}
