// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  planLayerDecline,
  planLayerUpgrade,
  posixRelativeImport,
  stylesheetItemId,
  styleBlockItemId,
  thirdPartyItemId,
  type LayerUpgradeInput,
  type LayerUpgradeItem,
  type LayerUpgradeSourceFile,
} from '../../engine/css/planLayerUpgrade.ts';
import { layerStylesheetText } from '../../engine/css/layerStylesheet.ts';
import {
  CSS_LAYERS_DECLINED,
  CSS_LAYERS_VERSION,
  THIRD_PARTY_WRAPPER_REL,
} from '../../shared/cascadeLayers.ts';

const ORDER = '@layer ac.reset, ac.framework, ac.theme, ac.shared;';

function ticks(items: readonly LayerUpgradeItem[]): Set<string> {
  return new Set(items.map((item) => item.id));
}

function planOf(
  files: readonly LayerUpgradeSourceFile[],
  items: readonly LayerUpgradeItem[],
  ticked: ReadonlySet<string> = ticks(items),
  cssLayers: LayerUpgradeInput['cssLayers'] = null,
) {
  return planLayerUpgrade({ cssLayers, files, items, ticked });
}

function after(plan: ReturnType<typeof planLayerUpgrade>, rel: string): string | undefined {
  return plan.rewrites.find((row) => row.rel === rel)?.after;
}

describe('planLayerUpgrade', () => {
  test('a ticked stylesheet is wrapped in ac.shared and the order line is prefixed', () => {
    const files = [{ rel: 'src/styles/site.css', text: '.hero { color: red; }\n' }];
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId('src/styles/site.css'), kind: 'stylesheet', rel: 'src/styles/site.css', css: files[0]!.text, layer: 'shared' },
    ];
    const plan = planOf(files, items);
    const css = after(plan, 'src/styles/site.css');
    expect(plan.cssLayers).toBe(1);
    expect(css?.trimStart().startsWith(ORDER)).toBe(true);
    expect(css).toContain('@layer ac.shared');
    expect(css).toContain('.hero');
    expect(css).toContain('[hidden]');
  });

  test('the design-system stylesheet goes in ac.framework', () => {
    const files = [{ rel: 'src/styles/design-system.css', text: ':root { --ink: #111; }\n' }];
    const items: LayerUpgradeItem[] = [
      {
        id: stylesheetItemId('src/styles/design-system.css'),
        kind: 'stylesheet',
        rel: 'src/styles/design-system.css',
        css: files[0]!.text,
        layer: 'framework',
      },
    ];
    const css = after(planOf(files, items), 'src/styles/design-system.css');
    expect(css).toContain('@layer ac.framework');
    expect(css).toContain('--ink');
    expect(css?.includes('@layer ac.shared {')).toBe(false);
  });

  test('scoped and global style blocks are wrapped', () => {
    const page = [
      '---',
      '---',
      '<style>.card { color: blue; }</style>',
      '<style is:global>.page { margin: 0; }</style>',
      '<h1>Hi</h1>',
      '',
    ].join('\n');
    const files = [{ rel: 'src/pages/index.astro', text: page }];
    const items: LayerUpgradeItem[] = [
      { id: styleBlockItemId('src/pages/index.astro', 0), kind: 'style-block', rel: 'src/pages/index.astro', index: 0, scoped: true, css: '.card { color: blue; }' },
      { id: styleBlockItemId('src/pages/index.astro', 1), kind: 'style-block', rel: 'src/pages/index.astro', index: 1, scoped: false, css: '.page { margin: 0; }' },
    ];
    const next = after(planOf(files, items), 'src/pages/index.astro');
    expect(next).toContain('@layer ac.shared');
    expect(next).toContain('.card');
    expect(next).toContain('.page');
    expect(next).toContain('is:global');
  });

  test('ticked third-party CSS is imported through an app-owned wrapper into ac.framework', () => {
    const page = [
      '---',
      "import '@fontsource/inter/index.css';",
      "import '../styles/site.css';",
      '---',
      '<h1>Hi</h1>',
      '',
    ].join('\n');
    const files = [
      { rel: 'src/pages/index.astro', text: page },
      { rel: 'src/styles/site.css', text: '.hero { color: red; }\n' },
    ];
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId('src/styles/site.css'), kind: 'stylesheet', rel: 'src/styles/site.css', css: files[1]!.text, layer: 'shared' },
      {
        id: thirdPartyItemId('src/pages/index.astro', '@fontsource/inter/index.css'),
        kind: 'third-party',
        spec: '@fontsource/inter/index.css',
        rel: 'src/pages/index.astro',
        form: 'js-import',
      },
    ];
    const plan = planOf(files, items);
    const wrapper = after(plan, THIRD_PARTY_WRAPPER_REL);
    const host = after(plan, 'src/pages/index.astro');
    expect(wrapper?.trimStart().startsWith(ORDER)).toBe(true);
    expect(wrapper).toContain("@import '@fontsource/inter/index.css' layer(ac.framework)");
    expect(host).toContain(`import '${posixRelativeImport('src/pages/index.astro', THIRD_PARTY_WRAPPER_REL)}';`);
    expect(host?.includes('@fontsource/inter/index.css')).toBe(false);
  });

  test('an unticked file is left unlayered', () => {
    const files = [
      { rel: 'src/styles/site.css', text: '.hero { color: red; }\n' },
      { rel: 'src/styles/keep.css', text: '.keep { color: green; }\n' },
    ];
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId('src/styles/site.css'), kind: 'stylesheet', rel: 'src/styles/site.css', css: files[0]!.text, layer: 'shared' },
      { id: stylesheetItemId('src/styles/keep.css'), kind: 'stylesheet', rel: 'src/styles/keep.css', css: files[1]!.text, layer: 'shared' },
    ];
    const plan = planOf(files, items, new Set([stylesheetItemId('src/styles/site.css')]));
    expect(after(plan, 'src/styles/site.css')).toContain('@layer ac.shared');
    expect(plan.rewrites.some((row) => row.rel === 'src/styles/keep.css')).toBe(false);
  });

  test('cssLayers 1 yields no rewrites', () => {
    const files = [{ rel: 'src/styles/site.css', text: '.hero { color: red; }\n' }];
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId('src/styles/site.css'), kind: 'stylesheet', rel: 'src/styles/site.css', css: files[0]!.text, layer: 'shared' },
    ];
    const plan = planOf(files, items, ticks(items), CSS_LAYERS_VERSION);
    expect(plan.rewrites).toEqual([]);
    expect(plan.cssLayers).toBe(1);
  });

  test('the element stylesheet is never wrapped', () => {
    const files = [{ rel: 'src/styles/elements.css', text: '.ace-8oo2erj1 { color: red; }\n' }];
    const items: LayerUpgradeItem[] = [
      {
        id: stylesheetItemId('src/styles/elements.css'),
        kind: 'stylesheet',
        rel: 'src/styles/elements.css',
        css: files[0]!.text,
        layer: 'shared',
      },
    ];
    const plan = planOf(files, items);
    expect(plan.rewrites).toEqual([]);
  });

  test('declining records declined unless the project is already layered', () => {
    expect(planLayerDecline(null)).toBe(CSS_LAYERS_DECLINED);
    expect(planLayerDecline(CSS_LAYERS_DECLINED)).toBe(CSS_LAYERS_DECLINED);
    expect(planLayerDecline(CSS_LAYERS_VERSION)).toBe(CSS_LAYERS_VERSION);
  });

  test('wrapping twice leaves the same layered text', () => {
    const once = layerStylesheetText('.hero { color: red; }\n', [], 'shared');
    expect(once).not.toBeNull();
    const twice = layerStylesheetText(once!, [], 'shared');
    expect(twice).toBe(once);
  });
});
