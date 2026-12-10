// consumer: DataSourcesPanel only — its add-source flow.
// Data Sources panel: the "Add WordPress source" flow — enter a URL, test the
// connection, pick content types, save.
//
// State lives in a hook the panel calls, not in the view: the panel swaps in a
// Loading view on every refresh, and the flow must survive that.

import { useState } from 'react';
import { ipc } from '../../platform/ipc';
import type { ShowToast } from '../../../engine/page/pageModel.ts';
import { CloseIcon, WarnIcon } from '../../primitives/icons/index.ts';
import {
  errorMessage,
  isValidUrl,
  type ContentTypeRef,
  type WpErrorKind,
} from './dataSourcesModel.ts';

type SetupStep =
  | { phase: 'url'; error?: WpErrorKind | null }
  | { phase: 'testing' }
  | { phase: 'checklist'; url: string; contentTypes: ContentTypeRef[] }
  | { phase: 'saving' };

export function useDataSourceSetup(showToast: ShowToast, onSaved: () => void) {
  const [adding, setAdding] = useState(false);
  const [setup, setSetup] = useState<SetupStep>({ phase: 'url' });
  const [urlInput, setUrlInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [checkedTypes, setCheckedTypes] = useState<Set<string>>(new Set());

  const reset = (open: boolean) => {
    setAdding(open);
    setSetup({ phase: 'url' });
    setUrlInput('');
    setLabelInput('');
    setCheckedTypes(new Set());
  };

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
    reset(false);
    onSaved();
  };

  return {
    adding,
    setup,
    urlInput,
    labelInput,
    checkedTypes,
    begin: () => reset(true),
    cancel: () => reset(false),
    back: () => setSetup({ phase: 'url' }),
    setUrlInput,
    setLabelInput,
    setCheckedTypes,
    startTest,
    confirmSetup,
  };
}

export type DataSourceSetupFlow = ReturnType<typeof useDataSourceSetup>;

export default function DataSourceSetup({ flow }: { flow: DataSourceSetupFlow }) {
  const { setup, urlInput, labelInput, checkedTypes } = flow;
  return (
    <div className="panel__body__view ds-setup">
      <div className="ds-setup__head">
        <span className="ds-setup__title">Add WordPress source</span>
        <button className="ghost" title="Cancel" onClick={flow.cancel}>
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
            onChange={(e) => flow.setUrlInput(e.target.value)}
            disabled={setup.phase === 'testing'}
            onKeyDown={(e) => { if (e.key === 'Enter') void flow.startTest(); }}
          />
          <label className="ds-field-label">Label (optional)</label>
          <input
            className="ds-label-input"
            type="text"
            placeholder="My WordPress site"
            value={labelInput}
            onChange={(e) => flow.setLabelInput(e.target.value)}
            disabled={setup.phase === 'testing'}
          />
          <div className="ds-setup__actions">
            <button
              className="primary"
              disabled={setup.phase === 'testing' || !urlInput.trim()}
              onClick={() => void flow.startTest()}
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
                  flow.setCheckedTypes(next);
                }}
              />
              <span>{t.label}</span>
              <code className="ds-type-rest">{t.restBase}</code>
            </label>
          ))}
          <div className="ds-setup__actions">
            <button className="ghost" onClick={flow.back}>Back</button>
            <button
              className="primary"
              onClick={() => void flow.confirmSetup()}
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
