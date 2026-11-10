// Variant D — Ephemeral schema column (no Properties rail icon).
// Rail stays as today. While drilled into a component/layout, a third column
// appears between canvas and navigator with the prop schema. Leaving the
// definition dismisses it. Improves props-gate by avoiding a transient rail tab.
import React, { useState } from 'react';
import {
  CanvasMock,
  InstanceSettings,
  NavigatorStub,
  PropSchemaPanel,
} from './shared.jsx';

export const NAME = 'Ephemeral schema column';
export const PITCH =
  'No new rail tab: drill-in inserts a Prop schema column; leave and it vanishes. Settings stays instance-only.';

export default function VariantD({ model }) {
  const { scenario, schema, instance, gateOpen, setScenario } = model;
  const [leftTab, setLeftTab] = useState('navigator');
  const [rightTab, setRightTab] = useState('Settings');
  const [schemaCollapsed, setSchemaCollapsed] = useState(false);

  const showSchemaCol = gateOpen && !schemaCollapsed;

  return (
    <div className="pgate-shell">
      <div className="pgate-banner">
        <strong>D · {NAME}</strong>
        <span>{PITCH}</span>
        <span className="pgate-banner-gate">
          Schema column: {gateOpen ? (schemaCollapsed ? 'collapsed' : 'open') : 'absent'}
        </span>
      </div>

      <div className={`pgate-main${showSchemaCol ? ' with-schema-col' : ''}`}>
        <div className="pgate-panel pgate-settings">
          <div className="pgate-rtabs">
            {['Settings', 'Style'].map((t) => (
              <button
                key={t}
                type="button"
                className={rightTab === t ? 'on' : ''}
                onClick={() => setRightTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="pgate-pane">
            {rightTab === 'Settings' ? (
              <InstanceSettings
                instance={instance}
                selection={scenario.selection}
                openLabel={scenario.openLabel}
              />
            ) : (
              <div className="pgate-empty">Style panel (existing)</div>
            )}
          </div>
        </div>

        <div className="pgate-center">
          <CanvasMock scenario={scenario} onDrill={setScenario} />
        </div>

        {gateOpen ? (
          showSchemaCol ? (
            <div className="pgate-panel pgate-schema-col">
              <div className="pgate-section-head">
                <span>Prop schema</span>
                <button
                  type="button"
                  className="ghost"
                  title="Collapse"
                  onClick={() => setSchemaCollapsed(true)}
                >
                  ×
                </button>
              </div>
              <PropSchemaPanel schema={schema} />
            </div>
          ) : (
            <button
              type="button"
              className="pgate-schema-chip"
              onClick={() => setSchemaCollapsed(false)}
            >
              Prop schema · {schema?.owner}
            </button>
          )
        ) : null}

        <div className="pgate-panel pgate-nav">
          <div className="pgate-nav-body">
            {leftTab ? (
              <NavigatorStub openLabel={scenario.openLabel} selection={scenario.selection} />
            ) : (
              <div className="pgate-empty muted">Rail tab collapsed</div>
            )}
          </div>
          <div className="pgate-rail" role="toolbar" aria-label="Panels">
            {[
              { id: 'pages', label: 'Pg' },
              { id: 'navigator', label: 'Nv' },
              { id: 'layouts', label: 'Ly' },
              { id: 'components', label: 'Cm' },
              { id: 'assets', label: 'As' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.id}
                className={`pgate-rail-btn${leftTab === t.id ? ' on' : ''}`}
                onClick={() => setLeftTab(leftTab === t.id ? null : t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
