// Purely the visual handle for PropertyList's rows. The drag gesture itself
// is driven by useListReorder's rowProps on the row element (see
// src/ui/useListReorder.js) — a pointerdown anywhere on the row starts it,
// except on a control (button/input/…), so the grip needs no handlers of its
// own. It exists so the row has something that visibly says "drag me".

import React from 'react';
import { DragIcon } from '../icons/index.ts';

export type PropertyGripProps = {
  disabled?: boolean;
  /** Shown when disabled — e.g. advanced contracts that refuse reorder. */
  disabledTitle?: string;
};

export default function PropertyGrip({ disabled, disabledTitle }: PropertyGripProps) {
  return (
    <span
      className="cpp_grip"
      title={disabled ? disabledTitle : 'Drag to reorder'}
      aria-hidden="true"
    >
      <DragIcon size={10} />
    </span>
  );
}
