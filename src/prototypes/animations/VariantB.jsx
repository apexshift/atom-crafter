// Variant B — "Inspector drawer": the editor's actual model, now embedded in the
// right panel. Anything the timeline dock (Variant A) already offers — the
// interaction list, trigger/target/ScrollTrigger, Lenis, action prop/from/to,
// add/remove, play, code, close — is deliberately NOT repeated here. What is
// left is what the dock has no room for: naming, and per-action timing/ease.
import React, { useState } from 'react';
import { EASES } from './model.js';

export const NAME = 'Inspector drawer';

export default function VariantB({ s, embedded }) {
  const { sel } = s;
  const [openId, setOpenId] = useState(null);
  return (
    <div className={`ap-b ${embedded ? 'ap-embed' : 'ap-surface'}`}>
      <div className="ap-b-head"><strong>Interaction</strong></div>
      <div className="ap-b-body">
        <label>Name<input className="ap-in" value={sel.name} onChange={(e) => s.patch(sel.id, { name: e.target.value })} /></label>

        <div className="ap-b-sec">Actions</div>
        {sel.tweens.map((w, k) => (
          <div key={w.id} className="ap-b-card">
            <button className="ap-b-card-head" onClick={() => setOpenId(openId === w.id ? null : w.id)}>
              <b>{k + 1}</b><span>{w.prop}</span><em>{w.from} → {w.to} · {w.dur}s</em>
            </button>
            {openId === w.id && (
              <div className="ap-b-card-body">
                <div className="ap-row">
                  <label>Duration<input className="ap-in" type="number" step="0.1" value={w.dur} onChange={(e) => s.patchTween(sel.id, w.id, { dur: +e.target.value })} /></label>
                  <label>Offset<input className="ap-in" type="number" step="0.1" value={w.start} onChange={(e) => s.patchTween(sel.id, w.id, { start: +e.target.value })} /></label>
                  <label>Stagger<input className="ap-in" type="number" step="0.02" value={w.stagger} onChange={(e) => s.patchTween(sel.id, w.id, { stagger: +e.target.value })} /></label>
                </div>
                <label>Ease<select value={w.ease} onChange={(e) => s.patchTween(sel.id, w.id, { ease: e.target.value })}>{EASES.map((x) => <option key={x}>{x}</option>)}</select></label>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
