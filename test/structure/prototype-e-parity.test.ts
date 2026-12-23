// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const css = fs.readFileSync(path.join(root, 'electron-renderer/app/manager-views.css'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'electron-renderer/app/Panel.css'), 'utf8');
const tokens = fs.readFileSync(path.join(root, 'electron-renderer/primitives/tokens/semantic.css'), 'utf8');
const primitive = fs.readFileSync(path.join(root, 'electron-renderer/primitives/tokens/primitive.css'), 'utf8');
const card = fs.readFileSync(
  path.join(root, 'electron-renderer/features/structure/StructureRowCard.tsx'),
  'utf8',
);
const actions = fs.readFileSync(
  path.join(root, 'electron-renderer/features/structure/StructureRowActions.tsx'),
  'utf8',
);
const tree = fs.readFileSync(
  path.join(root, 'electron-renderer/features/structure/StructurePanel.tsx'),
  'utf8',
);

function ruleBody(source: string, selector: string): string {
  const start = source.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  const from = source.indexOf('{', start);
  return source.slice(from, source.indexOf('}', from) + 1);
}

function lastIndex(source: string, needle: string): number {
  const at = source.lastIndexOf(needle);
  expect(at, needle).toBeGreaterThan(-1);
  return at;
}

describe('prototype E tree geometry', () => {
  test('cards sit on a 33px pitch with 3px gaps and 8px/6px padding', () => {
    const node = ruleBody(css, '.structure-node');
    expect(node).toContain('height: 30px');
    expect(node).toContain('margin-top: 3px');
    expect(node).toContain('margin-bottom: 3px');
    expect(node).toContain('padding: 0 var(--space-3) 0 var(--space-4)');
  });

  test('the tree scrolls on x so cards keep a 180px floor instead of squeezing', () => {
    const view = ruleBody(css, '.panel__body__view[aria-label="Page structure"]');
    expect(view).toContain('overflow-x: auto');
    expect(ruleBody(css, '.structure-tree')).toContain('width: max-content');
    expect(ruleBody(css, '.structure-tree')).toContain('min-width: 100%');
    expect(ruleBody(css, '.structure-body')).toContain('min-width: 0');
    expect(tokens).toContain('--structure-row-min: 180px');
    expect(ruleBody(css, '.structure-node')).toContain(
      'min-width: max(calc(100% - var(--structure-indent, 0px)), var(--structure-row-min))',
    );
    expect(ruleBody(css, '.structure-slot-box')).toContain('overflow-x: visible');
  });

  test('the gutter chevron sits outside the card and stays visible', () => {
    const handle = ruleBody(css, '.structure-node .drag-handle');
    expect(handle).toContain('position: absolute');
    expect(handle).toContain('left: -22px');
    expect(handle).toContain('width: 18px');
    expect(handle).toContain('opacity: 1');
    expect(handle).toContain('z-index: 0');
    expect(ruleBody(css, '.structure-stripe-hit')).toContain('left: -5px');
    expect(ruleBody(css, '.structure-stripe-hit')).toContain('z-index: 1');
    expect(card).not.toContain('is-spacer');
    expect(card).toContain('row.expandable');
  });

  test('one dashed guide hangs from the root, not every nested branch', () => {
    expect(ruleBody(css, '.structure-branch::before')).toContain('content: none');
    const rootGuide = ruleBody(css, '.structure-branch.is-from-root::before');
    expect(rootGuide).toContain('left: 9px');
    expect(rootGuide).toContain('bottom: 18px');
    expect(rootGuide).toContain('border-left: 1px dashed');
    expect(tree).toContain('row.isRoot && !hostBox');
    expect(tree).not.toContain('row.isRoot || hostBox');
    const connector = ruleBody(
      css,
      '.structure-node:not(.is-root):not(.frontmatter-node):not(.structure-lane-head)::before',
    );
    expect(connector).toContain('top: 50%');
    expect(connector).toContain('left: calc(10px - var(--structure-indent, 0px))');
    expect(connector).toContain('width: calc(var(--structure-indent, 0px) - 11px)');
    const slotGuide = ruleBody(css, '.structure-slot-track::before');
    expect(slotGuide).toContain('left: 9px');
    expect(slotGuide).toContain('bottom: 18px');
    const nestedHost = ruleBody(css, '.structure-slot-track > .structure-host-box.is-component::before');
    expect(nestedHost).toContain('top: 17px');
    expect(nestedHost).toContain('left: calc(9px - var(--structure-indent, 0px))');
    expect(nestedHost).toContain('width: calc(var(--structure-indent, 0px) - 10px)');
  });
});

describe('prototype E drop zones and hover actions', () => {
  test('before and after paint a 2px line with a 6px ring; inside is a 2px outline', () => {
    const line = ruleBody(css, '.structure-zone-line');
    expect(line).toContain('height: 2px');
    expect(line).toContain('left: 0');
    const ring = ruleBody(css, '.structure-zone-line::before');
    expect(ring).toContain('width: 6px');
    expect(ring).toContain('height: 6px');
    expect(ruleBody(css, '.structure-node[data-drop-place="inside"]')).toContain('outline: 2px solid');
    expect(ruleBody(css, '.structure-node[data-drop-place="inside"]')).toContain('outline-offset: 1px');
    expect(ruleBody(css, '.structure-node[data-drop-place="inside"][data-drop-ok="false"]')).toContain(
      'outline: 2px dashed var(--color-danger)',
    );
    expect(ruleBody(css, '.structure-zone-line.is-invalid')).toContain('background: var(--color-danger)');
    expect(card).not.toContain('nav-gap');
    expect(tree).not.toContain('function Gap');
  });

  test('hover actions are a 12px expand-all, a vertical kebab 2px below the trigger, and a 10px fade', () => {
    expect(actions).toContain('CollapseVerticalIcon size={12}');
    expect(actions).toContain('ExpandVerticalIcon size={12}');
    expect(actions).toContain('⠇');
    expect(actions).toContain('rect.bottom + 2');
    expect(ruleBody(css, '.structure-row-kebab')).toContain('width: 18px');
    expect(ruleBody(css, '.structure-row-kebab')).toContain('height: 20px');
    expect(ruleBody(css, '.structure-row-kebab')).toContain('font-size: var(--structure-kebab)');
    expect(tokens).toContain('--structure-kebab: 14px');
    expect(tokens).toContain('--structure-action-fade: 10px');
    expect(ruleBody(css, '.structure-row-actions')).toContain(
      'background: linear-gradient(to right, transparent, var(--color-bg-hover) 10px)',
    );
  });
});

describe('prototype E chips, Frontmatter, and stripe tooltip', () => {
  test('disabled chip rules win after tone, without a layout border', () => {
    expect(lastIndex(css, '.structure-chip.tone-element {')).toBeLessThan(
      lastIndex(css, '.structure-chip.is-disabled {'),
    );
    expect(ruleBody(css, '.structure-chip')).toContain('border: 0');
    expect(ruleBody(css, '.structure-chip.is-disabled')).toContain('background: transparent');
    expect(ruleBody(css, '.structure-chip.is-disabled')).toContain(
      'box-shadow: inset 0 0 0 1px var(--color-border-default)',
    );
    expect(ruleBody(css, '.structure-node.selected .structure-chip.is-disabled')).toContain(
      'box-shadow: inset 0 0 0 1px var(--structure-chip-element)',
    );
    expect(ruleBody(css, '.structure-node.selected .structure-chip.is-disabled')).not.toContain('border:');
    expect(primitive).toContain('--primitive-green-400:    #4ade80');
    expect(primitive).toContain('--primitive-green-450-13: rgba(34, 197, 94, 0.13)');
    expect(primitive).toContain('--primitive-purple-270:    #c4b5fd');
    expect(primitive).toContain('--primitive-purple-500-16: rgba(139, 92, 246, 0.16)');
    expect(primitive).toContain('--primitive-purple-350:    #a78bfa');
    expect(primitive).toContain('--primitive-green-ink:    #10291a');
    expect(css).not.toMatch(/#ffde59|#FFD700|gold/i);
  });

  test('Frontmatter is a 28px bar with 6px inset, 500 weight, and 8px margins', () => {
    const bar = ruleBody(panel, '.structure-node.frontmatter-node');
    expect(bar).toContain('height: 28px');
    expect(bar).toContain('margin: var(--space-4) 0');
    expect(bar).toContain('gap: var(--space-3)');
    expect(bar).toContain('padding: 0 var(--space-3)');
    expect(ruleBody(panel, '.structure-node.frontmatter-node .label')).toContain(
      'font-weight: var(--font-weight-medium)',
    );
  });

  test('the style stripe tooltip opens only on the stripe hit', () => {
    expect(css).not.toContain('.structure-node:hover .structure-stripe-tip');
    expect(ruleBody(css, '.structure-stripe-hit:hover .structure-stripe-tip,\n.structure-stripe-hit:focus-within .structure-stripe-tip')).toContain(
      'display: flex',
    );
    expect(ruleBody(css, '.structure-node:focus-visible')).toContain('outline: 2px solid');
    expect(ruleBody(css, '.structure-chip:focus-visible,\nbutton.structure-chip:focus-visible')).toContain(
      'outline: 2px solid',
    );
  });

  test('hidden rows fade only the chip and name', () => {
    expect(ruleBody(css, '.structure-node.is-dimmed')).toContain('opacity: 1');
    expect(ruleBody(css, '.structure-node.is-dimmed .structure-chip,\n.structure-node.is-dimmed .label')).toContain(
      'opacity: 0.45',
    );
  });
});
