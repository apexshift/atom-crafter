// consumer: PreviewPane — column guide settings anchored to the Guides button
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { inOwnedPopup } from '../style-panel/lib/popup-layer.ts';
import './ColumnGuidesPopover.css';

const WIDTH = 280;

// Settings for the Guides button. Same dismiss and placement as the breakpoint
// gear popover: portalled, flipped when it would leave the window, closed on
// Escape and on an outside press. A press in the iframe arrives as that
// outside press through the canvas dismiss bridge.
export default function ColumnGuidesPopover({
  anchorEl,
  visible,
  gutter,
  colour,
  opacity,
  onVisible,
  onChange,
  onClose,
}: {
  anchorEl: HTMLElement;
  visible: boolean;
  gutter: string;
  colour: string;
  opacity: number;
  onVisible: (visible: boolean) => void;
  onChange: (patch: { gutter?: string; colour?: string; opacity?: number }) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [gutterDraft, setGutterDraft] = useState(gutter);
  const [colourDraft, setColourDraft] = useState(colour);
  const [opacityDraft, setOpacityDraft] = useState(String(opacity));

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const a = anchorEl.getBoundingClientRect();
    const gap = 6;
    const h = el.offsetHeight;
    const below = a.bottom + gap + h <= window.innerHeight;
    const left = Math.min(Math.max(8, a.right - WIDTH), window.innerWidth - WIDTH - 8);
    setPos({ top: below ? a.bottom + gap : Math.max(gap, a.top - gap - h), left });
  }, [anchorEl]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      const t = e.target as Node;
      if (inOwnedPopup(t, rootRef.current)) return;
      if (rootRef.current?.contains(t) || anchorEl.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey); // widget-local: Escape closes column guide settings.
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, anchorEl]);

  return createPortal(
    <div
      ref={rootRef}
      className="guides-settings"
      role="dialog"
      aria-label="Column guide settings"
      style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
    >
      <div className="guides-settings_row">
        <span>Guides</span>
        <label className={`guides-settings_switch${visible ? ' is-on' : ''}`}>
          <input
            type="checkbox"
            role="switch"
            aria-label="Guides"
            checked={visible}
            onChange={(e) => onVisible(e.target.checked)}
          />
          <span>{visible ? 'On' : 'Off'}</span>
        </label>
      </div>
      <div className="guides-settings_row">
        <span>Colour</span>
        <span className="guides-settings_field">
          <span className="guides-settings_swatch" style={{ background: colourDraft }} />
          <input
            aria-label="Colour"
            value={colourDraft}
            onChange={(e) => setColourDraft(e.target.value)}
            onBlur={(e) => {
              const value = e.currentTarget.value;
              if (value.trim() !== '') onChange({ colour: value });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </span>
      </div>
      <div className="guides-settings_row">
        <span>Opacity</span>
        <span className="guides-settings_opacity">
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            aria-label="Opacity slider"
            value={opacity}
            onChange={(e) => {
              const n = Number(e.target.value);
              setOpacityDraft(e.target.value);
              if (Number.isFinite(n)) onChange({ opacity: n });
            }}
          />
          <input
            aria-label="Opacity"
            inputMode="decimal"
            value={opacityDraft}
            onChange={(e) => {
              const value = e.target.value;
              setOpacityDraft(value);
              const n = Number(value);
              if (value.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 1) onChange({ opacity: n });
            }}
          />
        </span>
      </div>
      <div className="guides-settings_row">
        <span>Gutter</span>
        <span className="guides-settings_field">
          <input
            aria-label="Gutter"
            value={gutterDraft}
            onChange={(e) => setGutterDraft(e.target.value)}
            onBlur={(e) => {
              const value = e.currentTarget.value;
              if (value.trim() !== '') onChange({ gutter: value });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </span>
      </div>
    </div>,
    document.body,
  );
}
