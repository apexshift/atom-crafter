// PROTOTYPE (throwaway) — question: what should the in-app GSAP interactions
// editor look like, given it must not block the preview?
// Nothing here runs GSAP. State is in memory; the code preview is *inferred*
// from the model, which is the only thing the prototype needs to prove.

import { useCallback, useEffect, useRef, useState } from 'react';

export const TRIGGERS = [
  { id: 'load', label: 'Page load' },
  { id: 'scroll-in', label: 'Scroll into view' },
  { id: 'scroll-scrub', label: 'Scroll scrub' },
  { id: 'hover', label: 'Hover' },
  { id: 'click', label: 'Click' },
];
export const EASES = ['none', 'power1.out', 'power2.out', 'power3.out', 'power4.inOut', 'expo.out', 'back.out(1.7)', 'elastic.out(1, 0.3)'];
export const PROPS = ['opacity', 'x', 'y', 'scale', 'rotate', 'blur', 'clipPath', 'backgroundColor'];

let n = 0;
const uid = () => `a${++n}`;

export const newTween = (over = {}) => ({
  id: uid(), prop: 'y', from: 40, to: 0, start: 0, dur: 0.8, ease: 'power3.out', stagger: 0, ...over,
});

export const newInteraction = (target = 'section') => ({
  id: uid(),
  name: 'New interaction',
  target,
  trigger: 'scroll-in',
  start: 'top 80%',
  scrub: false,
  pin: false,
  once: true,
  tweens: [newTween({ prop: 'opacity', from: 0, to: 1, ease: 'power2.out' }), newTween({})],
});

export const seed = (target) => [
  { ...newInteraction(target), name: 'Hero reveal', trigger: 'load', tweens: [
    newTween({ prop: 'opacity', from: 0, to: 1, dur: 0.6, ease: 'power2.out', stagger: 0.08 }),
    newTween({ prop: 'y', from: 40, to: 0, dur: 0.9, start: 0.1, stagger: 0.08 }),
  ] },
  { ...newInteraction('.card'), name: 'Cards on scroll', trigger: 'scroll-in', tweens: [
    newTween({ prop: 'y', from: 60, to: 0, dur: 0.8, stagger: 0.12 }),
    newTween({ prop: 'scale', from: 0.94, to: 1, dur: 0.8, start: 0.1, stagger: 0.12, ease: 'expo.out' }),
  ] },
  { ...newInteraction('.parallax'), name: 'Parallax', trigger: 'scroll-scrub', scrub: true, once: false,
    tweens: [newTween({ prop: 'y', from: 0, to: -120, dur: 1, ease: 'none' })] },
];

export const totalDur = (it) => Math.max(0.4, ...it.tweens.map((t) => t.start + t.dur + t.stagger * 3));

/** The code the editor would write — inferred from the model. */
export function toGsap(it, lenis) {
  const q = (v) => (typeof v === 'string' ? `"${v}"` : v);
  const lines = [];
  if (lenis) lines.push('const lenis = new Lenis();', 'lenis.on("scroll", ScrollTrigger.update);', 'gsap.ticker.add((t) => lenis.raf(t * 1000));', '');
  const st = it.trigger.startsWith('scroll')
    ? `,\n    scrollTrigger: { trigger: "${it.target}", start: "${it.start}", ${it.scrub ? 'scrub: true' : `once: ${it.once}`}${it.pin ? ', pin: true' : ''} }`
    : '';
  lines.push(`gsap.timeline({ defaults: { overwrite: "auto" }${st} })`);
  for (const t of it.tweens) {
    const stag = t.stagger ? `, stagger: ${t.stagger}` : '';
    lines.push(`  .fromTo("${it.target}", { ${t.prop}: ${q(t.from)} }, { ${t.prop}: ${q(t.to)}, duration: ${t.dur}, ease: "${t.ease}"${stag} }, ${t.start})`);
  }
  return lines.join('\n') + ';';
}

export function useAnimations(selectedLabel) {
  const [items, setItems] = useState(() => seed(selectedLabel || 'h1'));
  const [selId, setSelId] = useState(items[0].id);
  const [lenis, setLenis] = useState(true);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const sel = items.find((i) => i.id === selId) || items[0];
  const dur = totalDur(sel);

  const raf = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now) => {
      const dt = (now - last) / 1000; last = now;
      setT((v) => { const nv = v + dt; if (nv >= dur) { setPlaying(false); return dur; } return nv; });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, dur]);

  const play = useCallback(() => { setT((v) => (v >= dur ? 0 : v)); setPlaying((p) => !p); }, [dur]);
  const patch = (id, p) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const patchTween = (iid, tid, p) => setItems((xs) => xs.map((x) => (x.id === iid ? { ...x, tweens: x.tweens.map((w) => (w.id === tid ? { ...w, ...p } : w)) } : x)));
  const addTween = (iid) => setItems((xs) => xs.map((x) => (x.id === iid ? { ...x, tweens: [...x.tweens, newTween({ start: totalDur(x) - 0.4 })] } : x)));
  const removeTween = (iid, tid) => setItems((xs) => xs.map((x) => (x.id === iid ? { ...x, tweens: x.tweens.filter((w) => w.id !== tid) } : x)));
  const add = () => { const it = newInteraction(selectedLabel || 'section'); setItems((xs) => [...xs, it]); setSelId(it.id); };
  const remove = (id) => setItems((xs) => { const r = xs.filter((x) => x.id !== id); if (id === selId && r[0]) setSelId(r[0].id); return r.length ? r : xs; });

  return { items, sel, setSelId, lenis, setLenis, t, setT, playing, play, dur, patch, patchTween, addTween, removeTween, add, remove, code: toGsap(sel, lenis) };
}
