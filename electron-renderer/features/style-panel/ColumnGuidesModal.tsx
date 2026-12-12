// consumer: PreviewPane — column guide settings opened from the Guides button
import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { columnGuideCount, positiveColumnCount, type ColumnGuidesSettings } from '../../../shared/columnGuides.ts';
import ColorSwatch from './components/ColorSwatch.tsx';
import DragSlider from './components/DragSlider.tsx';
import VariableConnect from './VariableConnect.tsx';
import { inOwnedPopup } from './lib/popup-layer.ts';
import { useDomListener } from '../../framework';
import './utilities.css';
import './embed-editor.css';

// The Guides button opens this modal. It uses the app's own modal shell, the
// panel's on/off switch, the colour swatch, the drag slider, and the variable
// field. Escape, a press on the scrim, and a press in the iframe close it.
export default function ColumnGuidesModal({
  settings,
  siteColumns,
  onVisible,
  onChange,
  onClose,
}: {
  settings: ColumnGuidesSettings;
  /** Last computed `--site-columns`, or null before the preview has answered. */
  siteColumns: string | null;
  onVisible: (visible: boolean) => void;
  onChange: (patch: Partial<ColumnGuidesSettings>, live?: boolean) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useDomListener(() => document, 'mousedown', (e) => {
    const t = e.target instanceof Node ? e.target : null;
    if (inOwnedPopup(t, dialogRef.current)) return;
    if (dialogRef.current?.contains(t)) return;
    onClose();
  });
  // widget-local: Escape closes column guide settings.
  useDomListener(() => document, 'keydown', (e) => {
    if (!(e instanceof KeyboardEvent) || e.key !== 'Escape') return;
    const nested = e.target instanceof Element ? e.target.closest('[role="dialog"]') : null;
    if (nested && nested !== dialogRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    onClose();
  }, { capture: true });

  const pct = Math.round(settings.opacity * 100);
  const shownColumns = columnGuideCount(settings, siteColumns);
  const tokenRejected = settings.followSiteColumns
    && siteColumns != null
    && positiveColumnCount(siteColumns) == null;

  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Column guide settings"
      >
        <div className="modal-header">Column guides</div>
        <div className="modal-body">
          <SettingRow label="Guide">
            <OnOff label="Guide" on={settings.visible} onChange={onVisible} />
          </SettingRow>
          <SettingRow label="Columns">
            <TextValue
              label="Columns"
              value={String(shownColumns)}
              commit={(raw, edited) => {
                const n = positiveColumnCount(raw);
                if (n == null || !edited) return;
                if (!settings.followSiteColumns && n === settings.columns) return;
                onChange({ columns: n, followSiteColumns: false });
              }}
            />
          </SettingRow>
          {tokenRejected && <p className="column-guides_token">--site-columns is not a positive integer</p>}
          <SettingRow label="Follow --site-columns">
            <OnOff
              label="Follow --site-columns"
              on={settings.followSiteColumns}
              onChange={(followSiteColumns) => onChange({ followSiteColumns })}
            />
          </SettingRow>
          <SettingRow label="Colour">
            <div className="embed-editor_type-field">
              <ColorSwatch
                value={settings.colour}
                ariaLabel="Choose colour"
                onChange={(colour, live) => { if (colour.trim()) onChange({ colour }, live); }}
              />
              <TextValue
                label="Colour"
                value={settings.colour}
                prop="color"
                commit={(colour) => onChange({ colour })}
              />
            </div>
          </SettingRow>
          <SettingRow label="Opacity">
            <div className="embed-editor_shadow-field">
              <DragSlider
                value={pct}
                min={0}
                max={100}
                ariaLabel="Opacity"
                onPreview={() => {}}
                onInput={(p) => onChange({ opacity: p / 100 }, true)}
                onCommit={(p) => onChange({ opacity: p / 100 })}
              />
              <TextValue
                label="Opacity"
                value={String(settings.opacity)}
                prop="opacity"
                live={(raw) => {
                  const n = Number(raw);
                  if (raw.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 1) onChange({ opacity: n });
                }}
                commit={(raw) => {
                  const n = Number(raw);
                  if (raw.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 1) onChange({ opacity: n });
                }}
              />
            </div>
          </SettingRow>
          <SettingRow label="Numbers">
            <OnOff label="Numbers" on={settings.numbers} onChange={(numbers) => onChange({ numbers })} />
          </SettingRow>
          <div className="column-guides_split" />
          <SettingRow label="Margin">
            <TextValue label="Margin" value={settings.margin} prop="margin" commit={(margin) => onChange({ margin })} />
          </SettingRow>
          <SettingRow label="Gutter">
            <TextValue label="Gutter" value={settings.gutter} prop="gap" commit={(gutter) => onChange({ gutter })} />
          </SettingRow>
          <SettingRow label="Max width">
            <TextValue label="Max width" value={settings.maxWidth} prop="max-width" commit={(maxWidth) => onChange({ maxWidth })} />
          </SettingRow>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="embed-editor_decl">
      <span>{label}</span>
      {children}
    </div>
  );
}

function OnOff({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={`embed-editor_switch${on ? ' is-on' : ''}`}>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="embed-editor_switch-label">{on ? 'On' : 'Off'}</span>
    </label>
  );
}

function TextValue({
  label,
  value,
  prop,
  live,
  commit,
}: {
  label: string;
  value: string;
  prop?: string;
  live?: (value: string) => void;
  commit: (value: string, edited?: boolean) => void;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  const edited = useRef(false);
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    setSeenValue(value);
    if (!focused.current) setDraft(value);
  }
  const field = (
    <input
      className="u-input"
      aria-label={label}
      value={draft}
      spellCheck={false}
      onChange={(e) => {
        edited.current = true;
        setDraft(e.target.value);
        live?.(e.target.value);
      }}
      onFocus={() => { focused.current = true; }}
      onBlur={(e) => {
        focused.current = false;
        const changed = edited.current;
        edited.current = false;
        const next = e.currentTarget.value.trim();
        if (next) commit(next, changed);
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
  if (!prop) return field;
  return (
    <VariableConnect className="is-fill" ariaLabel={`Connect ${label} to a variable`} prop={prop} onPick={commit}>
      {field}
    </VariableConnect>
  );
}
