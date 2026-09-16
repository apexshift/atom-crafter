import React, { useState } from 'react';
import { MinusIcon, PencilIcon, PlusIcon } from '../ui/Icons.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import SectionBlock from '../ui/SectionBlock.tsx';
import {
  appendRingStep,
  computeScaleStepBounds,
  namedScaleRatio,
  parseScaleSteps,
  prependRingStep,
  resolveFrameworkPreferences,
  SCALE_RATIOS,
  sortStepsByRing,
} from '../framework-engine.ts';

// Scale editor laid out after Core Framework's Automatic Fluid Typography:
// a Base Settings card, then a visual scale whose base step is highlighted.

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

function fmtPx(n) {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? `${r}px` : `${r}px`;
}

function ratioLabel(n) {
  const named = namedScaleRatio(n);
  if (named) return `${named.name} (${named.value})`;
  return String(n);
}

function ratioOptions(current) {
  const named = namedScaleRatio(current);
  const options = SCALE_RATIOS.map((r) => ({
    value: String(r.value),
    label: `${r.name} (${r.value})`,
  }));
  if (!named && Number.isFinite(current)) {
    options.unshift({ value: String(current), label: `Custom (${current})` });
  }
  return options;
}

function Field({ label, children }) {
  return (
    <div className="framework-scale-field">
      <span>{label}</span>
      {children}
    </div>
  );
}

function SizeInput({ label, value, onChange }) {
  return (
    <div className="framework-scale-size">
      <input
        type="number"
        className="framework-scale-px"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(parsePx(e.target.value, value))}
      />
      <span className="framework-scale-unit">px</span>
    </div>
  );
}

function RatioField({ label, value, onChange }) {
  const [custom, setCustom] = useState(() => !namedScaleRatio(value));
  return (
    <div className="framework-scale-ratio-row" aria-label={label}>
      {custom ? (
        <input
          type="number"
          step="0.001"
          className="framework-scale-px"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(parsePx(e.target.value, value))}
        />
      ) : (
        <Dropdown
          value={String(namedScaleRatio(value)?.value ?? value)}
          options={ratioOptions(value)}
          livePreview={false}
          onChange={(next) => onChange(parseFloat(next))}
        />
      )}
      <button
        type="button"
        className={`ghost framework-scale-ratio-toggle ${custom ? 'on' : ''}`}
        aria-label={`Toggle custom ${label.toLowerCase()}`}
        title="Toggle input"
        onClick={() => setCustom((v) => !v)}
      >
        <PencilIcon size={11} />
      </button>
    </div>
  );
}

export default function FrameworkScaleEditor({ group, preferences, onChange, onChangePreferences, labels = {} }) {
  const g = group || { namingConvention: '', steps: '', mode: 'fluid', baseScaleIndex: 0 };
  const steps = parseScaleSteps(g.steps);
  const prefs = resolveFrameworkPreferences(preferences);
  const minRatio = g.minRatio ?? g.ratio ?? 1.333;
  const maxRatio = g.maxRatio ?? g.ratio ?? 1.333;
  const fluid = g.mode !== 'manual';
  const bounds = computeScaleStepBounds(g);
  const canRemove = steps.length > 1;
  const canPrepend = prependRingStep(steps).length > steps.length;
  const canAppend = appendRingStep(steps).length > steps.length;
  const sizeMinLabel = labels.sizeMin ?? 'Min Font Size';
  const sizeMaxLabel = labels.sizeMax ?? 'Max Font Size';
  const prefix = g.namingConvention || labels.prefix || 'text';
  const spacePreview = labels.preview === 'bars';
  const largest = Math.max(...bounds.map((row) => row.max), 1);

  return (
    <div className="framework-scale">
      <div className="framework-scale-mode" role="tablist">
        <button
          type="button"
          className={`framework-scale-mode-btn ${fluid ? 'on' : ''}`}
          aria-label="Automatic"
          aria-pressed={fluid}
          onClick={() => onChange({ ...g, mode: 'fluid' })}
        >
          Automatic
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
                : bounds.map((row) => ({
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
        <div className="framework-scale-card">
          <div className="framework-scale-card-title">Base Settings</div>
          <Field label={sizeMinLabel}>
            <SizeInput
              label="Min base size"
              value={g.minSize ?? 16}
              onChange={(n) => onChange({ ...g, minSize: n })}
            />
          </Field>
          <Field label="Min Scale Ratio">
            <RatioField
              label="Min scale ratio"
              value={minRatio}
              onChange={(n) => onChange({ ...g, minRatio: n, maxRatio })}
            />
          </Field>
          <Field label={sizeMaxLabel}>
            <SizeInput
              label="Max base size"
              value={g.maxSize ?? 20}
              onChange={(n) => onChange({ ...g, maxSize: n })}
            />
          </Field>
          <Field label="Max Scale Ratio">
            <RatioField
              label="Max scale ratio"
              value={maxRatio}
              onChange={(n) => onChange({ ...g, minRatio, maxRatio: n })}
            />
          </Field>
          <Field label="Base Scale Index">
            <div aria-label="Base scale">
              <Dropdown
                value={steps[g.baseScaleIndex] ?? steps[0] ?? ''}
                options={steps.map((step) => ({ value: step, label: step }))}
                livePreview={false}
                onChange={(step) => {
                  const at = steps.indexOf(step);
                  onChange({ ...g, baseScaleIndex: at < 0 ? 0 : at });
                }}
              />
            </div>
          </Field>
          <Field label={labels.naming ?? 'Naming Convention'}>
            <input
              className="framework-scale-naming"
              aria-label="Naming convention"
              value={g.namingConvention ?? ''}
              spellCheck={false}
              onChange={(e) => onChange({ ...g, namingConvention: e.target.value })}
            />
          </Field>
        </div>
      )}

      {fluid && (
        <div className="framework-scale-preview">
          <div className="framework-scale-preview-ends">
            <button
              type="button"
              className="framework-scale-end-btn"
              aria-label="Add step before"
              disabled={!canPrepend}
              onClick={() => onChange(withSteps(g, prependRingStep(steps)))}
            >
              <PlusIcon size={12} />
            </button>
            <button
              type="button"
              className="framework-scale-end-btn"
              aria-label="Remove first step"
              disabled={!canRemove}
              onClick={() => onChange(withSteps(g, steps.slice(1)))}
            >
              <MinusIcon size={12} />
            </button>
          </div>
          {bounds.map((row, i) => {
            const isBase = i === g.baseScaleIndex;
            const varName = `--${prefix}-${row.step}`;
            const maxPreview = Math.min(Math.max(row.max, 8), 32);
            const minPreview = Math.min(Math.max(row.min, 8), 18);
            return (
              <div
                key={row.step}
                className={`framework-scale-row ${isBase ? 'is-base' : ''}`}
                data-step={row.step}
              >
                {isBase ? <span className="framework-scale-base-badge">Base</span> : null}
                <div className="framework-scale-row-name">{varName}</div>
                <div className="framework-scale-row-sizes">
                  <div className="framework-scale-row-size">
                    <span className="framework-scale-row-px">{fmtPx(row.min)}</span>
                    {spacePreview ? (
                      <span className="framework-scale-bar-track">
                        <span
                          className="framework-scale-bar"
                          style={{ width: `${Math.max(8, Math.min(100, (row.min / largest) * 100))}%` }}
                        />
                      </span>
                    ) : (
                      <span className="framework-scale-row-preview" style={{ fontSize: minPreview }}>
                        Minimum
                      </span>
                    )}
                  </div>
                  <div className="framework-scale-row-size">
                    <span className="framework-scale-row-px">{fmtPx(row.max)}</span>
                    {spacePreview ? (
                      <span className="framework-scale-bar-track">
                        <span
                          className="framework-scale-bar is-max"
                          style={{ width: `${Math.max(8, Math.min(100, (row.max / largest) * 100))}%` }}
                        />
                      </span>
                    ) : (
                      <span
                        className="framework-scale-row-preview is-max"
                        style={{ fontSize: maxPreview }}
                      >
                        Maximum
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          <div className="framework-scale-preview-ends">
            <button
              type="button"
              className="framework-scale-end-btn"
              aria-label="Add step after"
              disabled={!canAppend}
              onClick={() => onChange(withSteps(g, appendRingStep(steps)))}
            >
              <PlusIcon size={12} />
            </button>
            <button
              type="button"
              className="framework-scale-end-btn"
              aria-label="Remove last step"
              disabled={!canRemove}
              onClick={() => onChange(withSteps(g, steps.slice(0, -1)))}
            >
              <MinusIcon size={12} />
            </button>
          </div>
        </div>
      )}

      {!fluid && (
        <div className="framework-scale-manual">
          {steps.map((step, i) => {
            const size = g.manualSizes?.[i] ?? { min: g.minSize ?? 16, max: g.maxSize ?? 20 };
            const varName = `--${prefix}-${step}`;
            const patch = (part, raw) => {
              const fallback = { min: g.minSize ?? 16, max: g.maxSize ?? 20 };
              const next = (g.manualSizes ?? steps.map(() => fallback)).map((row, at) =>
                at === i ? { ...row, [part]: parsePx(raw, row[part]) } : row
              );
              onChange({ ...g, mode: 'manual', manualSizes: next });
            };
            const bar = Math.max(8, Math.min(100, (size.max / Math.max(bounds[bounds.length - 1]?.max || size.max, 1)) * 100));
            return (
              <div key={step} className="framework-scale-manual-row" data-step={step}>
                <div className="framework-scale-row-name">{varName}</div>
                <div className="framework-scale-manual-fields">
                  <SizeInput label={`${step} min`} value={size.min} onChange={(n) => patch('min', String(n))} />
                  <SizeInput label={`${step} max`} value={size.max} onChange={(n) => patch('max', String(n))} />
                  <span className="framework-scale-bar" style={{ width: `${bar}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {onChangePreferences && (
        <SectionBlock label="Preferences">
          <div className="framework-scale-prefs">
            <Field label="Root font size (px)">
              <input
                type="number"
                className="framework-scale-px"
                aria-label="Root font size"
                value={prefs.rootFontSize}
                onChange={(e) =>
                  onChangePreferences({ ...prefs, rootFontSize: parsePx(e.target.value, prefs.rootFontSize) })
                }
              />
            </Field>
            <Field label="Min screen width (px)">
              <input
                type="number"
                className="framework-scale-px"
                aria-label="Min screen width"
                value={prefs.minScreenWidth}
                onChange={(e) =>
                  onChangePreferences({ ...prefs, minScreenWidth: parsePx(e.target.value, prefs.minScreenWidth) })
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
                  onChangePreferences({ ...prefs, maxScreenWidth: parsePx(e.target.value, prefs.maxScreenWidth) })
                }
              />
            </Field>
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
