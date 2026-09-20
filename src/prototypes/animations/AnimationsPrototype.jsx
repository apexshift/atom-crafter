// PROTOTYPE (throwaway, delete after the verdict) — three variants of the
// in-app GSAP interactions editor, mounted over the preview on the existing
// editor route and switched with ?variant=A|B|C (or ← / →).
// Question: which shape lets you author GSAP interactions *without covering
// the preview*? Variants are non-blocking overlays: only their own surface
// takes pointer events, the canvas underneath stays live.
import React, { useEffect, useState } from 'react';
import './prototype.css';
import { useAnimations } from './model.js';
import VariantA, { NAME as NAME_A } from './VariantA.jsx';
import VariantB, { NAME as NAME_B } from './VariantB.jsx';
import VariantC, { NAME as NAME_C } from './VariantC.jsx';

const VARIANTS = [
  { key: 'A', name: NAME_A, Comp: VariantA },
  { key: 'B', name: NAME_B, Comp: VariantB },
  { key: 'C', name: NAME_C, Comp: VariantC },
];

const readVariant = () => {
  const v = new URLSearchParams(window.location.search).get('variant')?.toUpperCase();
  return VARIANTS.some((x) => x.key === v) ? v : 'A';
};

function Switcher({ current, onPick }) {
  const i = VARIANTS.findIndex((v) => v.key === current);
  const go = (d) => onPick(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key);
  useEffect(() => {
    const onKey = (e) => {
      const el = document.activeElement;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey); // widget-local: prototype variant switcher (← / →); throwaway, not a command.
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="ap-switcher">
      <button onClick={() => go(-1)}>←</button>
      <span>{current} ({VARIANTS[i].name})</span>
      <button onClick={() => go(1)}>→</button>
    </div>
  );
}

export default function AnimationsPrototype({ open, onClose, selectedLabel }) {
  const s = useAnimations(selectedLabel);
  const [variant, setVariant] = useState(readVariant);
  if (import.meta.env.PROD || !open) return null;

  const pick = (key) => {
    setVariant(key);
    const url = new URL(window.location.href);
    url.searchParams.set('variant', key);
    window.history.replaceState(null, '', url);
  };
  const { Comp } = VARIANTS.find((v) => v.key === variant);
  return (
    <div className="ap-root">
      <Comp s={s} onClose={onClose} selectedLabel={selectedLabel} />
      <Switcher current={variant} onPick={pick} />
    </div>
  );
}
