import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './BreakpointManagerPopover.css';
import { DragIcon, PlusIcon } from '../icons/index.ts';
import { BREAKPOINT_ICON_IDS, breakpointIconComponent, breakpointIconComponentFor, breakpointIconIdFor } from '../icons/breakpointIconCatalog.ts';
import { addBreakpoint, reorderBreakpoints, updateBreakpoint, type Breakpoint } from '../breakpointEditing.ts';
import { inOwnedPopup } from '../style-panel/lib/popup-layer.ts';

const WIDTH = 300;

// The breakpoint manager popover (#211) — reachable from the canvas
// breakpoint buttons' own trigger (see PreviewPane's device-manage-btn), not
// a Framework panel tab: breakpoints work whether or not Framework is on.
// Add / rename / reorder / icon only — deleting, flagging base, or pausing a
// breakpoint are engine-backed actions sequenced after the compiled engine
// ticket (#208), so they aren't here.
export default function BreakpointManagerPopover({
  anchorEl,
  breakpoints,
  onChange,
  onClose,
}: {
  anchorEl: HTMLElement;
  breakpoints: Breakpoint[];
  onChange?: (next: Breakpoint[]) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<Breakpoint[]>(breakpoints);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [iconPickerFor, setIconPickerFor] = useState<string | null>(null);
  const labelRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const justAddedRef = useRef<string | null>(null);
  // The width field's typed text, decoupled from the committed number while
  // a row is being edited — binding the input straight to bp.maxWidth made
  // React snap it back to the old digits the instant a clear/retype passed
  // through an empty or non-finite intermediate value (valueAsNumber = NaN).
  const [widthDrafts, setWidthDrafts] = useState<Record<string, string>>({});

  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const a = anchorEl.getBoundingClientRect();
    const gap = 6;
    const h = el.offsetHeight;
    const below = a.bottom + gap + h <= window.innerHeight;
    const left = Math.min(Math.max(8, a.right - WIDTH), window.innerWidth - WIDTH - 8);
    setPos({ top: below ? a.bottom + gap : Math.max(gap, a.top - gap - h), left });
  }, [anchorEl, list.length, iconPickerFor]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (inOwnedPopup(t, rootRef.current)) return;
      if (rootRef.current?.contains(t) || anchorEl.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey); // widget-local: Escape closes the breakpoint manager.
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, anchorEl]);

  useEffect(() => {
    if (!justAddedRef.current) return;
    const input = labelRefs.current[justAddedRef.current];
    if (input) {
      input.focus();
      input.select();
    }
    justAddedRef.current = null;
  }, [list]);

  function commit(next: Breakpoint[]) {
    setList(next);
    onChange?.(next);
  }

  function handleAdd() {
    const next = addBreakpoint(list, { label: 'New breakpoint', maxWidth: 320, icon: 'phone' });
    justAddedRef.current = next.at(-1)!.id;
    commit(next);
  }

  return createPortal(
    <div
      ref={rootRef}
      className="bp-manager"
      role="dialog"
      aria-label="Manage breakpoints"
      style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
    >
      <div className="bp-manager_title">Breakpoints</div>
      <ul className="bp-manager_list">
        {list.map((bp, index) => {
          const Icon = breakpointIconComponentFor(bp);
          const pickerOpen = iconPickerFor === bp.id;
          return (
            <li
              key={bp.id}
              className={`bp-manager_row ${dragOver === index ? 'is-drop-target' : ''} ${dragFrom === index ? 'is-dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(index);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom != null) commit(reorderBreakpoints(list, dragFrom, index));
                setDragFrom(null);
                setDragOver(null);
              }}
            >
              <div className="bp-manager_row-main">
                <span
                  className="bp-manager_grip"
                  draggable
                  onDragStart={(e) => {
                    setDragFrom(index);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(index));
                  }}
                  onDragEnd={() => {
                    setDragFrom(null);
                    setDragOver(null);
                  }}
                  title="Drag to reorder"
                  aria-label="Drag to reorder"
                >
                  <DragIcon size={11} />
                </span>
                <button
                  type="button"
                  className="bp-manager_icon-btn"
                  aria-label={`Change icon for ${bp.label}`}
                  title="Change icon"
                  onClick={() => setIconPickerFor(pickerOpen ? null : bp.id)}
                >
                  <Icon size={13} />
                </button>
                <input
                  ref={(el) => {
                    labelRefs.current[bp.id] = el;
                  }}
                  className="bp-manager_label"
                  aria-label="Breakpoint name"
                  value={bp.label}
                  onChange={(e) => setList(updateBreakpoint(list, bp.id, { label: e.target.value }))}
                  onBlur={() => onChange?.(list)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                />
                {bp.maxWidth == null ? (
                  <span className="bp-manager_fills">Fills</span>
                ) : (
                  <input
                    className="bp-manager_width"
                    type="text"
                    inputMode="numeric"
                    aria-label={`Width for ${bp.label}`}
                    value={widthDrafts[bp.id] ?? String(bp.maxWidth)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (/^\d*$/.test(raw)) setWidthDrafts((d) => ({ ...d, [bp.id]: raw }));
                    }}
                    onBlur={() => {
                      const n = parseInt(widthDrafts[bp.id] ?? '', 10);
                      const next = Number.isFinite(n) && n > 0 ? updateBreakpoint(list, bp.id, { maxWidth: n }) : list;
                      setWidthDrafts((d) => {
                        const { [bp.id]: _drop, ...rest } = d;
                        return rest;
                      });
                      if (next !== list) commit(next);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                  />
                )}
              </div>
              {pickerOpen && (
                <div className="bp-manager_icon-grid">
                  {BREAKPOINT_ICON_IDS.map((id) => {
                    const OptIcon = breakpointIconComponent(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`bp-manager_icon-opt ${breakpointIconIdFor(bp) === id ? 'is-selected' : ''}`}
                        aria-label={id}
                        title={id}
                        onClick={() => {
                          commit(updateBreakpoint(list, bp.id, { icon: id }));
                          setIconPickerFor(null);
                        }}
                      >
                        <OptIcon size={13} />
                      </button>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className="bp-manager_add" onClick={handleAdd}>
        <PlusIcon size={11} />
        Add breakpoint
      </button>
    </div>,
    document.body,
  );
}
