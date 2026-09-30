// PROTOTYPE (throwaway) — Stacki-parity props gate in Atom Crafter chrome.
// Answers #385 (map #379). Four variants via ?variant=A|B|C|D.
// Delete or absorb after the human verdict.
import React, { useEffect, useState } from 'react';
import './prototype.css';
import { useGateModel } from './model.js';
import { ScenarioBar, StateDump } from './shared.jsx';
import VariantA, { NAME as NAME_A } from './VariantA.jsx';
import VariantB, { NAME as NAME_B } from './VariantB.jsx';
import VariantC, { NAME as NAME_C } from './VariantC.jsx';
import VariantD, { NAME as NAME_D } from './VariantD.jsx';

if (import.meta.env.PROD) throw new Error('Prototype imported in prod build');

const VARIANTS = [
  { key: 'A', name: NAME_A, Comp: VariantA },
  { key: 'B', name: NAME_B, Comp: VariantB },
  { key: 'C', name: NAME_C, Comp: VariantC },
  { key: 'D', name: NAME_D, Comp: VariantD },
];

function readVariant() {
  const v = new URLSearchParams(window.location.search).get('variant');
  return VARIANTS.some((x) => x.key === v) ? v : 'A';
}

function setVariantParam(key) {
  const url = new URL(window.location.href);
  url.searchParams.set('variant', key);
  window.history.replaceState({}, '', url);
}

function Switcher({ current, onPick }) {
  const i = VARIANTS.findIndex((v) => v.key === current);
  const go = (d) => onPick(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    // widget-local: prototype variant switcher — arrow keys cycle throwaway chrome, not an app command.
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="pgate-switcher">
      <button type="button" onClick={() => go(-1)}>←</button>
      <span>
        <span className="pgate-sw-label">Variant </span>
        {current}
        <span className="pgate-sw-label"> — {VARIANTS[i].name}</span>
      </span>
      <button type="button" onClick={() => go(1)}>→</button>
    </div>
  );
}

export default function PropsGatePrototype() {
  const [variant, setVariant] = useState(readVariant);
  const model = useGateModel();
  const { Comp } = VARIANTS.find((v) => v.key === variant);

  const pick = (key) => {
    setVariant(key);
    setVariantParam(key);
  };

  return (
    <div className="pgate-root">
      <header className="pgate-header">
        <div>
          <h1>Props gate prototype</h1>
          <p>
            #385 — no Props | Content toggle; prop schema only while drilled into a
            component/layout; instance props on Settings. Walk scenarios, flip variants.
          </p>
        </div>
      </header>

      <ScenarioBar
        scenarios={model.scenarios}
        current={model.scenario.id}
        onPick={model.setScenario}
        blurb={model.scenario.blurb}
      />

      <div className="pgate-stage">
        <Comp model={model} />
      </div>

      <StateDump
        snapshot={model.snapshot}
        extra={{ variant, variantName: VARIANTS.find((v) => v.key === variant).name }}
      />

      <Switcher current={variant} onPick={pick} />
    </div>
  );
}
