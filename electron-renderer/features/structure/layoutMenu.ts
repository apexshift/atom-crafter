import type { ElementMenuItem } from './elementMenu.ts';
import type { StructureRow } from './rowList.ts';

export type LayoutMenuChoice = { name: string };

export type LayoutMenuCaps = {
  subtree: 'expand' | 'collapse' | null;
};

export function layoutMenuItems(caps: LayoutMenuCaps): ElementMenuItem[] {
  const items: ElementMenuItem[] = [
    {
      action: 'change-layout',
      group: 'layout',
      label: 'Change layout',
      shortcut: '▸',
      hasPopup: true,
    },
    { action: 'open-layout', group: 'layout', label: 'Open layout file' },
    { action: 'remove-layout', group: 'layout', label: 'Remove layout' },
  ];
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
  return items;
}

export function layoutMenuHeader(row: Pick<StructureRow, 'label'>): { tag: string; label: string } {
  return { tag: 'Layout', label: row.label };
}
