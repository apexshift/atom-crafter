// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { groupedMenuItems, menuTitle } from '../../electron-renderer/features/structure/elementMenu.ts';
import { layoutMenuHeader, layoutMenuItems } from '../../electron-renderer/features/structure/layoutMenu.ts';

const css = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../../electron-renderer/app/manager-views.css'),
  'utf8',
);

function ruleBody(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  const from = css.indexOf('{', start);
  return css.slice(from, css.indexOf('}', from) + 1);
}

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

  test('empty slot hints take leftover row space; the menu button does not', () => {
    const lane = ruleBody('.structure-lane-head');
    const hint = ruleBody('.structure-lane-head .prop-preview');
    expect(lane).toContain('flex-wrap: nowrap');
    expect(lane).not.toContain('flex-wrap: wrap;');
    expect(hint).toContain('margin-left: auto');
    expect(hint).toContain('text-align: right');
    expect(hint).toContain('flex: 0 0 auto');
    expect(hint).toContain('white-space: nowrap');
    expect(ruleBody('.structure-lane-head .label')).toContain('text-overflow: ellipsis');
    expect(ruleBody('.structure-lane-head .row-action')).toContain('margin-left: 0');
    expect(ruleBody('.structure-node .row-action')).not.toContain('margin-left: auto');
    expect(ruleBody('.panel__body__view[aria-label="Page structure"]')).toContain('overflow-x: hidden');
    expect(ruleBody('.structure-host-box > .structure-node .label')).toContain('min-width: min-content');
  });
});
