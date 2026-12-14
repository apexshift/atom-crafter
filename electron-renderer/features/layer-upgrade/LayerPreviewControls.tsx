import React from 'react';
import type { ChangedElement, LayerPreviewMode, LayerPreviewReport } from '../../../shared/layerPreview.ts';
import type { LayerPreviewDeps } from './layerUpgradeSteps.ts';

type Props = {
  deps: LayerPreviewDeps;
  mode: LayerPreviewMode;
  report: LayerPreviewReport | null;
  onMode: (mode: LayerPreviewMode) => void;
  onPage: (path: string) => void;
};

const MODES: { mode: LayerPreviewMode; label: string }[] = [
  { mode: 'before', label: 'Before' },
  { mode: 'after', label: 'After' },
];

function ChangedRow({ element }: { element: ChangedElement }) {
  return (
    <li>
      <code>{element.label}</code>
      <ul>
        {element.changes.map((c) => (
          <li key={c.prop}>
            {c.prop}: {c.before} → {c.after}
          </li>
        ))}
      </ul>
    </li>
  );
}

function ChangedList({ report }: { report: LayerPreviewReport | null }) {
  if (!report) return <p className="layer-upgrade-lead">Comparing styles on this page…</p>;
  if (report.changed.length === 0) return <p className="layer-upgrade-lead">No element changes on this page.</p>;
  return (
    <ul className="layer-upgrade-changes">
      {report.changed.map((element, i) => (
        <ChangedRow key={`${element.path ?? ''}:${i}`} element={element} />
      ))}
    </ul>
  );
}

export function LayerPreviewControls({ deps, mode, report, onMode, onPage }: Props) {
  const known = deps.pages.some((p) => p.path === deps.pagePath);
  return (
    <div className="layer-upgrade-preview">
      <div className="layer-upgrade-preview-bar">
        <div className="layer-upgrade-modes" role="group" aria-label="Preview">
          {MODES.map((m) => (
            <button key={m.mode} type="button" aria-pressed={mode === m.mode} onClick={() => onMode(m.mode)}>
              {m.label}
            </button>
          ))}
        </div>
        <label className="layer-upgrade-page">
          Page
          <select
            value={known ? (deps.pagePath ?? '') : ''}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onPage(e.target.value)}
          >
            {!known && (
              <option value="" disabled>
                Choose a page
              </option>
            )}
            {deps.pages.map((p) => (
              <option key={p.path} value={p.path}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section aria-label="Changed elements">
        <h3 className="layer-upgrade-changes-title">
          Changed elements{report ? ` (${report.changed.length})` : ''}
        </h3>
        <ChangedList report={report} />
      </section>
    </div>
  );
}
