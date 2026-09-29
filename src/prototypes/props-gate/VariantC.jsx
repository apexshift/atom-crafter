// Variant C — Dual-focus clarity for nested selections.
// Stacki rail gate, plus explicit "definition vs placement" chrome so nested
// cases don't feel like the schema flipped. Settings shows a trail and an
// "Open … schema" drill affordance when the selection has its own definition.
import React, { useEffect, useState } from 'react';
import {
  CanvasMock,
  NavigatorStub,
  PropSchemaPanel,
  Shell,
} from './shared.jsx';

export const NAME = 'Dual-focus trail + Open schema';
export const PITCH =
  'Nested case made obvious: left = open file’s prop schema; Settings trails definition › instance and offers drill.';

function DualSettings({ scenario, instance, onOpenSchema }) {
  const { selection, openLabel, stack } = scenario;
  const canOpen =
    selection?.kind === 'instance' &&
    (selection.name === 'Button' || selection.name === 'Icon');

  return (
    <div className="pgate-settings-body">
      <div className="pgate-trail">
        <span className="pgate-trail-seg def">{openLabel}</span>
        <span className="pgate-trail-sep">›</span>
        <span className="pgate-trail-seg inst">
          {selection?.kind === 'instance'
            ? `${selection.name} instance`
            : 'file root'}
        </span>
      </div>

      <div className="pgate-section-head">
        <span>
          {selection?.kind === 'instance'
            ? `Instance props · ${selection.name}`
            : 'Instance props'}
        </span>
        {canOpen ? (
          <button
            type="button"
            className="pgate-open-schema"
            onClick={() => onOpenSchema(selection.name)}
          >
            Open {selection.name} schema ↘
          </button>
        ) : null}
      </div>

      {!instance ? (
        <div className="pgate-empty">
          Select a child to edit its bindings in {openLabel}.
        </div>
      ) : (
        <div className="pgate-fields">
          {instance.props.map((p) => (
            <label key={p.id} className="pgate-field">
              <span className="pgate-field-label">{p.name}</span>
              <span className="pgate-field-type">{p.type}</span>
              <input readOnly value={String(instance.values[p.name] ?? '')} />
            </label>
          ))}
        </div>
      )}

      <p className="pgate-hint">
        Edit stack: {stack.join(' → ')}. Left rail still authors only {openLabel}.
      </p>
    </div>
  );
}

export default function VariantC({ model }) {
  const { scenario, schema, instance, gateOpen, setScenario } = model;
  const [leftTab, setLeftTab] = useState('navigator');
  const [rightTab, setRightTab] = useState('Settings');

  useEffect(() => {
    if (!gateOpen && leftTab === 'properties') setLeftTab('navigator');
  }, [gateOpen, leftTab]);

  const openSchema = (name) => {
    if (name === 'Button') setScenario('drilled-button');
    if (name === 'Icon') setScenario('drilled-icon');
    setLeftTab('properties');
  };

  const leftPane =
    leftTab === 'properties' ? (
      <div>
        <div className="pgate-schema-owner">
          Authoring <code>{scenario.openLabel}</code>
          {scenario.selection?.kind === 'instance' ? (
            <span className="pgate-schema-note">
              {' '}— selection is {scenario.selection.name}; schema does not follow it
            </span>
          ) : null}
        </div>
        <PropSchemaPanel schema={schema} />
      </div>
    ) : (
      <NavigatorStub openLabel={scenario.openLabel} selection={scenario.selection} />
    );

  return (
    <Shell
      leftTab={leftTab}
      onLeftTab={setLeftTab}
      railExtra={
        gateOpen
          ? { id: 'properties', label: 'Pr', title: 'Properties (K)' }
          : null
      }
      leftPane={leftPane}
      rightTabs={['Settings', 'Style']}
      rightTab={rightTab}
      onRightTab={setRightTab}
      rightPane={
        <DualSettings
          scenario={scenario}
          instance={instance}
          onOpenSchema={openSchema}
        />
      }
      canvas={<CanvasMock scenario={scenario} onDrill={setScenario} />}
      banner={
        <div className="pgate-banner">
          <strong>C · {NAME}</strong>
          <span>{PITCH}</span>
        </div>
      }
    />
  );
}
