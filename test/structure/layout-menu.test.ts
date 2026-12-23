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
    const name = ruleBody('.structure-lane-head .label');
    const empty = ruleBody('.prop-preview.is-empty-slot');
    expect(lane).toContain('flex-wrap: wrap');
    expect(lane).toContain('height: auto');
    expect(hint).toContain('margin-left: auto');
    expect(hint).toContain('text-align: right');
    expect(hint).toContain('white-space: nowrap');
    expect(name).toContain('min-width: min-content');
    expect(name).toContain('overflow: visible');
    expect(empty).toContain('overflow: visible');
    expect(empty).toContain('min-width: min-content');
    expect(empty).not.toContain('text-overflow: ellipsis');
    expect(ruleBody('.structure-lane-head .row-action')).toContain('margin-left: 0');
    expect(ruleBody('.structure-node .row-action')).not.toContain('margin-left: auto');
    expect(ruleBody('.panel__body__view[aria-label="Page structure"]')).toContain('overflow-x: auto');
    expect(ruleBody('.structure-host-box > .structure-node .label')).toContain('min-width: min-content');
  });
});

describe('structure visual polish', () => {
  test('cards use prototype-e density, green selection, and content-sized tracks', () => {
    const card = ruleBody('.structure-node');
    expect(card).toContain('height: 30px');
    expect(card).toContain('width: fit-content');
    expect(card).toContain('min-width: max(calc(100% - var(--structure-indent, 0px)), var(--structure-row-min))');
    expect(card).toContain('padding: 0 var(--space-3) 0 var(--space-4)');
    expect(card).toContain('border-radius: var(--radius-xs)');
    expect(card).toContain('border: 1px solid var(--color-border-default)');
    expect(ruleBody('.structure-node.selected')).toContain('border-color: var(--structure-card-selected-border)');
    expect(ruleBody('.structure-node.selected')).toContain('background: var(--color-structure-action-selected)');
    expect(css).not.toMatch(/#ffde59|#FFD700|gold/i);
    expect(ruleBody('.structure-chip.tone-element')).toContain('color: var(--color-structure-chip-element)');
    expect(ruleBody('.structure-node.selected .structure-chip.tone-element,\n.structure-node.selected .structure-chip.tone-component')).toContain(
      'background: var(--structure-chip-element)',
    );
    expect(ruleBody('.structure-node.selected .structure-chip.tone-element,\n.structure-node.selected .structure-chip.tone-component')).toContain(
      'color: var(--color-structure-chip-selected-ink)',
    );
    expect(ruleBody('.panel__body__view[aria-label="Page structure"]')).toContain('overflow-x: auto');
    expect(ruleBody('.structure-tree')).toContain('width: max-content');
    expect(ruleBody('.structure-tree')).toContain('min-width: 100%');
    expect(ruleBody('.structure-slot-box')).toContain('overflow-x: visible');
    expect(ruleBody('.structure-slot-track')).toContain('min-width: 100%');
    expect(
      ruleBody(
        '.structure-slot-track > .structure-guided-wrap,\n.structure-slot-track > .structure-host-box,\n.structure-slot-track > .structure-node',
      ),
    ).toContain('min-width: 100%');
    expect(ruleBody('.structure-slot-track > .structure-guided-wrap > .structure-node')).toContain(
      'min-width: max(calc(100% - var(--structure-indent, 0px)), var(--structure-row-min))',
    );
    expect(ruleBody('.structure-host-box')).toContain('max-width: none');
    expect(ruleBody('.structure-node.frontmatter-node.selected')).toContain('color: var(--color-text-on-info)');
    expect(ruleBody('.structure-node.frontmatter-node.selected .icon,\n.structure-node.frontmatter-node.selected .label,\n.structure-node.frontmatter-node.selected .prop-preview')).toContain(
      'color: var(--color-text-on-info)',
    );
    expect(ruleBody('.structure-menu')).toContain('min-width: 250px');
    expect(ruleBody('.structure-search-field')).toContain('height: 28px');
    expect(ruleBody('.ctx-menu-move-btn')).toContain('width: 24px');
    expect(ruleBody('.ctx-menu-move-btn')).toContain('height: 22px');
  });
});
