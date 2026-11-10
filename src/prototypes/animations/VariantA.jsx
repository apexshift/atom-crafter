// Variant A — "Timeline dock": a designer/After-Effects style strip along the
// bottom of the canvas. Tabs per interaction, a ruler, one bar per tween.
import React from 'react';
import { TRIGGERS, PROPS } from './model.js';

export const NAME = 'Timeline dock';

export default function VariantA({ s, onClose, embedded }) {
  const { sel } = s;
  const px = (sec) => `${(sec / s.dur) * 100}%`;
  return (
    <div className={`ap-a ${embedded ? 'ap-embed' : 'ap-surface'}`}>
      <div className="ap-a-head">
        <div className="ap-tabs">
          {s.items.map((i) => (
            <button key={i.id} className={i.id === sel.id ? 'on' : ''} onClick={() => s.setSelId(i.id)}>{i.name}</button>
          ))}
          <button className="ap-plus" onClick={s.add} title="New interaction">+</button>
        </div>
        <span className="ap-spacer" />
        <label className="ap-chk"><input type="checkbox" checked={s.lenis} onChange={(e) => s.setLenis(e.target.checked)} /> Lenis smooth scroll</label>
        <button className="ap-x" onClick={onClose}>✕</button>
      </div>

      <div className="ap-a-bar">
        <button className="ap-play" onClick={s.play}>{s.playing ? '❚❚' : '▶'}</button>
        <span className="ap-time">{s.t.toFixed(2)}s / {s.dur.toFixed(2)}s</span>
        <select value={sel.trigger} onChange={(e) => s.patch(sel.id, { trigger: e.target.value })}>
          {TRIGGERS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <input className="ap-in ap-w120" value={sel.target} onChange={(e) => s.patch(sel.id, { target: e.target.value })} />
        {sel.trigger.startsWith('scroll') && (
          <>
            <input className="ap-in ap-w80" value={sel.start} onChange={(e) => s.patch(sel.id, { start: e.target.value })} title="ScrollTrigger start" />
            <label className="ap-chk"><input type="checkbox" checked={sel.scrub} onChange={(e) => s.patch(sel.id, { scrub: e.target.checked })} /> scrub</label>
            <label className="ap-chk"><input type="checkbox" checked={sel.pin} onChange={(e) => s.patch(sel.id, { pin: e.target.checked })} /> pin</label>
          </>
        )}
      </div>

      <div className="ap-a-grid">
        <div className="ap-a-names">
          <div className="ap-a-ruler-pad" />
          {sel.tweens.map((w) => (
            <div key={w.id} className="ap-a-name">
              <select value={w.prop} onChange={(e) => s.patchTween(sel.id, w.id, { prop: e.target.value })}>
                {PROPS.map((p) => <option key={p}>{p}</option>)}
              </select>
              <input className="ap-in ap-w40" value={w.from} onChange={(e) => s.patchTween(sel.id, w.id, { from: e.target.value })} />
              <span>→</span>
              <input className="ap-in ap-w40" value={w.to} onChange={(e) => s.patchTween(sel.id, w.id, { to: e.target.value })} />
              <button className="ap-x" onClick={() => s.removeTween(sel.id, w.id)}>✕</button>
            </div>
          ))}
          <button className="ap-add" onClick={() => s.addTween(sel.id)}>+ Add action</button>
        </div>
        <div className="ap-a-track" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); s.setT(((e.clientX - r.left) / r.width) * s.dur); }}>
          <div className="ap-a-ruler">
            {Array.from({ length: Math.ceil(s.dur * 4) + 1 }, (_, k) => <span key={k} style={{ left: px(k / 4) }}>{k % 4 === 0 ? `${k / 4}s` : ''}</span>)}
          </div>
          {sel.tweens.map((w) => (
            <div key={w.id} className="ap-a-row">
              <div className="ap-a-clip" style={{ left: px(w.start), width: px(w.dur + w.stagger * 3) }} title={w.ease}>
                <span>{w.ease}</span>
                {w.stagger > 0 && <i>stagger {w.stagger}</i>}
              </div>
            </div>
          ))}
          <div className="ap-a-head-line" style={{ left: px(Math.min(s.t, s.dur)) }} />
        </div>
      </div>
      <pre className="ap-code">{s.code}</pre>
    </div>
  );
}
