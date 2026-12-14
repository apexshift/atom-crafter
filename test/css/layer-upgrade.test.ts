// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  detectThirdPartyCss,
  planLayerUpgrade,
  type LayerSource,
  type LayerUpgradeInput,
  type LayerUpgradePlan,
} from '../../engine/css/layerUpgrade.ts';

const ORDER = '@layer ac.reset, ac.framework, ac.theme, ac.shared;';
const WRAPPER = 'src/styles/third-party.css';
const DESIGN_SYSTEM = 'src/styles/design-system.css';

const sheet = (path: string, text: string): LayerSource => ({ path, kind: 'stylesheet', text });
const astro = (path: string, text: string): LayerSource => ({ path, kind: 'astro', text });

function plan(sources: LayerSource[], input: Partial<LayerUpgradeInput> = {}): LayerUpgradePlan {
  return planLayerUpgrade({
    sources,
    designSystemPath: null,
    wrapperPath: WRAPPER,
    unticked: new Set(),
    marker: null,
    ...input,
  });
}

function written(result: LayerUpgradePlan, path: string): string | undefined {
  return result.writes.find((w) => w.path === path)?.after;
}

const GLOBAL = sheet('src/styles/global.css', 'body {\n  margin: 0;\n}\n');
const CARD = astro(
  'src/components/Card.astro',
  [
    '---',
    'const { title } = Astro.props;',
    '---',
    '<div class="card">{title}</div>',
    '<style>',
    '  .card { padding: 1rem; }',
    '</style>',
    '<style is:global>',
    '  body { margin: 0; }',
    '</style>',
    '',
  ].join('\n'),
);

describe('the upgrade checklist', () => {
  test('lists every file it would change, all ticked', () => {
    const result = plan([GLOBAL, CARD]);
    expect(result.files).toEqual([
      { path: 'src/styles/global.css', kind: 'stylesheet', ticked: true },
      { path: 'src/components/Card.astro', kind: 'astro', ticked: true },
    ]);
    expect(result.writes.map((w) => w.path)).toEqual(['src/styles/global.css', 'src/components/Card.astro']);
    expect(result.writes.map((w) => w.before)).toEqual([GLOBAL.text, CARD.text]);
  });

  test('an unticked file stays listed, unticked, and is not written', () => {
    const result = plan([GLOBAL, CARD], { unticked: new Set(['src/styles/global.css']) });
    expect(result.files).toContainEqual({ path: 'src/styles/global.css', kind: 'stylesheet', ticked: false });
    expect(result.writes.map((w) => w.path)).toEqual(['src/components/Card.astro']);
  });

  test('a file with nothing to layer is not listed', () => {
    const plain = astro('src/components/Plain.astro', '---\n---\n<p>Hi</p>\n');
    expect(plan([plain, sheet('src/styles/empty.css', '\n')]).files).toEqual([]);
  });
});

describe('a stylesheet', () => {
  test('opens with the order line and wraps its rules in ac.shared', () => {
    const source = sheet(
      'src/styles/global.css',
      '@charset "utf-8";\n@import \'./tokens.css\';\nbody {\n  margin: 0;\n}\n\n.card { color: red; }\n',
    );
    expect(written(plan([source]), source.path)).toBe(
      [
        '@charset "utf-8";',
        ORDER,
        "@import './tokens.css';",
        '@layer ac.shared {',
        '  body {',
        '    margin: 0;',
        '  }',
        '',
        '  .card { color: red; }',
        '}',
        '',
      ].join('\n'),
    );
  });

  test('without a leading statement the order line is the first line', () => {
    expect(written(plan([GLOBAL]), GLOBAL.path)).toBe(
      `${ORDER}\n@layer ac.shared {\n  body {\n    margin: 0;\n  }\n}\n`,
    );
  });
});

describe('style blocks', () => {
  test('scoped and global blocks are both wrapped at their own indent', () => {
    expect(written(plan([CARD]), CARD.path)).toBe(
      [
        '---',
        'const { title } = Astro.props;',
        '---',
        '<div class="card">{title}</div>',
        '<style>',
        `  ${ORDER}`,
        '  @layer ac.shared {',
        '    .card { padding: 1rem; }',
        '  }',
        '</style>',
        '<style is:global>',
        `  ${ORDER}`,
        '  @layer ac.shared {',
        '    body { margin: 0; }',
        '  }',
        '</style>',
        '',
      ].join('\n'),
    );
  });

  test('an is:inline block and a non-CSS block are left alone', () => {
    const page = astro(
      'src/pages/index.astro',
      '<style is:inline>\n  p { color: red; }\n</style>\n<style lang="scss">\n  p { a: b; }\n</style>\n',
    );
    expect(plan([page]).files).toEqual([]);
  });
});

describe('the design system', () => {
  const layout = astro(
    'src/layouts/Base.astro',
    "<html>\n  <head>\n    <style is:global>\n      @import '../styles/design-system.css';\n      body { margin: 0; }\n    </style>\n  </head>\n</html>\n",
  );
  const designSystem = sheet(DESIGN_SYSTEM, ':root {\n  --brand: red;\n}\n');

  test('its import goes into ac.framework and the stylesheet itself is not wrapped', () => {
    const result = plan([layout, designSystem], { designSystemPath: DESIGN_SYSTEM });
    expect(written(result, layout.path)).toBe(
      [
        '<html>',
        '  <head>',
        '    <style is:global>',
        `      ${ORDER}`,
        "      @import '../styles/design-system.css' layer(ac.framework);",
        '      @layer ac.shared {',
        '        body { margin: 0; }',
        '      }',
        '    </style>',
        '  </head>',
        '</html>',
        '',
      ].join('\n'),
    );
    expect(result.files).toContainEqual({ path: DESIGN_SYSTEM, kind: 'framework', ticked: true });
    expect(written(result, DESIGN_SYSTEM)).toBeUndefined();
  });

  test('unticked, its import stays plain', () => {
    const result = plan([layout, designSystem], {
      designSystemPath: DESIGN_SYSTEM,
      unticked: new Set([DESIGN_SYSTEM]),
    });
    expect(result.files).toContainEqual({ path: DESIGN_SYSTEM, kind: 'framework', ticked: false });
    expect(written(result, layout.path)).toContain(`${ORDER}\n      @import '../styles/design-system.css';\n`);
  });
});

describe('third-party CSS', () => {
  const layout = astro(
    'src/layouts/Base.astro',
    "---\nimport 'bootstrap/dist/css/bootstrap.min.css';\nimport '../styles/global.css';\n---\n<slot />\n",
  );
  const global = sheet(
    'src/styles/global.css',
    "@import url('https://fonts.example.com/inter.css');\nbody { margin: 0; }\n",
  );

  test('is detected in frontmatter imports and bare or URL @imports', () => {
    expect(detectThirdPartyCss([layout, global])).toEqual([
      { path: 'src/layouts/Base.astro', specifier: 'bootstrap/dist/css/bootstrap.min.css' },
      { path: 'src/styles/global.css', specifier: 'https://fonts.example.com/inter.css' },
    ]);
  });

  test('moves into ac.framework through the wrapper, which the original imports instead', () => {
    const result = plan([layout, global]);
    expect(result.files).toContainEqual({ path: WRAPPER, kind: 'wrapper', ticked: true });
    expect(written(result, WRAPPER)).toBe(
      [
        ORDER,
        "@import 'bootstrap/dist/css/bootstrap.min.css' layer(ac.framework);",
        "@import url('https://fonts.example.com/inter.css') layer(ac.framework);",
        '',
      ].join('\n'),
    );
    expect(result.writes.find((w) => w.path === WRAPPER)?.before).toBeNull();
    expect(written(result, layout.path)).toBe(
      "---\nimport '../styles/third-party.css';\nimport '../styles/global.css';\n---\n<slot />\n",
    );
    expect(written(result, global.path)).toBe(
      `${ORDER}\n@import './third-party.css';\n@layer ac.shared {\n  body { margin: 0; }\n}\n`,
    );
  });

  test('with the wrapper unticked, third-party imports stay as they are', () => {
    const result = plan([layout, global], { unticked: new Set([WRAPPER]) });
    expect(result.files).toContainEqual({ path: WRAPPER, kind: 'wrapper', ticked: false });
    expect(written(result, WRAPPER)).toBeUndefined();
    expect(written(result, layout.path)).toBeUndefined();
    expect(written(result, global.path)).toBe(
      `${ORDER}\n@import url('https://fonts.example.com/inter.css');\n@layer ac.shared {\n  body { margin: 0; }\n}\n`,
    );
  });
});

describe('an already layered project', () => {
  test('plans nothing when project meta records cssLayers 1', () => {
    expect(plan([GLOBAL, CARD], { marker: 1 })).toEqual({ files: [], writes: [] });
  });

  test('plans nothing when a source already carries the order line', () => {
    const layered = sheet('src/styles/layered.css', `${ORDER}\n@layer ac.shared {\n  p { margin: 0; }\n}\n`);
    expect(plan([GLOBAL, layered])).toEqual({ files: [], writes: [] });
  });

  test('a declined project still plans the upgrade', () => {
    expect(plan([GLOBAL], { marker: 'declined' }).writes).toHaveLength(1);
  });
});
