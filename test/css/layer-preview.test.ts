// @vitest-environment node

import { describe, expect, test } from 'vitest';
import { CSS_LAYER_ORDER_LINE } from '../../shared/cssLayers.ts';
import {
  diffStyleTree,
  layerPreviewPlan,
  layerRuleFor,
  layerStyleText,
  type LayerRule,
} from '../../shared/layerPreview.ts';

const DESIGN_SYSTEM = ':root{--brand:#f00}\n.btn{color:var(--brand)}\n';
const SHARED: LayerRule = { layer: 'ac.shared', designSystem: null, thirdParty: false };

describe('diffStyleTree', () => {
  test('The computed-style diff lists the properties that differ between two style snapshots', () => {
    const diff = diffStyleTree([
      { parent: -1, before: { color: 'red', margin: '0px' }, after: { color: 'red', margin: '0px' } },
      {
        parent: 0,
        before: { padding: '9px', color: 'red', 'background-color': 'white' },
        after: { padding: '4px', color: 'red', 'background-color': 'black' },
      },
    ]);
    expect(diff).toEqual([
      {
        index: 1,
        changes: [
          { prop: 'background-color', before: 'white', after: 'black' },
          { prop: 'padding', before: '9px', after: '4px' },
        ],
      },
    ]);
  });

  test('a value a child inherits unchanged from its changed parent is listed on the parent only', () => {
    const diff = diffStyleTree([
      { parent: -1, before: { color: 'red' }, after: { color: 'blue' } },
      { parent: 0, before: { color: 'red' }, after: { color: 'blue' } },
      { parent: 1, before: { color: 'red' }, after: { color: 'green' } },
    ]);
    expect(diff.map((d) => d.index)).toEqual([0, 2]);
  });

  test('a colour that follows the element colour is listed as the colour change alone', () => {
    const purple = 'rgb(102, 51, 153)';
    const green = 'rgb(0, 128, 0)';
    const diff = diffStyleTree([
      {
        parent: -1,
        before: { color: purple, 'border-top-color': purple, 'caret-color': purple, 'outline-color': 'red' },
        after: { color: green, 'border-top-color': green, 'caret-color': green, 'outline-color': 'blue' },
      },
    ]);
    expect(diff).toEqual([
      {
        index: 0,
        changes: [
          { prop: 'color', before: purple, after: green },
          { prop: 'outline-color', before: 'red', after: 'blue' },
        ],
      },
    ]);
  });

  test('layout geometry that follows another change is not listed', () => {
    const diff = diffStyleTree([
      {
        parent: -1,
        before: { width: '100px', height: '20px', 'block-size': '20px', 'inline-size': '100px', 'transform-origin': '50px 10px' },
        after: { width: '90px', height: '30px', 'block-size': '30px', 'inline-size': '90px', 'transform-origin': '45px 15px' },
      },
    ]);
    expect(diff).toEqual([]);
  });
});

describe('layerStyleText', () => {
  test('a plain scoped block moves into its layer under the order line', () => {
    expect(layerStyleText('h1[data-astro-cid-x]{color:red}', SHARED)).toBe(
      `${CSS_LAYER_ORDER_LINE}\n@layer ac.shared {\nh1[data-astro-cid-x]{color:red}\n}`,
    );
  });

  test('an inlined design system goes into ac.framework when it is ticked', () => {
    const compiled = `${DESIGN_SYSTEM}.card{padding:9px}`;
    const rule: LayerRule = { ...SHARED, designSystem: { text: DESIGN_SYSTEM, layered: true } };
    expect(layerStyleText(compiled, rule)).toBe(
      [
        CSS_LAYER_ORDER_LINE,
        `@layer ac.framework {\n${DESIGN_SYSTEM.trim()}\n}`,
        '@layer ac.shared {\n.card{padding:9px}\n}',
      ].join('\n'),
    );
  });

  test('an inlined design system stays unlayered when it is unticked', () => {
    const compiled = `${DESIGN_SYSTEM}.card{padding:9px}`;
    const rule: LayerRule = { ...SHARED, designSystem: { text: DESIGN_SYSTEM, layered: false } };
    expect(layerStyleText(compiled, rule)).toBe(
      [CSS_LAYER_ORDER_LINE, DESIGN_SYSTEM.trim(), '@layer ac.shared {\n.card{padding:9px}\n}'].join('\n'),
    );
  });

  test('a leading URL import joins ac.framework when third party is on', () => {
    const compiled = "@import url('https://fonts.example/a.css') screen;\n.card{padding:9px}";
    expect(layerStyleText(compiled, { ...SHARED, thirdParty: true })).toBe(
      [
        CSS_LAYER_ORDER_LINE,
        "@import url('https://fonts.example/a.css') layer(ac.framework) screen;",
        '@layer ac.shared {\n.card{padding:9px}\n}',
      ].join('\n'),
    );
    expect(layerStyleText(compiled, SHARED)).toContain("@import url('https://fonts.example/a.css') screen;");
  });

  test('text that already carries the order line is unchanged', () => {
    const upgraded = `@layer ac.reset, ac.framework, ac.theme, ac.shared;\n@layer ac.framework{\n${DESIGN_SYSTEM} }\n  @layer ac.shared {\n.card{padding:9px}\n}`;
    expect(layerStyleText(upgraded, { ...SHARED, designSystem: { text: DESIGN_SYSTEM, layered: true } })).toBe(upgraded);
  });

  test('a whole-tag framework target wraps everything in ac.framework', () => {
    const rule: LayerRule = { layer: 'ac.framework', designSystem: { text: DESIGN_SYSTEM, layered: true }, thirdParty: false };
    expect(layerStyleText(DESIGN_SYSTEM, rule)).toBe(`${CSS_LAYER_ORDER_LINE}\n@layer ac.framework {\n${DESIGN_SYSTEM.trim()}\n}`);
  });
});

describe('layerPreviewPlan and layerRuleFor', () => {
  const files = [
    { path: 'src/layouts/Base.astro', kind: 'astro', ticked: true },
    { path: 'src/styles/site.css', kind: 'stylesheet', ticked: false },
    { path: 'src/styles/design-system.css', kind: 'framework', ticked: true },
    { path: 'src/third-party.css', kind: 'wrapper', ticked: true },
  ] as const;

  test('ticked files become targets, and the wrapper turns on third party', () => {
    expect(layerPreviewPlan(files)).toEqual({
      targets: [
        { path: 'src/layouts/Base.astro', layer: 'ac.shared' },
        { path: 'src/styles/design-system.css', layer: 'ac.framework' },
      ],
      designSystem: { path: 'src/styles/design-system.css', layered: true },
      thirdParty: true,
    });
  });

  test('a style tag matches by its dev id, and node_modules tags follow third party', () => {
    const plan = layerPreviewPlan(files);
    expect(layerRuleFor('/p/src/layouts/Base.astro?astro&type=style&index=0&lang.css', plan, DESIGN_SYSTEM)?.layer).toBe('ac.shared');
    expect(layerRuleFor('/p/src/styles/site.css', plan, null)).toBeNull();
    expect(layerRuleFor('/p/node_modules/pkg/a.css', plan, null)?.layer).toBe('ac.framework');
    expect(layerRuleFor('/p/node_modules/pkg/a.css', layerPreviewPlan(files.slice(0, 3)), null)).toBeNull();
  });
});
