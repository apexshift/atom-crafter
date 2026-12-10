// consumer: DataSourcesPanel only — its content-type manager.
// Data Sources panel: one source's content-type manager — tick types in or
// out (saved immediately), or re-discover them from the server.
//
// State lives in a hook the panel calls, not in the view: the panel swaps in a
// Loading view on every refresh (including the one each toggle triggers), and
// the manager's list must survive that.

import { useState } from 'react';
import { ipc, type WpSourceEntry } from '../../platform/ipc';
import type { ShowToast } from '../../../engine/page/pageModel.ts';
import { ChevronLeftIcon, RefreshIcon } from '../../primitives/icons/index.ts';
import type { ContentTypeRef } from './dataSourcesModel.ts';

type TypeManagerMode = 'closed' | 'open' | 'refreshing';

export function useTypeManager(
  sources: WpSourceEntry[],
  showToast: ShowToast,
  onChanged: () => void,
) {
  const [id, setId] = useState<string | null>(null);
  const [mode, setMode] = useState<TypeManagerMode>('closed');
  const [types, setTypes] = useState<ContentTypeRef[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  const open = (source: WpSourceEntry) => {
    setId(source.id);
    setTypes(source.contentTypes);
    setChecked(new Set(source.contentTypes.map((t) => t.restBase)));
    setMode('open');
  };

  const close = () => {
    setId(null);
    setMode('closed');
  };

  const toggleType = async (sourceId: string, restBase: string, on: boolean) => {
    const next = new Set(checked);
    if (on) next.add(restBase); else next.delete(restBase);
    setChecked(next);
    const selected = types.filter((t) => next.has(t.restBase));
    const source = sources.find((s) => s.id === sourceId);
    if (!source) return;
    await ipc.wordpress.save({ id: sourceId, url: source.url, contentTypes: selected });
    onChanged();
  };

  const refreshTypes = async (sourceId: string) => {
    const source = sources.find((s) => s.id === sourceId);
    if (!source) return;
    setMode('refreshing');
    const result = await ipc.wordpress.test({ url: source.url });
    if (!result.ok || !result.value.ok) {
      showToast('Could not refresh types — connection failed.', 'error');
      setMode('open');
      return;
    }
    const all = result.value.contentTypes;
    const nextChecked = new Set(checked);
    for (const t of all) {
      if (!types.some((e) => e.restBase === t.restBase)) {
        nextChecked.add(t.restBase);
      }
    }
    setTypes(all);
    setChecked(nextChecked);
    setMode('open');
  };

  return { id, mode, types, checked, open, close, toggleType, refreshTypes };
}

export type TypeManager = ReturnType<typeof useTypeManager>;

export default function DataSourceTypeManager({
  manager,
  sourceId,
  source,
}: {
  manager: TypeManager;
  sourceId: string;
  /** The source as currently loaded; undefined if it has gone away. */
  source: WpSourceEntry | undefined;
}) {
  const { mode, types, checked } = manager;
  return (
    <div className="panel__body__view ds-type-manager">
      <div className="ds-type-manager__head">
        <button className="ghost" title="Back" onClick={manager.close}>
          <ChevronLeftIcon size={14} />
        </button>
        <span className="ds-type-manager__title">Content types</span>
        <button
          className="ghost"
          title="Refresh types from server"
          disabled={mode === 'refreshing'}
          onClick={() => void manager.refreshTypes(sourceId)}
        >
          <RefreshIcon size={14} />
        </button>
      </div>
      {types.map((t) => (
        <label key={t.restBase} className="ds-type-row">
          <input
            type="checkbox"
            checked={checked.has(t.restBase)}
            onChange={(e) => void manager.toggleType(sourceId, t.restBase, e.target.checked)}
          />
          <span>{t.label}</span>
          <code className="ds-type-rest">{t.restBase}</code>
        </label>
      ))}
      {types.length === 0 && (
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
