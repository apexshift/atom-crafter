import React, { useRef, useState } from 'react';
import { useExternalSync, useFocusOnMount, useLoad, useSubscription } from '../../framework/index.ts';
import type { LayerUpgradeFile, LayerUpgradeFileKind, LayerUpgradePreview } from '../../../shared/ipcContracts.ts';
import { layerPreviewPlan, type LayerPreviewMode, type LayerPreviewReport } from '../../../shared/layerPreview.ts';
import { LayerPreviewControls } from './LayerPreviewControls.tsx';
import {
  LAYER_UPGRADE_LABEL,
  applyUpgrade,
  declineUpgrade,
  planUpgrade,
  type LayerPreviewDeps,
  type LayerUpgradeDeps,
} from './layerUpgradeSteps.ts';

export type DialogOutcome = 'applied' | 'declined' | 'later';

const KIND_HINT: Record<LayerUpgradeFileKind, string> = {
  stylesheet: 'Stylesheet, wrapped in ac.shared',
  astro: 'Style blocks, wrapped in ac.shared',
  framework: 'Design system, imported into ac.framework',
  wrapper: 'New file that imports third-party CSS into ac.framework',
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function emptyText(preview: LayerUpgradePreview): string {
  return preview.marker === 1 ? 'This project already uses cascade layers.' : 'There is nothing to upgrade.';
}

type FileRowProps = { file: LayerUpgradeFile; ticked: boolean; onToggle: (path: string, ticked: boolean) => void };

function FileRow({ file, ticked, onToggle }: FileRowProps) {
  return (
    <li>
      <label className="check-row layer-upgrade-file">
        <input
          type="checkbox"
          aria-label={file.path}
          checked={ticked}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onToggle(file.path, e.target.checked)}
        />
        <span className="layer-upgrade-file-text">
          <code>{file.path}</code>
          <em>{KIND_HINT[file.kind]}</em>
        </span>
      </label>
    </li>
  );
}

type DialogDeps = LayerUpgradeDeps & LayerPreviewDeps;

export function LayerUpgradeDialog({ deps, onClose }: { deps: DialogDeps; onClose: (outcome: DialogOutcome) => void }) {
  const [unticked, setUnticked] = useState<readonly string[]>([]);
  const [mode, setMode] = useState<LayerPreviewMode>('after');
  const [report, setReport] = useState<LayerPreviewReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const laterRef = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<LayerUpgradePreview | null>(null);
  const state = useLoad(() => planUpgrade(unticked), [unticked]);
  if (state.status === 'ready' && state.value !== preview) setPreview(state.value);
  const error = failure ?? (state.status === 'error' ? errorText(state.error) : null);
  const plan = preview && preview.files.length > 0 ? layerPreviewPlan(preview.files) : null;
  const planKey = plan ? JSON.stringify(plan) : null;

  useFocusOnMount(laterRef);
  useSubscription(() => deps.onPreviewReport(setReport), []);
  useExternalSync(() => {
    if (plan) deps.showPreview(plan, mode);
  }, [planKey, mode]);
  useExternalSync(() => () => deps.clearPreview(), []);

  const close = (outcome: DialogOutcome) => {
    deps.clearPreview();
    onClose(outcome);
  };

  const showPage = (path: string) => {
    setReport(null);
    deps.selectPage(path);
  };

  const toggle = (path: string, ticked: boolean) => {
    setFailure(null);
    setReport(null);
    setUnticked((prev) => (ticked ? prev.filter((p) => p !== path) : [...prev, path]));
  };

  const run = async (work: () => Promise<void>, outcome: DialogOutcome) => {
    setBusy(true);
    setFailure(null);
    deps.clearPreview();
    try {
      await work();
      onClose(outcome);
    } catch (e) {
      setFailure(errorText(e));
      setBusy(false);
      if (plan) deps.showPreview(plan, mode);
    }
  };

  const apply = () => {
    if (!preview) return;
    void run(async () => {
      await applyUpgrade(deps, preview.writes);
      deps.showToast('Styles now use cascade layers. Undo reverses the upgrade.', 'success');
    }, 'applied');
  };

  return (
    <div
      className="modal layer-upgrade-dialog"
      role="dialog"
      aria-modal="false"
      aria-label={LAYER_UPGRADE_LABEL}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || busy) return;
        e.stopPropagation();
        close('later');
      }}
    >
      <div className="modal-header">{LAYER_UPGRADE_LABEL}</div>
      <div className="modal-body">
        <p className="layer-upgrade-lead">
          Each ticked file starts with the layer order line, and its rules move into ac.shared, so an element class
          wins over shared styles. An unticked file stays unlayered. Undo reverses the whole upgrade.
        </p>
        {state.status === 'loading' && !preview && <p className="layer-upgrade-lead">Reading the project styles…</p>}
        {preview && preview.files.length === 0 && <p className="layer-upgrade-lead">{emptyText(preview)}</p>}
        {preview && preview.files.length > 0 && (
          <ul className="layer-upgrade-files" aria-label="Files to upgrade">
            {preview.files.map((file) => (
              <FileRow key={file.path} file={file} ticked={!unticked.includes(file.path)} onToggle={toggle} />
            ))}
          </ul>
        )}
        {preview && preview.files.length > 0 && (
          <LayerPreviewControls deps={deps} mode={mode} report={report} onMode={setMode} onPage={showPage} />
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="modal-footer">
        {preview?.marker === null && (
          <button type="button" disabled={busy} onClick={() => void run(declineUpgrade, 'declined')}>
            Never ask
          </button>
        )}
        <button type="button" ref={laterRef} disabled={busy} onClick={() => close('later')}>
          Not now
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || state.status !== 'ready' || !preview || preview.writes.length === 0}
          onClick={apply}
        >
          Apply
        </button>
      </div>
    </div>
  );
}
