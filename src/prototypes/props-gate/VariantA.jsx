// Variant A — Faithful props-parity gate in Atom Crafter chrome.
// Properties (K) appears on the navigator rail only while drilled into a
// component/layout. Drill-in does NOT auto-open it. Settings = instance only.
import React, { useEffect, useState } from 'react';
import {
  CanvasMock,
  InstanceSettings,
  NavigatorStub,
  PropSchemaPanel,
  Shell,
} from './shared.jsx';

export const NAME = 'Faithful props-parity';
export const PITCH =
  'Properties rail tab unlocks on drill-in; you open it yourself (K). Settings never toggles.';

export default function VariantA({ model }) {
  const { scenario, schema, instance, gateOpen, setScenario } = model;
  const [leftTab, setLeftTab] = useState('navigator');
  const [rightTab, setRightTab] = useState('Settings');

  // Leaving a definition forces Properties closed — props-gate behaviour.
  useEffect(() => {
    if (!gateOpen && leftTab === 'properties') setLeftTab('navigator');
  }, [gateOpen, leftTab]);

  const leftPane =
    leftTab === 'properties' ? (
      <PropSchemaPanel
        schema={schema}
        emptyHint="Open a component or layout file to edit its prop schema."
      />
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
        <InstanceSettings
          instance={instance}
          selection={scenario.selection}
          openLabel={scenario.openLabel}
        />
      }
      canvas={<CanvasMock scenario={scenario} onDrill={setScenario} />}
      banner={
        <div className="pgate-banner">
          <strong>A · {NAME}</strong>
          <span>{PITCH}</span>
          <span className="pgate-banner-gate">
            Properties tab: {gateOpen ? 'available' : 'hidden'}
            {gateOpen && leftTab !== 'properties' ? ' · not open yet' : ''}
          </span>
        </div>
      }
    />
  );
}
