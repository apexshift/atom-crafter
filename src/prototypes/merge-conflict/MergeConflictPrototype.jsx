// PROTOTYPE (throwaway) — merge conflict UX variants. Answers #263. Delete when resolved.
// Three variants of the merge conflict experience, switchable via the floating bottom bar.
import React, { useState, useEffect } from 'react';
import './prototype.css';
import VariantA, { NAME as NAME_A } from './VariantA.jsx';
import VariantB, { NAME as NAME_B } from './VariantB.jsx';
import VariantC, { NAME as NAME_C } from './VariantC.jsx';

if (import.meta.env.PROD) throw new Error('Prototype imported in prod build');

const VARIANTS = [
  { key: 'A', name: NAME_A, Comp: VariantA },
  { key: 'B', name: NAME_B, Comp: VariantB },
  { key: 'C', name: NAME_C, Comp: VariantC },
];

function Switcher({ current, onPick }) {
  const i = VARIANTS.findIndex((v) => v.key === current);
  const go = (d) => onPick(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey); // widget-local: ←/→ step the prototype switcher.
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="mcpr-switcher">
      <button onClick={() => go(-1)}>←</button>
      <span>
        <span className="mcpr-sw-label">Variant </span>
        {current}
        <span className="mcpr-sw-label"> — {VARIANTS[i].name}</span>
      </span>
      <button onClick={() => go(1)}>→</button>
    </div>
  );
}

export default function MergeConflictPrototype() {
  const [variant, setVariant] = useState('A');
  const { Comp } = VARIANTS.find((v) => v.key === variant);
  return (
    <>
      <Comp />
      <Switcher current={variant} onPick={setVariant} />
    </>
  );
}
