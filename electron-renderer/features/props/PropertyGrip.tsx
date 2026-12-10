// Focusable reorder handle for PropertyList rows. Pointer drag still starts
// via useListReorder on the row (`data-drag-through` lets the grip join that
// gesture). ArrowUp/ArrowDown on the focused grip move by one gap — same
// insertion-index contract as drag (`to` is the gap before removal).

import React from 'react';
import { DragIcon } from '../../primitives/icons/index.ts';

export type PropertyGripProps = {
  label: string;
  index: number;
  count: number;
  disabled?: boolean;
  /** Shown when disabled — e.g. advanced contracts that refuse reorder. */
  disabledTitle?: string;
  onMove: (from: number, to: number) => void;
};

export default function PropertyGrip({
  label,
  index,
  count,
  disabled,
  disabledTitle,
  onMove,
}: PropertyGripProps) {
  const inert = !!disabled || count < 2;
  return (
    <button
      type="button"
      className="prop-grip"
      data-drag-through
      aria-label={`Reorder ${label}`}
      title={
        disabledTitle ??
        (inert ? 'Drag to reorder' : 'Drag to reorder (or use arrow keys)')
      }
      disabled={inert}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (inert) return;
        if (e.key === 'ArrowUp' && index > 0) {
          e.preventDefault();
          e.stopPropagation();
          onMove(index, index - 1);
        } else if (e.key === 'ArrowDown' && index < count - 1) {
          e.preventDefault();
          e.stopPropagation();
          onMove(index, index + 2);
        }
      }}
    >
      <DragIcon size={10} />
    </button>
  );
}
