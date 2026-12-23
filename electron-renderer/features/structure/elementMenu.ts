import {
  planStructureInsert,
  STRUCTURE_DIV_ITEM,
  STRUCTURE_INSERT_REASONS,
  type StructureInsertAnchor,
} from '../../../engine/page/structureInsert.ts';
import {
  structureMoveCaps,
  type StructureMoveCap,
  type StructureMoveDir,
} from '../../../engine/page/structureMove.ts';
import { STRUCTURE_BULK_REASONS } from '../../../engine/page/structureBulk.ts';
import { type StructureWrapCap } from '../../../engine/page/structureWrap.ts';
import type { Insertable } from '../../../engine/page/insertable.ts';
import type { PageModel } from '../../../engine/page/pageModel.ts';
import { relatedTags } from '../../../engine/schema/tagFamilies.ts';
import type { StructureRow, StructureRowKind } from './rowList.ts';

export const ELEMENT_MENU_GROUPS = [
  'move',
  'layout',
  'labels-and-styles',
  'clipboard',
  'visibility',
  'structure',
  'branch',
  'components',
] as const;

export type ElementMenuGroup = (typeof ELEMENT_MENU_GROUPS)[number];

export type ElementMenuAction =
  | 'move-out'
  | 'move-in'
  | 'move-up'
  | 'move-down'
  | 'rename'
  | 'change-tag'
  | 'move-to-class'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'duplicate'
  | 'delete'
  | 'hide'
  | 'hide-on-canvas'
  | 'expand-inside'
  | 'collapse-inside'
  | 'open-component'
  | 'unlink'
  | 'convert'
  | 'add-child'
  | 'add-child-search'
  | 'insert-after'
  | 'insert-after-search'
  | 'wrap-in-div'
  | 'unwrap'
  | 'change-layout'
  | 'open-layout'
  | 'remove-layout';

export type ElementMenuItem = {
  action: ElementMenuAction;
  group: ElementMenuGroup;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  tooltip?: string;
  hasPopup?: boolean;
};

export type ElementMenuCaps = {
  hasLabel: boolean;
  canRename: boolean;
  canPaste: boolean;
  canMoveToClass: boolean;
  canConvert: boolean;
  canUnlink: boolean;
  canOpenComponent: boolean;
  hideLabel: 'Hide element' | 'Show element';
  subtree: 'expand' | 'collapse' | null;
  selectedCount?: number;
  addChild?: { disabled: boolean; tooltip?: string };
  addChildSearch?: { disabled: boolean; tooltip?: string };
  insertAfter?: { disabled: boolean; tooltip?: string };
  insertAfterSearch?: { disabled: boolean; tooltip?: string };
  wrap?: StructureWrapCap;
  unwrap?: StructureWrapCap;
  move?: Record<StructureMoveDir, StructureMoveCap>;
};

export const CHANGE_TAG_DISABLED_HINT = 'This tag has no related tags.';
export const SELECT_ONE_REASON = STRUCTURE_BULK_REASONS.selectOne;

export function chipCanChangeTag(kind: StructureRowKind, tag: string | null | undefined): boolean {
  if (kind !== 'element' || !tag || tag === 'TAG') return false;
  return relatedTags(tag) !== null;
}

export function elementChipDisabled(kind: StructureRowKind, tag: string | null | undefined): boolean {
  if (kind !== 'element' || !tag) return false;
  return !chipCanChangeTag(kind, tag);
}

export function elementMenuItems(
  row: Pick<StructureRow, 'kind' | 'chip' | 'hasKids'>,
  caps: ElementMenuCaps,
): ElementMenuItem[] {
  const items: ElementMenuItem[] = [];
  const tag = row.chip?.title ?? null;
  const several = (caps.selectedCount ?? 1) > 1;
  const oneOnly = several ? { disabled: true, tooltip: SELECT_ONE_REASON } : null;
  items.push(...moveItems(row.kind, caps.move));
  const showChangeTag = (row.kind === 'element' || row.kind === 'component') && !!tag;
  const canChange = chipCanChangeTag(row.kind, tag);

  if (caps.canRename) {
    items.push({
      action: 'rename',
      group: 'labels-and-styles',
      label: caps.hasLabel ? 'Rename label…' : 'Add label…',
      shortcut: 'F2',
      ...(oneOnly ?? {}),
    });
  }
  if (showChangeTag) {
    items.push({
      action: 'change-tag',
      group: 'labels-and-styles',
      label: 'Change tag…',
      disabled: several || !canChange,
      ...(several
        ? { tooltip: SELECT_ONE_REASON }
        : canChange
          ? {}
          : { tooltip: CHANGE_TAG_DISABLED_HINT }),
    });
  }
  if (caps.canMoveToClass) {
    items.push({
      action: 'move-to-class',
      group: 'labels-and-styles',
      label: 'Move styles to a class…',
      ...(oneOnly ?? {}),
    });
  }

  if (row.kind !== 'slot' && row.kind !== 'undeclared') {
    items.push(
      { action: 'copy', group: 'clipboard', label: 'Copy', shortcut: '⌘C' },
      { action: 'cut', group: 'clipboard', label: 'Cut', shortcut: '⌘X' },
      { action: 'paste', group: 'clipboard', label: 'Paste', shortcut: '⌘V', disabled: !caps.canPaste },
      { action: 'duplicate', group: 'clipboard', label: 'Duplicate', shortcut: '⌘D' },
      { action: 'delete', group: 'clipboard', label: 'Delete', shortcut: '⌫' },
      { action: 'hide', group: 'visibility', label: caps.hideLabel, shortcut: '⇧⌘H' },
      { action: 'hide-on-canvas', group: 'visibility', label: 'Hide on canvas' },
    );
  }

  items.push(...structureInsertItems(row.kind, overlayInsertCaps(caps, oneOnly)));

  if (row.kind !== 'slot' && row.kind !== 'undeclared' && caps.subtree === 'expand') {
    items.push({
      action: 'expand-inside',
      group: 'branch',
      label: 'Expand everything inside',
    });
  } else if (row.kind !== 'slot' && row.kind !== 'undeclared' && caps.subtree === 'collapse') {
    items.push({
      action: 'collapse-inside',
      group: 'branch',
      label: 'Collapse everything inside',
    });
  }

  if (row.kind !== 'slot' && row.kind !== 'undeclared') {
    if (caps.canOpenComponent) {
      items.push({
        action: 'open-component',
        group: 'components',
        label: 'Open component',
        ...(oneOnly ?? {}),
      });
    }
    items.push(
      {
        action: 'unlink',
        group: 'components',
        label: 'Unlink component',
        shortcut: '⇧⌘U',
        disabled: several || !caps.canUnlink,
        ...(several ? { tooltip: SELECT_ONE_REASON } : {}),
      },
      {
        action: 'convert',
        group: 'components',
        label: 'Convert to component…',
        shortcut: '⇧⌘A',
        disabled: several || !caps.canConvert,
        ...(several ? { tooltip: SELECT_ONE_REASON } : {}),
      },
    );
  }

  return items;
}

function overlayInsertCaps(
  caps: ElementMenuCaps,
  oneOnly: { disabled: boolean; tooltip: string } | null,
): ElementMenuCaps {
  if (!oneOnly) return caps;
  return {
    ...caps,
    addChild: oneOnly,
    addChildSearch: oneOnly,
    insertAfter: oneOnly,
    insertAfterSearch: oneOnly,
  };
}

const MOVE_ITEMS: Array<{
  dir: StructureMoveDir;
  action: ElementMenuAction;
  label: string;
  shortcut: string;
}> = [
  { dir: 'out', action: 'move-out', label: 'Move out', shortcut: '⇧⌘←' },
  { dir: 'in', action: 'move-in', label: 'Move in', shortcut: '⇧⌘→' },
  { dir: 'up', action: 'move-up', label: 'Move up', shortcut: '⇧⌘↑' },
  { dir: 'down', action: 'move-down', label: 'Move down', shortcut: '⇧⌘↓' },
];

export function moveArrow(action: ElementMenuAction): string | null {
  switch (action) {
    case 'move-out':
      return '←';
    case 'move-in':
      return '→';
    case 'move-up':
      return '↑';
    case 'move-down':
      return '↓';
    default:
      return null;
  }
}

function moveItems(
  kind: StructureRowKind,
  caps: Record<StructureMoveDir, StructureMoveCap> | undefined,
): ElementMenuItem[] {
  if (!caps || kind === 'slot' || kind === 'undeclared') return [];
  return MOVE_ITEMS.map((item) => {
    const cap = caps[item.dir];
    return {
      action: item.action,
      group: 'move' as const,
      label: item.label,
      shortcut: item.shortcut,
      ...(cap.disabled ? { disabled: true, ...(cap.tooltip ? { tooltip: cap.tooltip } : {}) } : {}),
    };
  });
}

function insertItem(
  action: ElementMenuAction,
  label: string,
  cap: { disabled: boolean; tooltip?: string } | undefined,
  shortcut?: string,
): ElementMenuItem {
  return {
    action,
    group: 'structure',
    label,
    ...(shortcut ? { shortcut } : {}),
    ...(cap?.disabled ? { disabled: true, ...(cap.tooltip ? { tooltip: cap.tooltip } : {}) } : {}),
  };
}

function structureInsertItems(kind: StructureRowKind, caps: ElementMenuCaps): ElementMenuItem[] {
  const items = [
    insertItem('add-child', 'Add child', caps.addChild),
    insertItem('add-child-search', 'Add child…', caps.addChildSearch),
    insertItem('insert-after', 'Insert after', caps.insertAfter),
    insertItem('insert-after-search', 'Insert after…', caps.insertAfterSearch),
  ];
  if (kind === 'slot' || kind === 'undeclared') return items;
  items.push(insertItem('wrap-in-div', 'Wrap in Div', caps.wrap, '⌘⌥G'));
  items.push(insertItem('unwrap', 'Unwrap', caps.unwrap));
  return items;
}

export function structureAnchor(row: Pick<StructureRow, 'kind' | 'nodeId' | 'slot'>): StructureInsertAnchor {
  if (row.kind === 'slot' && row.slot) {
    return { type: 'slot', hostId: row.nodeId, slot: row.slot };
  }
  return { type: 'node', nodeId: row.nodeId };
}

function capFromPlan(
  plan: { ok: true } | { ok: false; reason: string },
): { disabled: boolean; tooltip?: string } {
  return plan.ok ? { disabled: false } : { disabled: true, tooltip: plan.reason };
}

function searchCap(
  plan: { ok: true } | { ok: false; reason: string },
  blocked: readonly string[],
): { disabled: boolean; tooltip?: string } {
  if (plan.ok || !blocked.includes(plan.reason)) return { disabled: false };
  return { disabled: true, tooltip: plan.reason };
}

export function structureInsertCaps(
  model: Pick<PageModel, 'nodes'>,
  row: Pick<StructureRow, 'kind' | 'nodeId' | 'slot'>,
  insertables: Insertable[] | null | undefined,
): Pick<ElementMenuCaps, 'addChild' | 'addChildSearch' | 'insertAfter' | 'insertAfterSearch'> {
  const anchor = structureAnchor(row);
  const child = planStructureInsert(model, anchor, 'child', STRUCTURE_DIV_ITEM, insertables);
  const after = planStructureInsert(model, anchor, 'after', STRUCTURE_DIV_ITEM, insertables);
  return {
    addChild: capFromPlan(child),
    addChildSearch: searchCap(child, [
      STRUCTURE_INSERT_REASONS.voidChild,
      STRUCTURE_INSERT_REASONS.noDefaultSlot,
      STRUCTURE_INSERT_REASONS.missing,
    ]),
    insertAfter: capFromPlan(after),
    insertAfterSearch: searchCap(after, [
      STRUCTURE_INSERT_REASONS.notOnSlot,
      STRUCTURE_INSERT_REASONS.missing,
    ]),
  };
}

export function groupedMenuItems(
  items: readonly ElementMenuItem[],
): Array<{ group: ElementMenuGroup; items: ElementMenuItem[] }> {
  return ELEMENT_MENU_GROUPS
    .map((group) => ({ group, items: items.filter((item) => item.group === group) }))
    .filter((entry) => entry.items.length > 0);
}

export function menuHeader(row: Pick<StructureRow, 'chip' | 'label'>): { tag: string; label: string } {
  return {
    tag: row.chip?.title ?? '',
    label: row.label,
  };
}

export function menuTitle(tag: string, label: string): string {
  return [tag, label].filter(Boolean).join(' · ') || 'Node actions';
}
