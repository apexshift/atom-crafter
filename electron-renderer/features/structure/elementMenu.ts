import { relatedTags } from '../../../engine/schema/tagFamilies.ts';
import type { StructureRow, StructureRowKind } from './rowList.ts';

export const ELEMENT_MENU_GROUPS = [
  'move',
  'labels-and-styles',
  'clipboard',
  'visibility',
  'structure',
  'branch',
  'components',
] as const;

export type ElementMenuGroup = (typeof ELEMENT_MENU_GROUPS)[number];

export type ElementMenuAction =
  | 'rename'
  | 'change-tag'
  | 'move-to-class'
  | 'copy'
  | 'paste'
  | 'duplicate'
  | 'delete'
  | 'hide'
  | 'expand-inside'
  | 'collapse-inside'
  | 'open-component'
  | 'unlink'
  | 'convert';

export type ElementMenuItem = {
  action: ElementMenuAction;
  group: ElementMenuGroup;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  tooltip?: string;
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
};

export const CHANGE_TAG_DISABLED_HINT = 'This tag has no related tags.';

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
  const showChangeTag = (row.kind === 'element' || row.kind === 'component') && !!tag;
  const canChange = chipCanChangeTag(row.kind, tag);

  if (caps.canRename) {
    items.push({
      action: 'rename',
      group: 'labels-and-styles',
      label: caps.hasLabel ? 'Rename label…' : 'Add label…',
      shortcut: 'F2',
    });
  }
  if (showChangeTag) {
    items.push({
      action: 'change-tag',
      group: 'labels-and-styles',
      label: 'Change tag…',
      disabled: !canChange,
      ...(canChange ? {} : { tooltip: CHANGE_TAG_DISABLED_HINT }),
    });
  }
  if (caps.canMoveToClass) {
    items.push({
      action: 'move-to-class',
      group: 'labels-and-styles',
      label: 'Move styles to a class…',
    });
  }

  items.push(
    { action: 'copy', group: 'clipboard', label: 'Copy', shortcut: '⌘C' },
    { action: 'paste', group: 'clipboard', label: 'Paste', shortcut: '⌘V', disabled: !caps.canPaste },
    { action: 'duplicate', group: 'clipboard', label: 'Duplicate', shortcut: '⌘D' },
    { action: 'delete', group: 'clipboard', label: 'Delete', shortcut: '⌫' },
    { action: 'hide', group: 'visibility', label: caps.hideLabel },
  );

  if (caps.subtree === 'expand') {
    items.push({
      action: 'expand-inside',
      group: 'branch',
      label: 'Expand everything inside',
    });
  } else if (caps.subtree === 'collapse') {
    items.push({
      action: 'collapse-inside',
      group: 'branch',
      label: 'Collapse everything inside',
    });
  }

  if (caps.canOpenComponent) {
    items.push({
      action: 'open-component',
      group: 'components',
      label: 'Open component',
    });
  }
  items.push(
    {
      action: 'unlink',
      group: 'components',
      label: 'Unlink component',
      shortcut: '⇧⌘U',
      disabled: !caps.canUnlink,
    },
    {
      action: 'convert',
      group: 'components',
      label: 'Convert to component…',
      shortcut: '⇧⌘A',
      disabled: !caps.canConvert,
    },
  );

  return items;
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
