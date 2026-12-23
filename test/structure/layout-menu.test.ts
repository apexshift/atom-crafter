// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { groupedMenuItems, menuTitle } from '../../electron-renderer/features/structure/elementMenu.ts';
import { layoutMenuHeader, layoutMenuItems } from '../../electron-renderer/features/structure/layoutMenu.ts';

describe('layout menu', () => {
  test('offers change, open, remove, and expand or collapse inside', () => {
    const expanded = layoutMenuItems({ subtree: 'collapse' });
    expect(expanded.map((item) => item.action)).toEqual([
      'change-layout',
      'open-layout',
      'remove-layout',
      'collapse-inside',
    ]);
    expect(expanded.find((item) => item.action === 'change-layout')?.hasPopup).toBe(true);
    const collapsed = layoutMenuItems({ subtree: 'expand' });
    expect(collapsed.map((item) => item.action)).toEqual([
      'change-layout',
      'open-layout',
      'remove-layout',
      'expand-inside',
    ]);
  });

  test('offers no element items and no Unlink', () => {
    const items = layoutMenuItems({ subtree: 'collapse' });
    const actions = items.map((item) => item.action);
    expect(actions).not.toContain('unlink');
    expect(actions).not.toContain('copy');
    expect(actions).not.toContain('paste');
    expect(actions).not.toContain('duplicate');
    expect(actions).not.toContain('delete');
    expect(actions).not.toContain('hide');
    expect(actions).not.toContain('change-tag');
    expect(actions).not.toContain('convert');
    expect(actions).not.toContain('add-child');
    expect(groupedMenuItems(items).map((entry) => entry.group)).toEqual(['layout', 'branch']);
  });

  test('the header is Layout and the layout name', () => {
    expect(layoutMenuHeader({ label: 'Base' })).toEqual({ tag: 'Layout', label: 'Base' });
    expect(menuTitle('Layout', 'Base')).toBe('Layout · Base');
  });
});
