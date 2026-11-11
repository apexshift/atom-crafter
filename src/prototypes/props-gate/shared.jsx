// PROTOTYPE (throwaway) — shared presentational bits for #385. Not a layout.

import React from 'react';

const RAIL_CORE = [
  { id: 'pages', label: 'Pg' },
  { id: 'navigator', label: 'Nv' },
  { id: 'layouts', label: 'Ly' },
  { id: 'components', label: 'Cm' },
  { id: 'assets', label: 'As' },
];

export function ScenarioBar({ scenarios, current, onPick, blurb }) {
  return (
    <div className="pgate-scenarios">
      <div className="pgate-scenarios-row">
        {scenarios.map((s) => (
          <button
            key={s.id}
            type="button"
            className={current === s.id ? 'on' : ''}
            onClick={() => onPick(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="pgate-scenarios-blurb">{blurb}</p>
    </div>
  );
}

export function StateDump({ snapshot, extra }) {
  const rows = { ...snapshot, ...(extra || {}) };
  return (
    <pre className="pgate-state">
      {Object.entries(rows)
        .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
        .join('\n')}
    </pre>
  );
}

export function PropSchemaPanel({ schema, emptyHint }) {
  if (!schema) {
    return <div className="pgate-empty">{emptyHint || 'Prop schema unavailable.'}</div>;
  }
  return (
    <div className="pgate-schema">
      <div className="pgate-section-head">
        <span>Prop schema · {schema.owner}</span>
        <button type="button" className="ghost" title="Add prop">+</button>
      </div>
      <ul className="pgate-prop-list">
        {schema.props.map((p) => (
          <li key={p.id} className="pgate-prop-row">
            <div className="pgate-prop-name">
              {p.name}
              {p.required ? <span className="pgate-req">*</span> : null}
            </div>
            <div className="pgate-prop-type">{p.type}</div>
            <div className="pgate-prop-default">{p.defaultVal || '—'}</div>
          </li>
        ))}
      </ul>
      <p className="pgate-hint">Add / reorder / rename live here — definition side only.</p>
    </div>
  );
}

export function InstanceSettings({ instance, selection, openLabel }) {
  const title = selection?.kind === 'instance'
    ? `${selection.name} instance props`
    : selection?.kind === 'root'
      ? `${selection.name} (root — pick a child for instance props)`
      : 'Instance props';

  return (
    <div className="pgate-settings-body">
      <div className="pgate-settings-subject">
        <span className="pgate-dot is-instance" />
        <code>{selection?.tag || openLabel}</code>
      </div>
      <div className="pgate-section-head">
        <span>{title}</span>
      </div>
      {!instance ? (
        <div className="pgate-empty">
          {selection?.kind === 'root'
            ? 'Select a child instance to edit its bindings in this file.'
            : 'Select a component to edit its instance props.'}
        </div>
      ) : (
        <div className="pgate-fields">
          {instance.props.map((p) => (
            <label key={p.id} className="pgate-field">
              <span className="pgate-field-label">{p.name}</span>
              <span className="pgate-field-type">{p.type}</span>
              <input
                readOnly
                value={String(instance.values[p.name] ?? '')}
              />
            </label>
          ))}
        </div>
      )}
      <p className="pgate-hint">No Props | Content toggle — Settings is always instance bindings.</p>
    </div>
  );
}

export function CanvasMock({ scenario, onDrill }) {
  const { selection, openLabel, stack, openKind } = scenario;
  return (
    <div className="pgate-canvas">
      <div className="pgate-crumbs">
        {stack.map((f, i) => (
          <React.Fragment key={f}>
            {i > 0 ? <span className="pgate-crumb-sep">/</span> : null}
            <span className={i === stack.length - 1 ? 'pgate-crumb last' : 'pgate-crumb'}>{f}</span>
          </React.Fragment>
        ))}
      </div>
      <div className="pgate-artboard">
        <div className={`pgate-node${selection?.name === 'Button' || openLabel === 'Button.astro' ? ' on' : ''}`}>
          <header>
            <strong>{openKind === 'page' ? '<Button title="Go">' : 'Button.astro'}</strong>
            {openKind === 'page' && selection?.name === 'Button' ? (
              <button type="button" onClick={() => onDrill?.('drilled-button')}>Drill in ↘</button>
            ) : null}
          </header>
          <div className={`pgate-node nested${selection?.name === 'Icon' || openLabel === 'Icon.astro' ? ' on' : ''}`}>
            <span>&lt;Icon name="arrow" /&gt;</span>
            {openLabel === 'Button.astro' && selection?.name !== 'Icon' ? (
              <button type="button" onClick={() => onDrill?.('nested-select')}>Select</button>
            ) : null}
            {openLabel === 'Button.astro' && selection?.name === 'Icon' ? (
              <button type="button" onClick={() => onDrill?.('drilled-icon')}>Drill in ↘</button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Atom Crafter rail: Settings/Style sit opposite the navigator rail. */
export function Shell({
  leftTab,
  onLeftTab,
  railExtra,
  leftPane,
  rightTabs,
  rightTab,
  onRightTab,
  rightPane,
  canvas,
  banner,
}) {
  const tabs = [...RAIL_CORE];
  if (railExtra) tabs.splice(2, 0, railExtra); // after navigator, like the parity gate Properties placement

  return (
    <div className="pgate-shell">
      {banner}
      <div className="pgate-main">
        {/* Settings / Style — screen-left in Atom Crafter */}
        <div className="pgate-panel pgate-settings">
          <div className="pgate-rtabs">
            {rightTabs.map((t) => (
              <button
                key={t}
                type="button"
                className={rightTab === t ? 'on' : ''}
                onClick={() => onRightTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="pgate-pane">
            {rightTab === 'Settings' ? rightPane : (
              <div className="pgate-empty">Style panel (existing)</div>
            )}
          </div>
        </div>

        <div className="pgate-center">{canvas}</div>

        {/* Navigator rail — screen-right; code calls this "left" panel */}
        <div className="pgate-panel pgate-nav">
          <div className="pgate-nav-body">
            {leftTab ? leftPane : (
              <div className="pgate-empty muted">Rail tab collapsed</div>
            )}
          </div>
          <div className="pgate-rail" role="toolbar" aria-label="Panels">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.title || t.id}
                className={`pgate-rail-btn${leftTab === t.id ? ' on' : ''}${t.emphasis ? ' emphasis' : ''}`}
                onClick={() => onLeftTab(leftTab === t.id ? null : t.id)}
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

export function NavigatorStub({ openLabel, selection }) {
  return (
    <div className="pgate-nav-stub">
      <div className="pgate-section-head"><span>Navigator</span></div>
      <ul>
        <li className={openLabel.endsWith('Button.astro') && selection?.kind === 'root' ? 'on' : ''}>
          Button
        </li>
        <li className={selection?.name === 'Icon' ? 'on' : ''} style={{ paddingLeft: 16 }}>
          Icon
        </li>
      </ul>
    </div>
  );
}
