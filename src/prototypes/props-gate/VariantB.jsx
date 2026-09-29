// Variant B — Stacki surfaces, but drill-in auto-opens Properties.
// Same rail gate as A; entering a component/layout selects Properties and
// restores the previous left tab when you leave the definition.
import React, { useEffect, useRef, useState } from 'react';
import {
  CanvasMock,
  InstanceSettings,
  NavigatorStub,
  PropSchemaPanel,
  Shell,
} from './shared.jsx';

export const NAME = 'Auto-open Properties on drill-in';
export const PITCH =
  'Same gate as Stacki, less hunting: drill-in lands you on Properties; leave restores prior tab.';

export default function VariantB({ model }) {
  const { scenario, schema, instance, gateOpen, setScenario } = model;
  const [leftTab, setLeftTab] = useState('navigator');
  const [rightTab, setRightTab] = useState('Settings');
  const prevLeft = useRef('navigator');
  const wasOpen = useRef(false);

  useEffect(() => {
    if (gateOpen && !wasOpen.current) {
      prevLeft.current = leftTab === 'properties' ? 'navigator' : leftTab || 'navigator';
      setLeftTab('properties');
    } else if (!gateOpen && wasOpen.current) {
      setLeftTab(prevLeft.current || 'navigator');
    }
    wasOpen.current = gateOpen;
  }, [gateOpen]); // eslint-disable-line react-hooks/exhaustive-deps -- intentional gate edge only

  const leftPane =
    leftTab === 'properties' ? (
      <PropSchemaPanel schema={schema} />
    ) : (
      <NavigatorStub openLabel={scenario.openLabel} selection={scenario.selection} />
    );

  return (
    <Shell
      leftTab={leftTab}
      onLeftTab={setLeftTab}
      railExtra={
        gateOpen
          ? { id: 'properties', label: 'Pr', title: 'Properties (K)', emphasis: true }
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
          <strong>B · {NAME}</strong>
          <span>{PITCH}</span>
          <span className="pgate-banner-gate">
            On drill-in → Properties selected automatically
          </span>
        </div>
      }
    />
  );
}
