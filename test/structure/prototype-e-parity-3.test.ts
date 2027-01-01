import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const css = fs.readFileSync(path.join(root, 'electron-renderer/app/manager-views.css'), 'utf8');
const tree = fs.readFileSync(
  path.join(root, 'electron-renderer/features/structure/StructurePanel.tsx'),
  'utf8',
);
const searchBar = fs.readFileSync(
  path.join(root, 'electron-renderer/features/structure/StructureSearchBar.tsx'),
  'utf8',
);
const parts = fs.readFileSync(
  path.join(root, 'electron-renderer/features/structure/StructureRowParts.tsx'),
  'utf8',
);
const propsPanel = fs.readFileSync(
  path.join(root, 'electron-renderer/features/props/PropsPanel.tsx'),
  'utf8',
);

function ruleBody(source: string, selector: string): string {
  const start = source.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  const from = source.indexOf('{', start);
  return source.slice(from, source.indexOf('}', from) + 1);
}

describe('prototype E search, menus, tag picker, and labels', () => {
  test('search, menus, tag picker, and labels match Prototype E parity 3', () => {
    expect(ruleBody(css, '.structure-search')).toContain('padding: 0 0 var(--space-4)');
    expect(ruleBody(css, '.structure-search')).not.toMatch(/padding:\s*0 var\(--space-4\)/);
    expect(ruleBody(css, '.structure-search-field')).toContain('border-radius: 5px');
    expect(ruleBody(css, '.structure-search-filter')).toContain('border-radius: 5px');
    expect(ruleBody(css, '.structure-node.is-search-match')).toContain(
      'border-color: var(--color-selection-bg)',
    );
    expect(ruleBody(css, '.structure-node.is-search-match')).not.toContain('outline');
    expect(ruleBody(css, '.structure-node.is-search-dim')).toContain('opacity: 0.5');
    expect(ruleBody(css, '.structure-filter-menu')).toContain(
      'box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4)',
    );
    expect(ruleBody(css, '.structure-menu')).toContain('box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45)');
    expect(ruleBody(css, '.structure-menu')).not.toContain('--shadow-lg');
    expect(ruleBody(css, '.structure-filter-item.is-checked')).toContain(
      'color: var(--structure-card-selected-border)',
    );
    expect(ruleBody(css, '.ctx-menu-item')).toContain('font-weight: 400');
    expect(ruleBody(css, '.ctx-shortcut')).toContain('font-size: var(--font-size-sm)');
    expect(ruleBody(css, '.structure-menu .ctx-menu-item.is-danger:hover')).toContain(
      'color: var(--color-danger)',
    );
    expect(
      ruleBody(
        css,
        '.structure-menu .ctx-menu-item:disabled,\n.structure-menu .ctx-menu-item.disabled',
      ),
    ).toContain('opacity: 0.4');
    expect(ruleBody(css, '.ctx-menu-move-btn.disabled,\n.ctx-menu-move-btn:disabled')).toContain(
      'opacity: 0.3',
    );
    expect(ruleBody(css, '.ctx-menu-move-btn.disabled,\n.ctx-menu-move-btn:disabled')).toContain(
      'background: var(--color-bg-hover)',
    );
    expect(ruleBody(css, '.ctx-menu-tag')).toContain('color: var(--color-text-tertiary)');
    expect(ruleBody(css, '.structure-tag-picker')).toContain('min-width: 220px');
    expect(ruleBody(css, '.structure-tag-picker')).toContain('max-width: 320px');
    expect(ruleBody(css, '.structure-tag-picker')).toContain('padding: var(--space-4)');
    expect(ruleBody(css, '.structure-tag-picker')).toContain('border-radius: 6px');
    expect(ruleBody(css, '.structure-tag-option')).toContain('font-weight: 600');
    expect(ruleBody(css, '.structure-tag-option')).toContain('padding: 7px var(--space-4)');
    expect(ruleBody(css, '.structure-tag-list')).toContain('max-height: 260px');
    expect(ruleBody(css, '.structure-node .label-input')).not.toContain('max-width: 16ch');
    expect(ruleBody(css, '.structure-node .label-input')).toContain('min-width: 120px');
    expect(css).not.toMatch(/#ffde59|#FFD700|gold/i);
    expect(ruleBody(css, '.structure-slot-kids')).not.toContain('overflow-x: auto');
    expect(searchBar).toContain('size={13}');
    expect(searchBar).toContain('role="menuitemradio"');
    expect(parts).toContain('placeholder="Label"');
    expect(propsPanel).toContain('placeholder="Name this layer in Structure"');
    expect(tree).toContain('structureSearchActive(query, filter)');
  });
});
