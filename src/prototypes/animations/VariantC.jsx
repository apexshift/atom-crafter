// Variant C — "Recipe pill": the lightest touch. A floating pill (bottom-left)
// with preset recipes; picking one infers a sensible interaction for the
// selected element. Fine-tuning is a single inline row + scrubber.
import React from 'react';
import { EASES } from './model.js';

export const NAME = 'Recipe pill';

const RECIPES = [
  { id: 'fade-up', label: 'Fade up', patch: { trigger: 'scroll-in', tweens: [['opacity', 0, 1, 0, 0.6, 'power2.out'], ['y', 40, 0, 0, 0.8, 'power3.out']] } },
  { id: 'slide-in', label: 'Slide in', patch: { trigger: 'scroll-in', tweens: [['x', -80, 0, 0, 0.9, 'expo.out'], ['opacity', 0, 1, 0, 0.5, 'power1.out']] } },
  { id: 'scale-pop', label: 'Scale pop', patch: { trigger: 'hover', tweens: [['scale', 1, 1.06, 0, 0.3, 'back.out(1.7)']] } },
  { id: 'parallax', label: 'Parallax', patch: { trigger: 'scroll-scrub', scrub: true, tweens: [['y', 0, -120, 0, 1, 'none']] } },
  { id: 'reveal', label: 'Clip reveal', patch: { trigger: 'load', tweens: [['clipPath', 'inset(0 100% 0 0)', 'inset(0 0% 0 0)', 0, 1, 'power4.inOut']] } },
];

export default function VariantC({ s, onClose, selectedLabel }) {
  const { sel } = s;
  const apply = (r) => {
    s.patch(sel.id, {
      ...r.patch,
      name: r.label,
      target: selectedLabel || sel.target,
      tweens: r.patch.tweens.map(([prop, from, to, start, dur, ease], k) => ({ id: `${sel.id}-r${k}`, prop, from, to, start, dur, ease, stagger: 0 })),
    });
    s.setT(0);
    s.play();
  };
  const w = sel.tweens[0];
  return (
    <div className="ap-c ap-surface">
      <div className="ap-c-top">
        <span className="ap-c-target">✦ {sel.target}</span>
        <span className="ap-spacer" />
        <label className="ap-chk"><input type="checkbox" checked={s.lenis} onChange={(e) => s.setLenis(e.target.checked)} /> Lenis</label>
        <button className="ap-x" onClick={onClose}>✕</button>
      </div>
      <div className="ap-c-recipes">
        {RECIPES.map((r) => (
          <button key={r.id} className={sel.name === r.label ? 'on' : ''} onClick={() => apply(r)}>{r.label}</button>
        ))}
      </div>
      {w && (
        <div className="ap-c-tune">
          <span>{w.prop}</span>
          <input type="range" min="0.1" max="3" step="0.1" value={w.dur} onChange={(e) => s.patchTween(sel.id, w.id, { dur: +e.target.value })} />
          <span className="ap-time">{w.dur}s</span>
          <select value={w.ease} onChange={(e) => s.patchTween(sel.id, w.id, { ease: e.target.value })}>{EASES.map((x) => <option key={x}>{x}</option>)}</select>
          <button className="ap-play" onClick={s.play}>{s.playing ? '❚❚' : '▶'}</button>
        </div>
      )}
      <input className="ap-c-scrub" type="range" min="0" max={s.dur} step="0.01" value={s.t} onChange={(e) => s.setT(+e.target.value)} />
      <details><summary>Inferred GSAP · {sel.tweens.length} action{sel.tweens.length === 1 ? '' : 's'}</summary><pre className="ap-code">{s.code}</pre></details>
    </div>
  );
}
