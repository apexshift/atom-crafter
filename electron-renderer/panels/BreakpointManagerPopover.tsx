import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './BreakpointManagerPopover.css';
import { DragIcon, PauseIcon, PlayIcon, PlusIcon, TrashIcon } from '../primitives/icons/index.ts';
import { BREAKPOINT_ICON_IDS, breakpointIconComponent, breakpointIconComponentFor, breakpointIconIdFor } from '../primitives/icons/breakpointIconCatalog.ts';
import {
  addBreakpoint,
  pauseBreakpoint,
  reorderBreakpoints,
  setBaseBreakpoint,
  updateBreakpoint,
  type Breakpoint,
} from '../breakpoints/breakpointEditing.ts';
import type { ProjectBreakpointId } from '../../shared/breakpoints.ts';
import { inOwnedPopup } from '../features/style-panel/lib/popup-layer.ts';

const WIDTH = 320;

// The breakpoint manager popover (#211/#214) — reachable from the canvas
// breakpoint buttons' own trigger (see PreviewPane's breakpoint-manager button), not
// a Framework panel tab: breakpoints work whether or not Framework is on.
// Add / rename / reorder / icon plus the engine-backed actions (set base,
// pause, delete). Delete confirmation + toast + multi-file undo live in the
// caller (App); the popover only fires the callbacks.
export default function BreakpointManagerPopover({
  anchorEl,
  breakpoints,
  onChange,
  onSetBase,
  onPause,
  onDelete,
  onClose,
}: {
  anchorEl: HTMLElement;
  breakpoints: Breakpoint[];
  onChange?: (next: Breakpoint[]) => void;
  /** Engine-backed (#214): flag as base — caller handles recompile + toast + undo. */
  onSetBase?: (id: ProjectBreakpointId) => void;
  /** Engine-backed (#214): pause/unpause — caller handles recompile + undo. */
  onPause?: (id: ProjectBreakpointId, paused: boolean) => void;
  /** Engine-backed (#214): delete — caller confirms scope, strips model values, undoes. */
  onDelete?: (id: ProjectBreakpointId) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<Breakpoint[]>(breakpoints);
  // Engine-backed actions update the parent list (and may confirm first); keep
  // the local rows in step when that list lands back as props.
  useEffect(() => { setList(breakpoints); }, [breakpoints]);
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
      aria-modal="true"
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
              className={`bp-manager_row ${dragOver === index ? 'is-drop-target' : ''} ${dragFrom === index ? 'is-dragging' : ''} ${bp.paused ? 'is-paused' : ''}`}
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
                    // eslint-disable-next-line local/no-unvalidated-assertion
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
                      // eslint-disable-next-line local/no-unvalidated-assertion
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
                        aria-label={`Select ${id} icon`}
                        aria-pressed={breakpointIconIdFor(bp) === id}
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
              <div className="bp-manager_actions">
                {bp.base ? (
                  <span className="bp-manager_base-badge" title="Cascade root — unqualified, no media query">
                    Base
                  </span>
                ) : (
                  <button
                    type="button"
                    className="bp-manager_action"
                    aria-label={`Set ${bp.label} as base`}
                    title="Set as base"
                    onClick={() => {
                      const next = setBaseBreakpoint(list, bp.id);
                      if (next === list) return;
                      setList(next);
                      onSetBase ? onSetBase(bp.id) : onChange?.(next);
                    }}
                  >
                    Set as base
                  </button>
                )}
                <button
                  type="button"
                  className={`bp-manager_action-icon ${bp.paused ? 'is-active' : ''}`}
                  aria-label={bp.paused ? `Unpause ${bp.label}` : `Pause ${bp.label}`}
                  title={bp.base ? 'Base cannot be paused' : bp.paused ? 'Unpause' : 'Pause'}
                  disabled={Boolean(bp.base)}
                  onClick={() => {
                    const nextPaused = !bp.paused;
                    const next = pauseBreakpoint(list, bp.id, nextPaused);
                    if (next === list) return;
                    setList(next);
                    onPause ? onPause(bp.id, nextPaused) : onChange?.(next);
                  }}
                >
                  {bp.paused ? <PlayIcon size={11} /> : <PauseIcon size={11} />}
                </button>
                <button
                  type="button"
                  className="bp-manager_action-icon is-danger"
                  aria-label={`Delete ${bp.label}`}
                  title={bp.base ? 'Set another base before deleting' : 'Delete'}
                  disabled={Boolean(bp.base) || list.length <= 1}
                  onClick={() => {
                    if (bp.base || list.length <= 1) return;
                    onDelete ? onDelete(bp.id) : undefined;
                  }}
                >
                  <TrashIcon size={11} />
                </button>
              </div>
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
