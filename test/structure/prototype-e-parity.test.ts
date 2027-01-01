// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';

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
    expect(view).not.toContain('container-type');
    expect(ruleBody(css, '.structure-tree')).toContain('width: max-content');
    expect(ruleBody(css, '.structure-host-box')).toContain('width: max-content');
    expect(ruleBody(css, '.structure-host-box')).toContain('max-width: none');
    expect(ruleBody(css, '.structure-host-box')).not.toContain('100cqw');
    expect(ruleBody(css, '.structure-tree')).toContain('min-width: 100%');
    expect(ruleBody(css, '.structure-body')).toContain('min-width: 0');
    expect(tokens).toContain('--structure-row-min: 180px');
    expect(ruleBody(css, '.structure-node')).toContain(
      'min-width: max(calc(100% - var(--structure-indent, 0px)), var(--structure-row-min))',
    );
    expect(ruleBody(css, '.structure-slot-kids')).toContain('overflow: visible');
    expect(ruleBody(css, '.structure-slot-kids')).not.toContain('overflow-x: auto');
    expect(ruleBody(css, '\n.structure-slot-box')).toContain('overflow: visible');
    expect(ruleBody(css, '.structure-slot-kids .structure-host-box.is-component,\n.structure-slot-track > .structure-host-box.is-component')).toContain('max-width: none');
  });

  test('the gutter chevron sits outside the card and stays visible', () => {
    const handle = ruleBody(css, '.structure-node .drag-handle');
    expect(handle).toContain('position: absolute');
    expect(handle).toContain('left: -22px');
    expect(handle).toContain('width: 18px');
    expect(handle).toContain('opacity: 1');
    expect(handle).toContain('z-index: 0');
    expect(ruleBody(css, '.structure-stripe-hit')).toContain('left: -4px');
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
    expect(tree).toContain('structure-slot-kids');
    expect(tree).toContain('row.isRoot ? \' is-from-root\'');
    expect(tree).not.toContain('row.isRoot && !hostBox');
    expect(tree).not.toContain('row.isRoot || hostBox');
    const connector = ruleBody(
      css,
      '.structure-node:not(.is-root):not(.frontmatter-node):not(.structure-lane-head)::before',
    );
    expect(connector).toContain('top: 50%');
    expect(connector).toContain('left: calc(10px - var(--structure-indent, 0px))');
    expect(connector).toContain('width: calc(var(--structure-indent, 0px) - 11px)');
    const slotGuide = ruleBody(css, '.structure-slot-kids::before');
    expect(slotGuide).toContain('left: 9px');
    expect(slotGuide).toContain('bottom: 18px');
    const nestedHost = ruleBody(
      css,
      '.structure-slot-kids .structure-host-box.is-component::before,\n.structure-slot-track .structure-host-box.is-component::before',
    );
    expect(nestedHost).toContain('top: 17px');
    expect(ruleBody(css, '.structure-host-box.is-component')).toContain(
      'min-width: max(calc(100% - var(--structure-indent, 0px)), 260px)',
    );
    expect(
      ruleBody(
        css,
        '.structure-slot-kids .structure-host-box.is-component,\n.structure-slot-track > .structure-host-box.is-component',
      ),
    ).toContain('min-width: max(calc(100% - var(--structure-indent, 0px)), 260px)');
    expect(ruleBody(css, '.structure-host-box.is-component .structure-slot-box')).toContain(
      'min-width: max(100%, 240px)',
    );
    expect(tree).toContain("row.box === 'component'");
    expect(tree).toContain('marginLeft: row.indentPx');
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
    expect(css).not.toContain('.nav-gap {');
    expect(tree).not.toContain('function Gap');
    expect(card).toContain('dropTargetForZone(zone, row');
    expect(card).toContain('rowKey: row.key');
  });

  test('hover actions are a 12px expand-all, a vertical kebab 2px below the trigger, and a 10px fade', () => {
    expect(actions).toContain('CollapseVerticalIcon size={12}');
    expect(actions).toContain('ExpandVerticalIcon size={12}');
    expect(actions).toContain("row.kind !== 'slot' && row.kind !== 'undeclared'");
    expect(actions).toContain('⠇');
    expect(actions).toContain('rect.bottom + 2');
    const kebab = ruleBody(css, '.structure-node .row-action.structure-row-kebab');
    expect(kebab).toContain('width: 18px');
    expect(kebab).toContain('height: 20px');
    expect(tokens).toContain('--structure-kebab: 14px');
    expect(tokens).toContain('--structure-action-fade: 10px');
    expect(ruleBody(css, '.structure-row-actions')).toContain(
      'background: linear-gradient(to right, transparent, var(--structure-action-fill) 10px)',
    );
    expect(ruleBody(css, '.structure-row-actions')).toContain('z-index: 3');
    expect(ruleBody(css, '.structure-node .row-action:hover')).not.toContain('--color-bg-hover');
    expect(css).toContain('--structure-action-fill: var(--color-structure-action-hover)');
    expect(ruleBody(css, '.structure-node.selected')).toContain(
      '--structure-action-fill: var(--color-structure-action-selected)',
    );
    expect(ruleBody(css, '.structure-node:hover')).toContain(
      'background: var(--color-structure-action-hover)',
    );
    expect(ruleBody(css, '.structure-node.selected')).toContain(
      'background: var(--color-structure-action-selected)',
    );
    expect(ruleBody(css, '.structure-host-box > .structure-node')).toContain(
      '--structure-action-fill: var(--color-structure-action-layout)',
    );
    expect(ruleBody(css, '.structure-host-box.is-component > .structure-node')).toContain(
      '--structure-action-fill: var(--color-structure-action-layout)',
    );
    expect(ruleBody(css, '.structure-host-box.is-component > .structure-node')).toContain(
      'background: var(--color-structure-action-layout)',
    );
    expect(css).toContain(
      '.structure-host-box.is-component > .structure-node.selected:focus-within',
    );
    expect(css).toMatch(
      /\.structure-host-box\.is-component > \.structure-node\.selected:focus-within[\s\S]{0,280}--structure-action-fill: var\(--color-structure-action-host-selected\)/,
    );
    expect(lastIndex(css, '.structure-host-box.is-component > .structure-node:focus-within')).toBeLessThan(
      lastIndex(css, '.structure-host-box.is-component > .structure-node.selected:focus-within'),
    );
    expect(tokens).toContain('--color-structure-action-component:');
    expect(tokens).toContain('--color-structure-action-host-selected:');
    for (const name of [
      '--color-structure-action-hover:',
      '--color-structure-action-selected:',
      '--color-structure-action-layout:',
      '--color-structure-action-layout-hover:',
      '--color-structure-action-component:',
      '--color-structure-action-component-hover:',
      '--color-structure-action-host-selected:',
    ]) {
      let from = 0;
      let seen = 0;
      while (from < tokens.length) {
        const at = tokens.indexOf(name, from);
        if (at === -1) break;
        seen += 1;
        const block = tokens.slice(at, tokens.indexOf(';', at) + 1);
        expect(block, name).toContain('--color-bg-surface');
        expect(block, name).not.toContain('transparent');
        expect(block, name).not.toContain('--color-bg-hover');
        from = at + name.length;
      }
      expect(seen, name).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('prototype E chips, Frontmatter, and stripe tooltip', () => {
  test('disabled chip rules win after tone, without a layout border', () => {
    expect(lastIndex(css, '.structure-chip.tone-element {')).toBeLessThan(
      lastIndex(css, '.structure-chip.is-disabled {'),
    );
    expect(ruleBody(css, '.structure-chip')).toContain('border: 0');
    expect(ruleBody(css, '.structure-chip.is-disabled')).toContain('background: transparent');
    expect(lastIndex(tokens, '--color-structure-chip-selected-ink: var(--primitive-green-ink);')).toBeLessThan(
      lastIndex(tokens, '--color-structure-chip-selected-ink: var(--color-text-inverse);'),
    );
    expect(primitive).toContain('--primitive-green-ink:    #10291a');
    expect(css).not.toMatch(/#ffde59|#FFD700|gold/i);
  });

  test('Frontmatter is a 28px bar with 6px inset, 500 weight, and 8px margins', () => {
    const bar = ruleBody(panel, '.structure-node.frontmatter-node');
    expect(bar).toContain('height: 28px');
    expect(bar).toContain('min-height: 28px');
    expect(bar).toContain('margin-top: var(--space-4)');
    expect(bar).toContain('margin-bottom: var(--space-4)');
    expect(bar).toContain('gap: var(--space-3)');
    expect(bar).toContain('padding: 0 var(--space-3)');
    expect(ruleBody(css, '.structure-search')).not.toContain('margin: 0 var(--space-4) 0');
    expect(ruleBody(css, '.structure-search')).not.toContain('margin:');
    expect(ruleBody(panel, '.structure-node.frontmatter-node .label')).toContain(
      'font-weight: var(--font-weight-medium)',
    );
  });

  test('the style stripe tooltip opens only on the stripe hit', () => {
    expect(css).not.toContain('.structure-node:hover .structure-stripe-tip');
    expect(ruleBody(css, '.structure-stripe-tip')).toContain('pointer-events: none');
    expect(ruleBody(css, '.structure-stripe-tip')).toContain('bottom: calc(100% + var(--space-2))');
    expect(ruleBody(css, '.structure-stripe-hit::after')).toContain('bottom: 100%');
    expect(ruleBody(css, '.structure-stripe-hit::after')).toContain('height: var(--space-2)');
    expect(css).toContain(
      '.structure-stripe-hit:hover .structure-stripe-tip,\n.structure-stripe-hit:focus-within .structure-stripe-tip',
    );
    expect(css).toMatch(
      /\.structure-stripe-hit:hover \.structure-stripe-tip[\s\S]{0,180}pointer-events: auto/,
    );
    expect(ruleBody(css, '.structure-node:focus-visible')).toContain('outline: 2px solid');
  });

  test('hidden rows fade only the chip and name', () => {
    expect(ruleBody(css, '.structure-node.is-dimmed')).toContain('opacity: 1');
    expect(ruleBody(css, '.structure-node.is-dimmed .structure-chip,\n.structure-node.is-dimmed .label')).toContain(
      'opacity: 0.45',
    );
  });
});

describe('prototype E computed layout', () => {
  let styleEl: HTMLStyleElement;
  let host: HTMLDivElement;

  afterEach(() => {
    styleEl?.remove();
    host?.remove();
    document.documentElement.style.removeProperty('--space-4');
    document.documentElement.style.removeProperty('--space-3');
    document.documentElement.style.removeProperty('--space-2');
    document.documentElement.style.removeProperty('--structure-row-min');
  });

  function mount() {
    styleEl = document.createElement('style');
    styleEl.textContent = `${primitive}\n${tokens}\n${css}\n${panel}`;
    document.head.appendChild(styleEl);
    host = document.createElement('div');
    host.innerHTML = `
      <div class="structure-body">
        <div class="structure-search"></div>
        <div class="panel__body__view" aria-label="Page structure">
          <div class="structure-tree">
            <div class="structure-node frontmatter-node" id="fm"></div>
            <div class="structure-guided-wrap" id="wrap-0" style="--structure-indent: 0px">
              <div class="structure-node is-root" id="card-0"></div>
            </div>
            <div class="structure-guided-wrap" id="wrap-1" style="--structure-indent: 22px">
              <div class="structure-node" id="card-1"></div>
            </div>
            <div class="structure-guided-wrap" id="wrap-2" style="--structure-indent: 31px">
              <div class="structure-node" id="card-2">
                <span class="structure-stripe-hit" id="stripe"></span>
                <span class="drag-handle" id="chevron"></span>
                <span class="structure-row-actions">
                  <button class="row-action" id="expand-all"></button>
                  <button class="row-action structure-row-kebab" id="kebab"></button>
                </span>
              </div>
            </div>
            <div class="structure-slot-box">
              <div class="structure-lane-head" id="slot-head">
                <span class="structure-box-kind">Slot</span>
                <span class="label"> / header</span>
                <span class="prop-preview is-empty-slot" id="empty-hint">Empty, drop here</span>
                <span class="structure-row-actions">
                  <button class="row-action structure-row-kebab" id="slot-kebab"></button>
                </span>
              </div>
              <div class="structure-slot-kids" id="slot-kids">
              <div class="structure-slot-track" id="slot-track">
                <div class="structure-guided-wrap" id="slot-wrap" style="--structure-indent: 22px">
                  <div class="structure-node" id="slot-card"></div>
                </div>
                <div class="structure-guided-wrap" id="slot-wrap-2" style="--structure-indent: 22px">
                  <div class="structure-node" id="slot-card-2"></div>
                </div>
                <div class="structure-host-box is-component" id="nested-host" style="--structure-indent: 22px; margin-left: 22px">
                  <div class="structure-node" id="nested-head">
                    <span class="drag-handle" id="nested-chevron" role="button"></span>
                  </div>
                  <div class="structure-slot-box" id="nested-slot">
                    <div class="structure-lane-head" id="nested-slot-head"></div>
                    <div class="structure-slot-kids" id="nested-slot-kids">
                      <div class="structure-slot-track" id="nested-slot-track">
                        <div class="structure-host-box is-component" id="inner-host"></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              </div>
            </div>
            <div class="structure-guided-wrap" id="plain-wrap" style="--structure-indent: 22px">
              <div class="structure-node" id="plain-div"></div>
            </div>
            <div class="structure-host-box is-component" id="under-div-host" style="--structure-indent: 22px; margin-left: 22px">
              <div class="structure-node" id="under-div-head">
                <span class="drag-handle" id="under-div-chevron" role="button"></span>
              </div>
            </div>
            <div class="structure-host-box is-layout" id="layout-host" style="--structure-indent: 0px">
              <div class="structure-node is-root layout-node" id="layout-head">
                <span class="drag-handle" id="layout-chevron" role="button"></span>
              </div>
              <div class="structure-slot-box" id="g28-layout-slot">
                <div class="structure-lane-head" id="g28-layout-lane"></div>
              </div>
            </div>
            <div class="structure-host-box is-component" id="g28-card-host">
              <div class="structure-node" id="g28-card-head"></div>
              <div class="structure-slot-box" id="g28-card-slot">
                <div class="structure-lane-head" id="g28-card-lane"></div>
              </div>
            </div>
            <div class="structure-host-box is-component" id="comp-sel-host">
              <div class="structure-node selected" id="comp-sel-head">
                <span class="structure-row-actions">
                  <button class="row-action structure-row-kebab" id="comp-sel-kebab"></button>
                </span>
              </div>
            </div>
            <div class="structure-node is-dimmed" id="hidden-row">
              <span class="structure-chip" id="hidden-chip"></span>
              <span class="label" id="hidden-label"></span>
            </div>
            <div class="structure-node selected" id="selected-row">
              <span class="structure-chip tone-element" id="selected-chip"></span>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(host);
    document.documentElement.style.setProperty('--space-4', '8px');
    document.documentElement.style.setProperty('--space-3', '6px');
    document.documentElement.style.setProperty('--space-2', '4px');
    document.documentElement.style.setProperty('--structure-row-min', '180px');
  }

  function px(value: string): string {
    const v = value.trim();
    return v === '0' ? '0px' : v;
  }

  function cs(id: string, prop: string): string {
    const el = host.querySelector(`#${id}`);
    expect(el instanceof Element, id).toBe(true);
    if (!(el instanceof Element)) return '';
    return px(getComputedStyle(el).getPropertyValue(prop));
  }

  function specified(selector: string, prop: string): string {
    for (const sheet of [...document.styleSheets]) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of [...rules]) {
        if (!(rule instanceof CSSStyleRule)) continue;
        if (rule.selectorText !== selector) continue;
        const value = rule.style.getPropertyValue(prop).trim();
        if (value) return value;
      }
    }
    return '';
  }

  test('Frontmatter is 28px with an 8px gap above and 8px below', () => {
    mount();
    expect(cs('fm', 'height')).toBe('28px');
    expect(cs('fm', 'min-height')).toBe('28px');
    expect(specified('.structure-node.frontmatter-node', 'margin-top')).toBe('var(--space-4)');
    expect(specified('.structure-node.frontmatter-node', 'margin-bottom')).toBe('var(--space-4)');
    expect(getComputedStyle(document.documentElement).getPropertyValue('--space-4').trim()).toBe('8px');
    const search = host.querySelector('.structure-search');
    expect(search instanceof Element).toBe(true);
    if (!(search instanceof Element)) return;
    expect(px(getComputedStyle(search).marginBottom)).toBe('0px');
  });

  test('guided wraps do not add compounding right padding', () => {
    mount();
    expect(cs('wrap-0', 'padding-right')).toBe('0px');
    expect(cs('wrap-1', 'padding-right')).toBe('0px');
    expect(cs('wrap-2', 'padding-right')).toBe('0px');
  });

  test('the kebab is 18px wide against the 20px row-action default', () => {
    mount();
    expect(cs('expand-all', 'width')).toBe('20px');
    expect(cs('kebab', 'width')).toBe('18px');
    expect(cs('kebab', 'height')).toBe('20px');
  });

  test('slot cards use a 4px top gap and no extra bottom margin', () => {
    mount();
    expect(
      specified('.structure-slot-track > .structure-guided-wrap > .structure-node', 'margin-top'),
    ).toBe('var(--space-2)');
    expect(cs('slot-card', 'margin-bottom')).toBe('0px');
    expect(
      specified('.structure-slot-track > .structure-node:not(.structure-lane-head)', 'margin-top'),
    ).toBe('var(--space-2)');
    expect(cs('slot-card-2', 'margin-bottom')).toBe('0px');
    expect(cs('slot-head', 'height')).toBe('24px');
    expect(cs('slot-kids', 'overflow-x')).toBe('visible');
    expect(cs('empty-hint', 'font-style')).toBe('normal');
    expect(cs('slot-kebab', 'position')).toBe('static');
    expect(cs('slot-wrap', 'min-width')).toBe('100%');
    expect(
      specified(
        '.structure-node:not(.is-root):not(.frontmatter-node):not(.structure-lane-head)',
        'margin-left',
      ),
    ).toBe('var(--structure-indent, 0px)');
    const slotCard = host.querySelector('#slot-card');
    expect(slotCard instanceof Element).toBe(true);
    if (slotCard instanceof Element) {
      expect(getComputedStyle(slotCard).getPropertyValue('--structure-indent').trim()).toBe('22px');
    }
    expect(cs('nested-host', 'margin-left')).toBe('22px');
    expect(
      specified(
        '.structure-host-box > .structure-node:not(.is-root):not(.frontmatter-node):not(.structure-lane-head)',
        'margin-left',
      ),
    ).toBe('calc(-1 * var(--space-3))');
  });

  test('the first slot under a host header has a 4px gap, not 8px', () => {
    mount();
    const layoutHost = host.querySelector('#layout-host');
    const cardHost = host.querySelector('#g28-card-host');
    expect(layoutHost?.querySelector(':scope > .structure-node')?.nextElementSibling?.id).toBe(
      'g28-layout-slot',
    );
    expect(cardHost?.querySelector(':scope > .structure-node')?.nextElementSibling?.id).toBe(
      'g28-card-slot',
    );
    expect(cs('g28-layout-slot', 'margin-top')).toBe('0px');
    expect(cs('g28-card-slot', 'margin-top')).toBe('0px');
    expect(ruleBody(css, '.structure-host-box > .structure-node')).toContain(
      'margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-3)) var(--space-2)',
    );
    const slotTop = specified(
      '.structure-host-box > .structure-node + .structure-slot-box',
      'margin-top',
    );
    expect(slotTop === '0' || slotTop === '0px').toBe(true);
    expect(css).not.toContain('.structure-host-box > .structure-slot-box:first-of-type');
  });

  test('the panel view is the only horizontal scroller', () => {
    mount();
    const view = host.querySelector('.panel__body__view');
    const kids = host.querySelector('#slot-kids');
    const nestedKids = host.querySelector('#nested-slot-kids');
    const slotBox = host.querySelector('#nested-slot');
    expect(view instanceof HTMLElement && kids instanceof HTMLElement).toBe(true);
    expect(nestedKids instanceof HTMLElement && slotBox instanceof HTMLElement).toBe(true);
    if (!(view instanceof HTMLElement) || !(kids instanceof HTMLElement)) return;
    if (!(nestedKids instanceof HTMLElement) || !(slotBox instanceof HTMLElement)) return;
    expect(cs('slot-kids', 'overflow-x')).toBe('visible');
    expect(cs('nested-slot-kids', 'overflow-x')).toBe('visible');
    expect(px(getComputedStyle(slotBox).overflowX)).toBe('visible');
    expect(px(getComputedStyle(view).overflowX)).toBe('auto');
    expect(specified('.structure-slot-kids', 'overflow')).toBe('visible');
    expect(specified('.structure-slot-box', 'overflow')).toBe('visible');
    if (view.clientWidth > 0) {
      expect(view.scrollWidth).toBeGreaterThan(view.clientWidth);
      expect(kids.scrollWidth).toBe(kids.clientWidth);
      expect(nestedKids.scrollWidth).toBe(nestedKids.clientWidth);
    }
    expect(cs('nested-host', 'max-width')).toBe('none');
    expect(cs('layout-host', 'max-width')).toBe('none');
  });

  test('layout and component host headers pin a static 16px chevron', () => {
    mount();
    expect(specified('.structure-host-box > .structure-node', 'padding-left')).toBe('var(--space-5)');
    expect(cs('layout-chevron', 'position')).toBe('static');
    expect(cs('layout-chevron', 'width')).toBe('16px');
    expect(cs('nested-chevron', 'position')).toBe('static');
    expect(cs('nested-chevron', 'width')).toBe('16px');
    expect(cs('under-div-chevron', 'position')).toBe('static');
    expect(cs('under-div-chevron', 'width')).toBe('16px');
  });

  test('every indented component host subtracts indent from its width', () => {
    mount();
    expect(specified('.structure-host-box.is-component', 'min-width')).toBe(
      'max(calc(100% - var(--structure-indent, 0px)), 260px)',
    );
    expect(cs('under-div-host', 'margin-left')).toBe('22px');
    const under = host.querySelector('#under-div-host');
    expect(under instanceof Element).toBe(true);
    if (under instanceof Element) {
      expect(getComputedStyle(under).getPropertyValue('--structure-indent').trim()).toBe('22px');
    }
  });

  test('the stripe tooltip does not steal pointer events and sits left of the chip', () => {
    mount();
    const tip = document.createElement('span');
    tip.className = 'structure-stripe-tip';
    host.querySelector('#stripe')?.appendChild(tip);
    const style = getComputedStyle(tip);
    expect(style.pointerEvents).toBe('none');
    expect(specified('.structure-stripe-tip', 'bottom')).toBe('calc(100% + var(--space-2))');
    expect(specified('.structure-stripe-hit::after', 'bottom')).toBe('100%');
    expect(specified('.structure-stripe-hit::after', 'height')).toBe('var(--space-2)');
    expect(cs('stripe', 'left')).toBe('-4px');
    expect(cs('chevron', 'left')).toBe('-22px');
    expect(cs('chevron', 'width')).toBe('18px');
  });

  test('hidden rows keep the card opaque and fade only chip and name', () => {
    mount();
    expect(cs('hidden-row', 'opacity')).toBe('1');
    expect(cs('hidden-chip', 'opacity')).toBe('0.45');
    expect(cs('hidden-label', 'opacity')).toBe('0.45');
  });

  test('selected chip ink is dark-theme green-ink, not the light inverse', () => {
    mount();
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--color-structure-chip-selected-ink').trim();
    const dark = getComputedStyle(document.documentElement).getPropertyValue('--primitive-green-ink').trim();
    expect(ink === dark || ink === '#10291a' || ink.endsWith('green-ink)')).toBe(true);
    expect(cs('selected-chip', 'color')).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('a selected focused component header keeps the green selected action fill', () => {
    mount();
    const head = host.querySelector('#comp-sel-head');
    const kebab = host.querySelector('#comp-sel-kebab');
    expect(head instanceof HTMLElement && kebab instanceof HTMLElement).toBe(true);
    if (!(head instanceof HTMLElement) || !(kebab instanceof HTMLElement)) return;
    kebab.focus();
    expect(head).toBe(kebab.closest('.structure-node'));
    expect(head.matches('.selected:focus-within')).toBe(true);
    const fill = getComputedStyle(head).getPropertyValue('--structure-action-fill').trim();
    expect(fill).toBe('var(--color-structure-action-host-selected)');
    const actions = head.querySelector('.structure-row-actions');
    expect(actions instanceof Element).toBe(true);
    if (!(actions instanceof Element)) return;
    expect(getComputedStyle(actions).zIndex).toBe('3');
  });
});
