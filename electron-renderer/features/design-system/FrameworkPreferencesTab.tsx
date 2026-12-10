import React from 'react';
import { resolveFrameworkPreferences } from '../../primitives/tokens/framework-engine.ts';
import type { FrameworkPreferencesSettings } from '../../../shared/frameworkSettings.ts';

function parsePx(raw: string, fallback: number): number {
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

interface FieldProps {
  label: string;
  children: React.ReactNode;
}

function Field({ label, children }: FieldProps) {
  return (
    <div className="framework-scale-field">
      <span>{label}</span>
      {children}
    </div>
  );
}

export interface FrameworkPreferencesTabProps {
  preferences?: FrameworkPreferencesSettings | null;
  onChange: (preferences: Required<FrameworkPreferencesSettings>) => void;
}

export default function FrameworkPreferencesTab({ preferences, onChange }: FrameworkPreferencesTabProps) {
  const prefs = resolveFrameworkPreferences(preferences ?? undefined);

  return (
    <div className="framework-scale">
      <div className="framework-scale-card">
        <div className="framework-scale-card-title">Preferences</div>
        <p className="framework-scale-card-lead">
          These settings apply to every type and spacing scale. Root font size is
          the rem base, screen widths are the fluid clamp range, and output units
          are how generated variables are written.
        </p>
        <div className="framework-scale-prefs">
          <Field label="Root font size (px)">
            <input
              type="number"
              className="framework-scale-px"
              aria-label="Root font size"
              value={prefs.rootFontSize}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onChange({ ...prefs, rootFontSize: parsePx(e.target.value, prefs.rootFontSize) })
              }
            />
          </Field>
          <Field label="Min screen width (px)">
            <input
              type="number"
              className="framework-scale-px"
              aria-label="Min screen width"
              value={prefs.minScreenWidth}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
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
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onChange({ ...prefs, maxScreenWidth: parsePx(e.target.value, prefs.maxScreenWidth) })
              }
            />
          </Field>
          <Field label="Output units">
            <div className="framework-scale-mode" role="group" aria-label="Output units">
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
          </Field>
        </div>
      </div>
    </div>
  );
}
