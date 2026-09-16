import React from 'react';
import { resolveFrameworkPreferences } from '../framework-engine.ts';

function parsePx(raw, fallback) {
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function Field({ label, children }) {
  return (
    <div className="framework-scale-field">
      <span>{label}</span>
      {children}
    </div>
  );
}

export default function FrameworkPreferencesTab({ preferences, onChange }) {
  const prefs = resolveFrameworkPreferences(preferences);

  return (
    <div className="framework-scale">
      <div className="framework-scale-card">
        <div className="framework-scale-card-title">Preferences</div>
        <div className="framework-scale-prefs">
          <Field label="Root font size (px)">
            <input
              type="number"
              className="framework-scale-px"
              aria-label="Root font size"
              value={prefs.rootFontSize}
              onChange={(e) => onChange({ ...prefs, rootFontSize: parsePx(e.target.value, prefs.rootFontSize) })}
            />
          </Field>
          <Field label="Min screen width (px)">
            <input
              type="number"
              className="framework-scale-px"
              aria-label="Min screen width"
              value={prefs.minScreenWidth}
              onChange={(e) =>
                onChange({ ...prefs, minScreenWidth: parsePx(e.target.value, prefs.minScreenWidth) })
              }
            />
          </Field>
          <Field label="Max screen width (px)">
            <input
              type="number"
              className="framework-scale-px"
              aria-label="Max screen width"
              value={prefs.maxScreenWidth}
              onChange={(e) =>
                onChange({ ...prefs, maxScreenWidth: parsePx(e.target.value, prefs.maxScreenWidth) })
              }
            />
          </Field>
          <div className="framework-scale-mode">
            <button
              type="button"
              className={`framework-scale-mode-btn ${prefs.isRem ? 'on' : ''}`}
              aria-label="rem"
              aria-pressed={prefs.isRem}
              onClick={() => onChange({ ...prefs, isRem: true })}
            >
              rem
            </button>
            <button
              type="button"
              className={`framework-scale-mode-btn ${!prefs.isRem ? 'on' : ''}`}
              aria-label="px"
              aria-pressed={!prefs.isRem}
              onClick={() => onChange({ ...prefs, isRem: false })}
            >
              px
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
