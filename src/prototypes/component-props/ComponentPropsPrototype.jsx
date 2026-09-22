// PROTOTYPE (throwaway) — ComponentPropertiesPanel placement + interaction design.
// Answers the 6 questions in #261. Delete when resolved.
import React, { useRef, useLayoutEffect, useState } from 'react';
import './prototype.css';
import { useProps } from './model.js';
import VariantA, { NAME as NAME_A } from './VariantA.jsx';
import VariantB, { NAME as NAME_B } from './VariantB.jsx';
import VariantC, { NAME as NAME_C } from './VariantC.jsx';
import VariantD, { NAME as NAME_D } from './VariantD.jsx';
import VariantE, { NAME as NAME_E } from './VariantE.jsx';

if (import.meta.env.PROD) throw new Error('Prototype imported in prod build');

const VARIANTS = [
  { key: 'A', name: NAME_A, Comp: VariantA, tabs: ['Settings', 'Style', 'Component'], defaultTab: 'Component' },
  { key: 'B', name: NAME_B, Comp: VariantB, tabs: ['Settings', 'Style', 'Component'], defaultTab: 'Component' },
  { key: 'C', name: NAME_C, Comp: VariantC, tabs: ['Settings', 'Style', 'Component'], defaultTab: 'Component' },
  { key: 'D', name: NAME_D, Comp: VariantD, tabs: ['Settings', 'Style', 'Component'], defaultTab: 'Component' },
  { key: 'E', name: NAME_E, Comp: VariantE, tabs: ['Settings', 'Style'],              defaultTab: 'Settings'   },
];

function Switcher({ current, onPick }) {
  const i = VARIANTS.findIndex((v) => v.key === current);
  const go = (d) => onPick(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key);
  return (
    <div className="cpe-switcher">
      <button onClick={() => go(-1)}>←</button>
      <span>
        <span className="cpe-sw-label">Variant </span>{current}
        <span className="cpe-sw-label"> — {VARIANTS[i].name}</span>
      </span>
      <button onClick={() => go(1)}>→</button>
    </div>
  );
}

export default function ComponentPropsPrototype() {
  const [variant, setVariant] = useState('A');
  const [rightTab, setRightTab] = useState('Component');
  const tabRefs = useRef({});
  const [indStyle, setIndStyle] = useState(null);
  const s = useProps();

  const v = VARIANTS.find((x) => x.key === variant);

  // When switching variants, reset to that variant's default tab
  const pickVariant = (key) => {
    const next = VARIANTS.find((x) => x.key === key);
    setVariant(key);
    setRightTab(next.defaultTab);
  };

  // Keep indicator in sync, recalculate whenever tab or tab strip changes
  useLayoutEffect(() => {
    const el = tabRefs.current[rightTab];
    if (!el) return;
    const strip = el.parentElement;
    const sr = strip.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    setIndStyle({ left: er.left - sr.left, width: er.width });
  }, [rightTab, variant]);

  const isActiveTab = (t) => rightTab === t;
  const isComponentTab = rightTab === 'Component';
  const isSettingsInE = variant === 'E' && rightTab === 'Settings';

  return (
    <div className="cpe-root">
      {/* Tab strip — 3 tabs for A–D, 2 tabs for E */}
      <div className="cpe-tabs">
        {indStyle && <span className="cpe-tabs-ind" style={indStyle} />}
        {v.tabs.map((t) => (
          <button
            key={t}
            ref={(el) => (tabRefs.current[t] = el)}
            className={isActiveTab(t) ? 'on' : ''}
            onClick={() => setRightTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Panel body */}
      <div className="cpe-panel-area">
        {(isComponentTab || isSettingsInE) ? (
          <v.Comp s={s} />
        ) : (
          <div className="cpe-placeholder">
            {rightTab === 'Settings' ? 'Instance props panel (existing)' : 'Style panel (existing)'}
          </div>
        )}
      </div>

      <Switcher current={variant} onPick={pickVariant} />
    </div>
  );
}
