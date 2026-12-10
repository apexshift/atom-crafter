// The scrollable list of a component's current props. Each row is the whole
// drag surface (see useListReorder) except for its delete button; clicking
// anywhere else selects the row.

import React from 'react';
import type { ComponentProperty } from '../../../shared/componentProperties.ts';
import useListReorder from '../../primitives/ui/useListReorder.js';
import { moveItem } from '../../component-model/arrayValue.js';
import PropertyGrip from './PropertyGrip.tsx';
import PropertyTypeIcon from './PropertyTypeIcon.tsx';
import { TrashIcon } from '../../primitives/icons/index.ts';

export type PropertyListProps = {
  props: ComponentProperty[];
  selected: string | null;
  /** Blocks select/delete/reorder (saving). */
  busy?: boolean;
  /** Blocks drag/keyboard reorder (advanced contracts). */
  reorderDisabled?: boolean;
  onSelect: (name: string) => void;
  onDelete: (name: string) => void;
  onReorder: (names: string[]) => void;
};

export default function PropertyList({
  props,
  selected,
  busy,
  reorderDisabled,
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

  const cannotReorder = !!busy || !!reorderDisabled;
  const reorderDisabledTitle = reorderDisabled
    ? 'Add or reorder declarations in this combined type in source.'
    : undefined;
  const reorder = useListReorder({
    count: props.length,
    disabled: cannotReorder,
    onMove,
  });

  if (props.length === 0) {
    return (
      <div className="prop-empty">
        No props yet. Add a prop to define what each instance can customize.
      </div>
    );
  }

  return (
    <ul className="prop-list" role="listbox" aria-label="Component props">
      {props.map((prop, i) => {
        const removable = prop.editing === 'editable';
        const deleteTitle =
          prop.editing === 'override'
            ? 'Inherited HTML attributes cannot be deleted.'
            : prop.editing === 'restricted'
              ? 'Edit this prop’s declaration in source.'
              : 'Remove';
        return (
          <li
            key={prop.name}
            role="option"
            aria-selected={selected === prop.name}
            className={`prop-row${selected === prop.name ? ' is-selected' : ''} ${reorder.rowClass(i)}`.trim()}
            {...reorder.rowProps(i)}
            onClick={() => !busy && onSelect(prop.name)}
          >
            <PropertyGrip
              label={prop.name}
              index={i}
              count={props.length}
              disabled={cannotReorder}
              disabledTitle={reorderDisabledTitle}
              onMove={onMove}
            />
            <PropertyTypeIcon type={prop.type} className="prop-row-type-icon" />
            <span className="prop-row-name">{prop.name}</span>
            <span className="prop-row-required">{prop.optional ? '' : '*'}</span>
            <button
              type="button"
              className="ghost danger prop-row-delete"
              aria-label={`Delete ${prop.name}`}
              title={deleteTitle}
              disabled={!!busy || !removable}
              onClick={(e) => {
                e.stopPropagation();
                if (!removable) return;
                onDelete(prop.name);
              }}
            >
              <TrashIcon size={11} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
