// PROTOTYPE (throwaway) — the A+B combination the user picked:
//  - B's inspector takes over the right panel while animations is open;
//  - A's timeline is a real bottom dock (same slot/styling as terminal + code).
// Both read one shared model (useAnimations, lifted into App).
import React from 'react';
import './prototype.css';
import VariantA from './VariantA.jsx';
import VariantB from './VariantB.jsx';

export function AnimationsInspector({ s }) {
  return <VariantB s={s} embedded />;
}

export function AnimationsTimeline({ open, s, onClose }) {
  return (
    <div className={`anim-dock ${open ? 'on' : ''}`} style={{ height: open ? 300 : 0 }}>
      <VariantA s={s} onClose={onClose} embedded />
    </div>
  );
}
