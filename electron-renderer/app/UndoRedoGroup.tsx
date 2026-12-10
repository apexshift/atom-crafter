// consumer: live preview toolbar — Undo / Redo / Undo history at the left, before the breadcrumbs (#761, #762, #858)
//
// A click always runs the APP history. ⌘Z through the menu hands the undo to
// a focused text field instead (useUndoShortcuts.ts), but pressing a button
// takes focus out of that field first, so there is no field left to hand it to.
//
// The third button opens the **Undo history**: every recorded step, newest
// first, with the undone ones (the redo side) dimmed above where you stand.
// Not "History" — that is the git timeline panel (⌥H).
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ShortcutTooltip from "../primitives/shortcuts/ShortcutTooltip.tsx";
import Tooltip from "../primitives/ui/Tooltip.tsx";
import useDismiss from "../primitives/ui/useDismiss.ts";
import PopupSurface from "../primitives/ui/PopupSurface.tsx";
import { POPUP_GAP } from "../primitives/ui/Select.tsx";
import { UndoIcon, RedoIcon, ChevronDownIcon, CheckIcon } from "../primitives/icons/index.ts";
import type { HistorySteps } from "../../engine/page/history.ts";

export type UndoRedoGroupProps = {
  steps: HistorySteps;
  onUndo: () => void;
  onRedo: () => void;
  /** Move to the point where `past.length === index`, a step at a time. */
  onGoTo: (index: number) => void;
};

const MENU_WIDTH = 260;
const ROW_HEIGHT = 26; // an estimate for popupBox's flip; the list sizes itself

export type UndoHistoryRow = {
  label: string;
  /** The `goTo` index that lands just after this step. */
  target: number;
  state: "future" | "current" | "past";
};

/** The list's rows, newest first: future (dimmed), then the past, then the start of the stack. */
export function undoHistoryRows({ past, future }: HistorySteps): UndoHistoryRow[] {
  const here = past.length;
  const ahead = future.map((label, i) => ({ label, target: here + i + 1, state: "future" as const })).reverse();
  const behind = past.map((label, i) => ({
    label,
    target: i + 1,
    state: i + 1 === here ? ("current" as const) : ("past" as const),
  }));
  behind.reverse();
  const start: UndoHistoryRow = { label: "Start", target: 0, state: here === 0 ? "current" : "past" };
  return [...ahead, ...behind, start];
}

export function UndoRedoGroup({ steps, onUndo, onRedo, onGoTo }: UndoRedoGroupProps) {
  const canUndo = steps.past.length > 0;
  const canRedo = steps.future.length > 0;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close);

  // Nothing left to list (a page switch dropped the page's steps): shut.
  useEffect(() => {
    if (!canUndo && !canRedo) setOpen(false);
  }, [canUndo, canRedo]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey); // widget-local: Escape closes the undo history.
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const wanted = (steps.past.length + steps.future.length + 1) * ROW_HEIGHT;
    // Always below the caret. The group sits at the top of the preview, and
    // flipping upward would cover the buttons that opened the list.
    const roomBelow = window.innerHeight - r.bottom - POPUP_GAP - 8;
    setPos({
      left: Math.max(8, r.left),
      top: r.bottom + POPUP_GAP,
      maxHeight: wanted > roomBelow ? Math.max(ROW_HEIGHT, roomBelow) : undefined,
    });
    // Placed once per open — a step recorded behind an open list doesn't move it.
  }, [open]);

  return (
    <>
      <ShortcutTooltip commandId="undo" side="bottom">
        <button className="titlebar-btn" aria-label="Undo" disabled={!canUndo} onClick={onUndo}>
          <UndoIcon size={14} />
        </button>
      </ShortcutTooltip>
      <ShortcutTooltip commandId="redo" side="bottom">
        <button className="titlebar-btn" aria-label="Redo" disabled={!canRedo} onClick={onRedo}>
          <RedoIcon size={14} />
        </button>
      </ShortcutTooltip>
      <span ref={wrapRef} className="undo-history">
        <Tooltip content="Undo history" side="bottom" align="center">
          <button
            ref={btnRef}
            className="titlebar-btn undo-history-btn"
            aria-label="Undo history"
            aria-haspopup="menu"
            aria-expanded={open}
            disabled={!canUndo && !canRedo}
            onClick={() => setOpen((o) => !o)}
          >
            <ChevronDownIcon size={10} />
          </button>
        </Tooltip>
        {open && (
          <PopupSurface
            role="menu"
            aria-label="Undo history"
            className="undo-history-menu"
            style={{ width: MENU_WIDTH, ...pos }}
          >
            {undoHistoryRows(steps).map((row) => (
              <div
                key={`${row.state}:${row.target}`}
                role="menuitem"
                tabIndex={-1}
                className="undo-history-item"
                data-state={row.state}
                aria-current={row.state === "current" ? "step" : undefined}
                onClick={() => {
                  setOpen(false);
                  onGoTo(row.target);
                }}
              >
                <span className="undo-history-label">{row.label}</span>
                {row.state === "current" && <CheckIcon size={11} />}
              </div>
            ))}
          </PopupSurface>
        )}
      </span>
    </>
  );
}
