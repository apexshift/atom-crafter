// consumer: editor titlebar — Undo / Redo buttons beside the code dock / terminal group (#761)
//
// A click always runs the APP history. ⌘Z through the menu hands the undo to
// a focused text field instead (useUndoShortcuts.ts), but pressing a button
// takes focus out of that field first, so there is no field left to hand it to.
//
// The history list (a separate ticket) goes in as the third button here.
import React from "react";
import ShortcutTooltip from "../shortcuts/ShortcutTooltip.tsx";
import { UndoIcon, RedoIcon } from "../icons/index.ts";

export type UndoRedoGroupProps = {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

export function UndoRedoGroup({ canUndo, canRedo, onUndo, onRedo }: UndoRedoGroupProps) {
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
    </>
  );
}
