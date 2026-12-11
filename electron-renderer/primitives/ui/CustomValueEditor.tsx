import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { popupBox } from './Select.jsx';
import { useBeforePaint, useDelay, useDomListener, useExternalSync } from '../../framework/index.ts';

const LONG_VALUE = 34;
const isLong = (value: unknown): boolean => String(value).length > LONG_VALUE || String(value).includes('\n');

/** Is the value wider than the field showing it? */
function doesNotFit(container: ParentNode | null | undefined, value: unknown): boolean {
  // The token editor first, and only then the plain input: with a code field
  // the input is always in the DOM, hidden behind the editor, and a selector
  // that took either would have measured the invisible one.
  if (!container || !(container instanceof Element)) return isLong(value);
  const field =
    container.querySelector('.embed-editor_varconnect-editor') ||
    container.querySelector('.var-input') ||
    container.querySelector('input');
  // clientWidth is 0 before layout (and in jsdom); fall back to the count.
  if (!field || !(field instanceof HTMLElement) || !field.clientWidth) return isLong(value);
  return field.scrollWidth > field.clientWidth + 1 || isLong(value);
}
// One custom-value box at a time. Each cell owns its own, so the sheet holds a
// pointer to whichever is open: opening another calls this first, and it closes
// the same way pressing outside does, keeping what was typed. The press that
// opens the new one is stopped at its own cell (so the chip under it does
// nothing), and that stop is also what keeps it from reaching the open box's
// outside-press handler — hence this rather than relying on the press.
let closeOpenCustom: (() => void) | null = null;

export interface CustomValueProps {
  value: string;
  label?: string;
  anchor?: DOMRect | { left: number; top: number; bottom: number; right?: number; width?: number; height?: number } | null;
  anchorEl?: HTMLElement | null;
  /** Opened from a Style panel token value field, so undo stays on the app stack. */
  styleTokenValue?: boolean;
  wrapField?: (setDraft: (value: string) => void, field: React.ReactNode) => React.ReactNode;
  registerLayer?: (el: HTMLElement | null, anchor: HTMLElement | null) => () => void;
  onCancel: () => void;
  onSave: (value: string) => void;
}

type PopupPos = {
  left: number;
  top?: number;
  bottom?: number;
  maxHeight?: number;
};

// The whole value, in a box big enough to read it. A long value is usually a
// long expression — a clamp() of four variables, a calc() of three — and the
// thing that makes it editable is seeing all of it at once, with the chips
// where they fall.
//
// The field inside is the same one the cell uses, so a chip is still a chip:
// click it to swap the variable, type around it. Opened by clicking a long
// value, or by pressing "=" in any field.
/**
 * `value` is what to edit, `label` the quiet name in the corner (a variable's
 * name in the sheet, a property's in the style panel), `anchor` the rectangle
 * of the field it came from.
 */
const isInVarPicker = (target: EventTarget | null) => target instanceof Element && !!target.closest('.embed-editor_varpicker');

function CustomValue({ value: initial, label, anchor, anchorEl, styleTokenValue = false, wrapField, registerLayer, onCancel, onSave }: CustomValueProps): React.JSX.Element {
  const [draft, setDraft] = useState(initial);
  const [pos, setPos] = useState<PopupPos | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  useBeforePaint(() => {
    if (!anchor) return;
    const wanted = boxRef.current?.offsetHeight || 190;
    const box = popupBox(anchor, wanted, window.innerHeight);
    setPos({
      left: Math.max(8, Math.min(anchor.left, window.innerWidth - 460)),
      top: box.top,
      bottom: box.bottom,
      maxHeight: box.maxHeight,
    });
  }, [anchor]);

  useExternalSync(() => registerLayer?.(boxRef.current, anchorEl ?? null), [anchorEl, registerLayer]);

  const draftRef = useRef(draft);
  draftRef.current = draft;

  // The field you type in is the rich one, and what it holds only reaches `draft`
  // when it commits — which it does on blur. Every way of closing this box has to
  // take it out of focus FIRST, or it saves the draft from before the last edit:
  // moving the `)` past a variable chip and then clicking away used to write the
  // value back exactly as it was. The commit runs flushSync, so `draftRef` is
  // current by the time this returns.
  const commit = () => {
    const rich = boxRef.current?.querySelector('.embed-editor_varconnect-editor');
    if (
      rich instanceof HTMLElement &&
      (rich === document.activeElement || (document.activeElement instanceof Node && rich.contains(document.activeElement)))
    ) {
      rich.blur();
    }
    return draftRef.current;
  };

  useExternalSync(() => {
    const close = () => onSave(commit());
    closeOpenCustom?.();
    closeOpenCustom = close;
    return () => {
      if (closeOpenCustom === close) closeOpenCustom = null;
    };
  }, []);

  const holdStill = (e: Event) => {
    const target = e.target;
    if (!(target instanceof Node) || !boxRef.current?.contains(target)) e.preventDefault();
  };
  useDomListener(() => document, 'wheel', holdStill, { passive: false, capture: true });
  useDomListener(() => document, 'touchmove', holdStill, { passive: false, capture: true });

  useDomListener(
    () => document,
    'mousedown',
    (e) => {
      if (!boxRef.current || !(e.target instanceof Node) || boxRef.current.contains(e.target)) return;
      if (isInVarPicker(e.target)) return;
      onSave(commit());
    },
  );
  // widget-local: Escape cancels the edit, Enter saves it.
  useDomListener(
    () => document,
    'keydown',
    (e) => {
      if (!(e instanceof KeyboardEvent)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
        return;
      }
      // Enter saves from the rich field too. It swallows the key itself (blurring
      // to commit), so the textarea's own Enter handler never hears it — and the
      // footer promising "Enter to save" was only true if you happened to be in
      // the plain field behind it.
      if (e.key === 'Enter' && !e.shiftKey && e.target instanceof Node && boxRef.current?.contains(e.target)) {
        e.preventDefault();
        onSave(commit());
      }
    },
  );

  const focusIsSettled = () =>
    (document.activeElement instanceof Node && !!boxRef.current?.contains(document.activeElement)) ||
    isInVarPicker(document.activeElement);
  useDelay(
    () => {
      if (focusIsSettled()) return;
      const rich = boxRef.current?.querySelector('.embed-editor_varconnect-editor');
      if (!(rich instanceof HTMLElement)) {
        fieldRef.current?.select();
        return;
      }
      rich.focus();
      const range = document.createRange();
      range.selectNodeContents(rich);
      range.collapse(false); // the end: a long expression is edited, not replaced
      const selection = window.getSelection();
      if (!selection) return;
      selection.removeAllRanges();
      selection.addRange(range);
    },
    0,
    [initial, label, anchor, anchorEl, styleTokenValue, wrapField, registerLayer, onCancel, onSave, draft, pos],
  );

  const field = (
    <textarea
      ref={fieldRef}
      className="var-custom-input"
      value={draft}
      spellCheck={false}
      rows={4}
      onChange={(e) => setDraft(e.target.value)}
      /* Enter is handled for the whole box (see the key listener above) — a
         CSS value has no need for a line break, and the field that actually
         has focus is usually the rich one in front of this. */
    />
  )

  return createPortal(
    <div
      ref={boxRef}
      className="var-custom"
      {...(styleTokenValue ? { 'data-style-token-value': '' } : {})}
      style={{ left: pos?.left ?? -9999, top: pos?.top, bottom: pos?.bottom, maxHeight: pos?.maxHeight }}
    >
      <div className="var-custom-head">
        <span>Custom value</span>
        <span className="var-custom-name">{label}</span>
      </div>
      {/* What comes back is the finished value, not a bare binding: the field
          has already decided whether the variable replaces what was there or
          goes in at the caret (see insert-binding.ts). Running withBinding over
          it again was a second opinion on a question already answered — and
          when the first answer was "replace", it turned a picked variable into
          a wiped value. */}
      {wrapField ? wrapField(setDraft, field) : field}
      <div className="var-custom-foot">
        <span>Enter to save · Escape to cancel</span>
      </div>
    </div>,
    document.body
  );
}

// Swapping a variable keeps the expression around it: picking a new one inside
// `calc(var(--a) + 10px)` replaces the reference, not the calc.
function withBinding(value: string, binding: string): string {
  const existing = String(value).match(/var\(\s*--[A-Za-z0-9_-]+[^)]*\)/i);
  return existing ? value.replace(existing[0], binding) : binding;
}
export { CustomValue, isLong, doesNotFit, withBinding };
export default CustomValue;
