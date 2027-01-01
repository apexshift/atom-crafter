import React from 'react';
import { CollapseVerticalIcon, ExpandVerticalIcon } from '../../primitives/icons/index.ts';
import type { Node } from '../../../engine/page/pageModel.js';
import { slotLaneLabel, type StructureRow } from './rowList.ts';

export function StructureRowActions({
  row,
  node,
  toggleCollapse,
  openContextMenu,
}: {
  row: StructureRow;
  node: Node | null;
  toggleCollapse: (node: Node, subtree?: boolean) => void;
  openContextMenu: (x: number, y: number, row: StructureRow) => void;
}) {
  const face =
    row.kind === 'slot' || row.kind === 'undeclared'
      ? slotLaneLabel(row.slot ?? row.label)
      : row.label || row.chip?.title || row.kind;
  const expanded = !row.collapsed;
  return (
    <span className="structure-row-actions">
      {row.hasKids && node && row.kind !== 'slot' && row.kind !== 'undeclared' ? (
        <button
          type="button"
          className="ghost row-action"
          aria-label={expanded ? 'Collapse this and everything inside' : 'Expand this and everything inside'}
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            toggleCollapse(node, true);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          draggable={false}
        >
          {expanded ? <CollapseVerticalIcon size={12} /> : <ExpandVerticalIcon size={12} />}
        </button>
      ) : null}
      <button
        type="button"
        className="ghost row-action structure-row-kebab"
        aria-label={`Open menu for ${face}`}
        tabIndex={-1}
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          openContextMenu(rect.left, rect.bottom + 2, row);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        draggable={false}
      >
        ⠇
      </button>
    </span>
  );
}
