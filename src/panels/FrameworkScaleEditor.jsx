import React, { useState } from 'react';
import { PlusIcon, TrashIcon } from '../ui/Icons.jsx';
import SectionBlock from '../ui/SectionBlock.tsx';
import {
  adjacentRingSteps,
  computeScaleStepBounds,
  computeScaleStepValues,
  namedScaleRatio,
  parseScaleSteps,
  resolveFrameworkPreferences,
  SCALE_RATIOS,
  sortStepsByRing,
} from '../framework-engine.ts';

// Shared scale-group editor used by the Typography and Spacing tabs.
// Reports the next group; the panel owns persistence and live preview.

function withSteps(group, nextLabels) {
  const prev = parseScaleSteps(group.steps);
  const next = sortStepsByRing(nextLabels);
  const baseLabel = prev[group.baseScaleIndex];
  let baseScaleIndex = next.indexOf(baseLabel);
  if (baseScaleIndex < 0) {
    baseScaleIndex = Math.min(group.baseScaleIndex ?? 0, Math.max(0, next.length - 1));
  }
  let manualSizes = group.manualSizes;
  if (Array.isArray(manualSizes)) {
    const byLabel = new Map(prev.map((s, i) => [s, manualSizes[i]]));
    manualSizes = next.map((s) => byLabel.get(s) ?? { min: group.minSize ?? 16, max: group.maxSize ?? 20 });
  }
  return { ...group, steps: next.join(','), baseScaleIndex, manualSizes };
}

function parsePx(raw, fallback) {
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function ratioSelectValue(n) {
  const named = namedScaleRatio(n);
  return String(named ? named.value : n);
}

function RatioSelect({ label, value, onChange }) {
  const named = namedScaleRatio(value);
  return (
    <select aria-label={label} className="framework-scale-ratio" value={ratioSelectValue(value)} onChange={onChange}>
      {!named && Number.isFinite(value) ? (
        <option value={String(value)}>Custom {value}</option>
      ) : null}
      {SCALE_RATIOS.map((r) => (
        <option key={r.name} value={String(r.value)}>
          {r.name} {r.value.toFixed(3)}
        </option>
      ))}
    </select>
  );
}

export default function FrameworkScaleEditor({ group, preferences, onChange, onChangePreferences, labels = {} }) {
  const g = group || { namingConvention: '', steps: '', mode: 'fluid', baseScaleIndex: 0 };
  const steps = parseScaleSteps(g.steps);
  const [adding, setAdding] = useState(false);
  const adjacent = adjacentRingSteps(steps);
  const prefs = resolveFrameworkPreferences(preferences);
  const minRatio = g.minRatio ?? g.ratio ?? 1.333;
  const maxRatio = g.maxRatio ?? g.ratio ?? 1.333;
  const fluid = g.mode !== 'manual';
  const preview = computeScaleStepValues(g, prefs);

  return (
    <div className="framework-scale">
      <label className="framework-scale-field">
        <span>{labels.naming ?? 'Naming convention'}</span>
        <input
          className="framework-scale-naming"
          aria-label="Naming convention"
          value={g.namingConvention ?? ''}
          spellCheck={false}
          onChange={(e) => onChange({ ...g, namingConvention: e.target.value })}
        />
      </label>
      <div className="framework-scale-steps">
        {steps.map((step) => (
          <span key={step} className="framework-scale-chip">
            {step}
            <button
              type="button"
              className="ghost framework-scale-chip-remove"
              aria-label={`Remove ${step}`}
              onClick={() => onChange(withSteps(g, steps.filter((s) => s !== step)))}
            >
              <TrashIcon size={10} />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="framework-scale-add-step"
          onClick={() => setAdding((v) => !v)}
        >
          <PlusIcon size={12} />
          Add step
        </button>
      </div>
      {adding && (
        <div className="framework-scale-step-picker">
          {adjacent.length === 0 ? (
            <p className="framework-scale-step-empty">No adjacent steps left on the ring.</p>
          ) : (
            adjacent.map((step) => (
              <button
                key={step}
                type="button"
                className="framework-scale-step-option"
                onClick={() => {
                  onChange(withSteps(g, [...steps, step]));
                  setAdding(false);
                }}
              >
                {step}
              </button>
            ))
          )}
        </div>
      )}
      <label className="framework-scale-field">
        <span>{labels.base ?? 'Base scale'}</span>
        <select
          className="framework-scale-base"
          aria-label="Base scale"
          value={steps[g.baseScaleIndex] ?? steps[0] ?? ''}
          onChange={(e) => {
            const at = steps.indexOf(e.target.value);
            onChange({ ...g, baseScaleIndex: at < 0 ? 0 : at });
          }}
        >
          {steps.map((step) => (
            <option key={step} value={step}>{step}</option>
          ))}
        </select>
      </label>
      <div className="framework-scale-mode">
        <button
          type="button"
          className={`framework-scale-mode-btn ${fluid ? 'on' : ''}`}
          aria-label="Fluid"
          aria-pressed={fluid}
          onClick={() => onChange({ ...g, mode: 'fluid' })}
        >
          Fluid
        </button>
        <button
          type="button"
          className={`framework-scale-mode-btn ${!fluid ? 'on' : ''}`}
          aria-label="Manual"
          aria-pressed={!fluid}
          onClick={() => {
            const sizes =
              Array.isArray(g.manualSizes) && g.manualSizes.length === steps.length
                ? g.manualSizes
                : computeScaleStepBounds({ ...g, mode: 'fluid' }).map((row) => ({
                    min: Math.round(row.min * 100) / 100,
                    max: Math.round(row.max * 100) / 100,
                  }));
            onChange({ ...g, mode: 'manual', manualSizes: sizes });
          }}
        >
          Manual
        </button>
      </div>
      {fluid && (
        <div className="framework-scale-fluid">
          <div className="framework-scale-range">
            <span className="framework-scale-range-label">{labels.min ?? 'Min breakpoint'}</span>
            <input
              type="number"
              className="framework-scale-px"
              aria-label="Min base size"
              value={g.minSize ?? 16}
              onChange={(e) => onChange({ ...g, minSize: parsePx(e.target.value, g.minSize ?? 16) })}
            />
            <RatioSelect
              label="Min scale ratio"
              value={minRatio}
              onChange={(e) => {
                const n = parseFloat(e.target.value);
                onChange({ ...g, minRatio: n, maxRatio });
              }}
            />
          </div>
          <div className="framework-scale-range">
            <span className="framework-scale-range-label">{labels.max ?? 'Max breakpoint'}</span>
            <input
              type="number"
              className="framework-scale-px"
              aria-label="Max base size"
              value={g.maxSize ?? 20}
              onChange={(e) => onChange({ ...g, maxSize: parsePx(e.target.value, g.maxSize ?? 20) })}
            />
            <RatioSelect
              label="Max scale ratio"
              value={maxRatio}
              onChange={(e) => {
                const n = parseFloat(e.target.value);
                onChange({ ...g, minRatio, maxRatio: n });
              }}
            />
          </div>
          <table className="framework-scale-preview">
            <thead>
              <tr>
                <th>Step</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {preview.map((row) => (
                <tr key={row.step}>
                  <td>{row.step}</td>
                  <td><code>{row.value}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!fluid && (
        <table className="framework-scale-manual">
          <thead>
            <tr>
              <th>Step</th>
              <th>Min (px)</th>
              <th>Max (px)</th>
            </tr>
          </thead>
          <tbody>
            {steps.map((step, i) => {
              const size = g.manualSizes?.[i] ?? { min: g.minSize ?? 16, max: g.maxSize ?? 20 };
              const patch = (part, raw) => {
                const next = (g.manualSizes ?? steps.map(() => ({ min: g.minSize ?? 16, max: g.maxSize ?? 20 }))).map((row, at) =>
                  at === i ? { ...row, [part]: parsePx(raw, row[part]) } : row
                );
                onChange({ ...g, mode: 'manual', manualSizes: next });
              };
              return (
                <tr key={step}>
                  <td>{step}</td>
                  <td>
                    <input
                      type="number"
                      className="framework-scale-px"
                      aria-label={`${step} min`}
                      value={size.min}
                      onChange={(e) => patch('min', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      className="framework-scale-px"
                      aria-label={`${step} max`}
                      value={size.max}
                      onChange={(e) => patch('max', e.target.value)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {onChangePreferences && (
        <SectionBlock label="Preferences" defaultOpen>
          <div className="framework-scale-prefs">
            <label className="framework-scale-field">
              <span>Root font size (px)</span>
              <input
                type="number"
                className="framework-scale-px"
                aria-label="Root font size"
                value={prefs.rootFontSize}
                onChange={(e) =>
                  onChangePreferences({ ...prefs, rootFontSize: parsePx(e.target.value, prefs.rootFontSize) })
                }
              />
            </label>
            <label className="framework-scale-field">
              <span>Min screen width (px)</span>
              <input
                type="number"
                className="framework-scale-px"
                aria-label="Min screen width"
                value={prefs.minScreenWidth}
                onChange={(e) =>
                  onChangePreferences({ ...prefs, minScreenWidth: parsePx(e.target.value, prefs.minScreenWidth) })
                }
              />
            </label>
            <label className="framework-scale-field">
              <span>Max screen width (px)</span>
              <input
                type="number"
                className="framework-scale-px"
                aria-label="Max screen width"
                value={prefs.maxScreenWidth}
                onChange={(e) =>
                  onChangePreferences({ ...prefs, maxScreenWidth: parsePx(e.target.value, prefs.maxScreenWidth) })
                }
              />
            </label>
            <div className="framework-scale-mode">
              <button
                type="button"
                className={`framework-scale-mode-btn ${prefs.isRem ? 'on' : ''}`}
                aria-label="rem"
                aria-pressed={prefs.isRem}
                onClick={() => onChangePreferences({ ...prefs, isRem: true })}
              >
                rem
              </button>
              <button
                type="button"
                className={`framework-scale-mode-btn ${!prefs.isRem ? 'on' : ''}`}
                aria-label="px"
                aria-pressed={!prefs.isRem}
                onClick={() => onChangePreferences({ ...prefs, isRem: false })}
              >
                px
              </button>
            </div>
          </div>
        </SectionBlock>
      )}
    </div>
  );
}
