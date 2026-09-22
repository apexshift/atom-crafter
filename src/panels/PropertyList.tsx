// The scrollable list of a component's current props. Each row is the whole
// drag surface (see useListReorder) except for its delete button; clicking
// anywhere else selects the row.

import React from 'react';
import type { ComponentProperty } from '../../shared/componentProperties.ts';
import useListReorder from '../ui/useListReorder.js';
import { moveItem } from '../arrayValue.js';
import PropertyGrip from './PropertyGrip.tsx';
import PropertyTypeIcon from './PropertyTypeIcon.tsx';
import { TrashIcon } from '../icons/index.ts';

export type PropertyListProps = {
  props: ComponentProperty[];
  selected: string | null;
  disabled?: boolean;
  onSelect: (name: string) => void;
  onDelete: (name: string) => void;
  onReorder: (names: string[]) => void;
};

export default function PropertyList({
  props,
  selected,
  disabled,
  onSelect,
  onDelete,
  onReorder,
}: PropertyListProps) {
  // Deliberately a fresh closure each render, not useCallback: useListReorder
  // only attaches its window pointer listeners once `onMove`'s identity (or
  // `from`) changes after a pointerdown sets `start.current` (a ref, not
  // state) — see src/ui/useListReorder.js's early-return guard — so a
  // memoized onMove would miss that first re-render and the drag would never
  // start. VariablesView's own callers do the same for the same reason.
  const onMove = (from: number, to: number) => {
    if (from === to || from + 1 === to) return; // moveItem's own no-op case
    onReorder(moveItem(props, from, to).map((p: ComponentProperty) => p.name));
  };

  const reorder = useListReorder({
    count: props.length,
    disabled: !!disabled,
    onMove,
  });

  if (props.length === 0) {
    return <div className="cpp_empty">No props yet.</div>;
  }

  return (
    <ul className="cpp_list" role="listbox" aria-label="Component props">
      {props.map((prop, i) => (
        <li
          key={prop.name}
          role="option"
          aria-selected={selected === prop.name}
          className={`cpp_row${selected === prop.name ? ' is-selected' : ''} ${reorder.rowClass(i)}`.trim()}
          {...reorder.rowProps(i)}
          onClick={() => !disabled && onSelect(prop.name)}
        >
          <PropertyGrip disabled={disabled} />
          <PropertyTypeIcon type={prop.type} className="cpp_row-type-icon" />
          <span className="cpp_row-name">{prop.name}</span>
          <span className="cpp_row-required">{prop.optional ? '' : '*'}</span>
          <button
            type="button"
            className="ghost danger cpp_row-delete"
            title="Delete prop"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(prop.name);
            }}
          >
            <TrashIcon size={11} />
          </button>
        </li>
      ))}
    </ul>
  );
}
