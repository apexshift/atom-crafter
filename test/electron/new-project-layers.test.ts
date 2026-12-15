// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import postcss from 'postcss';
import { afterEach, describe, expect, test } from 'vitest';
import { commitStyleText } from '../../electron-renderer/features/style-panel/lib/cascadeWrite.ts';
import { compareCascade } from '../../electron-renderer/features/style-panel/lib/cascade.ts';
import { breakpointDefsFrom } from '../../electron-renderer/features/style-panel/lib/native-styles.ts';
import { recordNewProjectMeta } from '../../electron-main/design-system/designSystemProject.ts';
import { layerNewProjectStyles } from '../../electron-main/project/layerNewProject.ts';
import { STARTERS } from '../../electron-main/project/starter.ts';
import { scaffoldProject } from '../../electron-main/project/scaffold.ts';
import { writeAtomDesignSystemProject } from '../../electron-main/design-system/designSystemProject.ts';
import { atomDesignSystemBundle } from '../../electron-renderer/app/welcome/atomDesignSystemBundle.ts';
import { generateWpProjectFiles } from '../../electron-main/wp/wpProjectScaffolder.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import { bp } from '../helpers/breakpoints';

const DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS);
const BASE = bp('desktop');
const ORDER = '@layer ac.reset, ac.framework, ac.theme, ac.shared;';
const WIZARD = fs.readFileSync(
  path.join(process.cwd(), 'electron-renderer/app/welcome/NewProjectWizard.tsx'),
  'utf8',
);
const TEMPLATE_VALUES = ['basics', 'blog', 'starlight', 'minimal'] as const;

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-layers-'));
  roots.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return dir;
}

function read(dir: string, rel: string): string {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

function finish(dir: string, starter: string): void {
  layerNewProjectStyles(dir);
  recordNewProjectMeta(dir, starter, false);
}

function meta(dir: string): { cssLayers: unknown; starter: unknown; designSystem: unknown } {
  return JSON.parse(read(dir, '.atomcrafter/project.json'));
}

function styleInner(source: string): string {
  const match = /<style\b[^>]*>([\s\S]*?)<\/style>/i.exec(source);
  if (!match?.[1]) throw new Error('missing style');
  return match[1];
}

function layerNamed(css: string, name: string): postcss.AtRule | undefined {
  const root = postcss.parse(css);
  let found: postcss.AtRule | undefined;
  root.each((node) => {
    if (node.type === 'atrule' && node.name === 'layer' && node.params.trim() === name && node.nodes) found = node;
  });
  return found;
}

function expectLayerDocument(css: string, sharedSelector: string | null): void {
  expect(css.trimStart().startsWith(ORDER)).toBe(true);
  const reset = layerNamed(css, 'ac.reset');
  const rules = reset?.nodes?.filter((node) => node.type === 'rule') ?? [];
  expect(rules).toHaveLength(1);
  const rule = rules[0];
  if (!rule || rule.type !== 'rule') throw new Error('reset rule missing');
  expect(rule.selector.replace(/\s+/g, '')).toBe('[hidden]');
  const decls = rule.nodes?.filter((node) => node.type === 'decl') ?? [];
  expect(decls).toHaveLength(1);
  const decl = decls[0];
  if (!decl || decl.type !== 'decl') throw new Error('reset declaration missing');
  expect(decl.prop).toBe('display');
  expect(decl.value).toBe('none');
  expect(decl.important).toBe(true);
  const theme = layerNamed(css, 'ac.theme');
  expect(theme?.nodes?.filter((node) => node.type !== 'comment')).toEqual([]);
  if (sharedSelector) {
    const shared = layerNamed(css, 'ac.shared');
    const hit = shared?.nodes?.some((node) => node.type === 'rule' && node.selector === sharedSelector);
    expect(hit).toBe(true);
  }
}

describe('new project layers', () => {
  test('the wizard templates and Lumos are the starters a new project can use', () => {
    for (const value of TEMPLATE_VALUES) expect(WIZARD).toContain(`value: '${value}'`);
    expect(Object.keys(STARTERS)).toEqual(['lumos']);
  });

  test('the in-app scaffold puts starter rules in ac.shared and records cssLayers', () => {
    const dir = project({});
    scaffoldProject(dir, 'plain');
    recordNewProjectMeta(dir, 'astro', false);
    const layout = read(dir, 'src/layouts/BaseLayout.astro');
    expectLayerDocument(styleInner(layout), '*');
    expect(meta(dir)).toMatchObject({ starter: 'astro', designSystem: false, cssLayers: 1 });
    const again = read(dir, 'src/layouts/BaseLayout.astro');
    layerNewProjectStyles(dir);
    expect(read(dir, 'src/layouts/BaseLayout.astro')).toBe(again);
  });

  test('Atom Design System imports the design system into ac.framework', () => {
    const dir = project({});
    writeAtomDesignSystemProject(path.join(dir, 'site'), 'site', atomDesignSystemBundle());
    roots.push(path.join(dir, 'site'));
    const site = path.join(dir, 'site');
    const layout = read(site, 'src/layouts/BaseLayout.astro');
    const css = styleInner(layout);
    expectLayerDocument(css, '*');
    expect(css).toContain("@import '../styles/design-system.css' layer(ac.framework)");
    expect(layerNamed(css, 'ac.theme')?.nodes?.length ?? 0).toBe(0);
    const tokens = read(site, 'src/styles/design-system.css');
    expect(tokens).toContain('--primary');
    expect(tokens).not.toContain('@layer');
    expect(meta(site)).toEqual({
      version: 1,
      starter: 'atom-design-system',
      designSystem: true,
      cssLayers: 1,
    });
  });

  test('a legacy framework stylesheet imported by CSS stays in ac.framework', () => {
    const dir = project({
      'src/layouts/Base.astro': "<style is:global>\n@import '../styles/framework.css';\n.section { padding: 1rem; }\n</style>\n",
      'src/styles/framework.css': ':root { --brand: red; }\n',
    });
    finish(dir, 'lumos');
    const css = styleInner(read(dir, 'src/layouts/Base.astro'));
    expectLayerDocument(css, '.section');
    expect(css).toContain("@import '../styles/framework.css' layer(ac.framework)");
    expect(read(dir, 'src/styles/framework.css')).toBe(':root { --brand: red; }\n');
    expect(meta(dir).cssLayers).toBe(1);
  });

  test('a framework stylesheet loaded on its own keeps its rules in ac.framework', () => {
    const dir = project({
      'src/layouts/Base.astro': "---\nimport '../styles/framework.css';\n---\n<slot />\n",
      'src/styles/framework.css': '.btn { color: red; }\n',
    });
    finish(dir, 'lumos');
    const sheet = read(dir, 'src/styles/framework.css');
    expectLayerDocument(sheet, null);
    const framework = layerNamed(sheet, 'ac.framework');
    const hit = framework?.nodes?.some((node) => node.type === 'rule' && node.selector === '.btn');
    expect(hit).toBe(true);
    expect(layerNamed(sheet, 'ac.shared')).toBeUndefined();
  });

  test('every create-astro template and Lumos starts layered', () => {
    const cases: Record<string, Record<string, string>> = {
      basics: {
        'src/layouts/Layout.astro': '<style>\nh1 { color: navy; }\n</style>\n<html></html>\n',
      },
      blog: {
        'src/styles/global.css': 'body { margin: 0; }\n',
        'src/layouts/Blog.astro': "---\nimport '../styles/global.css';\n---\n<html></html>\n",
      },
      starlight: {
        'astro.config.mjs': "export default { integrations: [starlight({ title: 'Docs' })] };\n",
      },
      minimal: {
        'src/pages/index.astro': '<html><body><h1>Astro</h1></body></html>\n',
      },
      lumos: {
        'src/styles/global.css': "@import './framework.css';\n.section { padding: 1rem; }\n",
        'src/styles/framework.css': ':root { --brand: red; }\n',
        'src/layouts/Base.astro': "---\nimport '../styles/global.css';\n---\n<slot />\n",
      },
    };
    for (const value of TEMPLATE_VALUES) expect(cases[value]).toBeTruthy();
    for (const starter of Object.keys(STARTERS)) expect(cases[starter]).toBeTruthy();

    for (const [starter, files] of Object.entries(cases)) {
      const dir = project(files);
      finish(dir, starter);
      expect(meta(dir)).toMatchObject({ starter, cssLayers: 1, designSystem: false });
      if (starter === 'basics') {
        const source = read(dir, 'src/layouts/Layout.astro');
        expectLayerDocument(styleInner(source), null);
        const scoped = source.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
        expect(layerNamed(scoped, 'ac.shared')?.toString()).toContain('h1');
      }
      if (starter === 'blog' || starter === 'lumos') {
        const sheet = read(dir, 'src/styles/global.css');
        expectLayerDocument(sheet, starter === 'blog' ? 'body' : '.section');
      }
      if (starter === 'lumos') {
        expect(read(dir, 'src/styles/global.css')).toContain("layer(ac.framework)");
        expect(read(dir, 'src/styles/framework.css')).not.toContain('@layer');
      }
      if (starter === 'minimal') expectLayerDocument(styleInner(read(dir, 'src/pages/index.astro')), null);
      if (starter === 'starlight') {
        expectLayerDocument(read(dir, 'src/styles/global.css'), null);
        expect(read(dir, 'astro.config.mjs')).toContain("customCss: ['./src/styles/global.css']");
      }
      const before = starter === 'starlight'
        ? read(dir, 'src/styles/global.css')
        : starter === 'minimal'
          ? read(dir, 'src/pages/index.astro')
          : starter === 'basics'
            ? read(dir, 'src/layouts/Layout.astro')
            : read(dir, 'src/styles/global.css');
      layerNewProjectStyles(dir);
      const after = starter === 'starlight'
        ? read(dir, 'src/styles/global.css')
        : starter === 'minimal'
          ? read(dir, 'src/pages/index.astro')
          : starter === 'basics'
            ? read(dir, 'src/layouts/Layout.astro')
            : read(dir, 'src/styles/global.css');
      expect(after).toBe(before);
    }
  });

  test('WordPress Headless keeps the layered scaffold and records its starter', () => {
    const dir = project({});
    scaffoldProject(dir, 'wp-site');
    const files = generateWpProjectFiles({
      name: 'wp-site',
      url: 'https://example.com',
      contentTypes: [],
      pages: [],
    });
    for (const [rel, text] of Object.entries(files)) {
      const abs = path.join(dir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, text);
    }
    finish(dir, 'wordpress-headless');
    expectLayerDocument(styleInner(read(dir, 'src/layouts/BaseLayout.astro')), '*');
    expect(read(dir, 'src/pages/[...slug].astro')).toContain('getEntry');
    expect(meta(dir)).toMatchObject({ starter: 'wordpress-headless', cssLayers: 1, designSystem: false });
  });

  test('the first shared edit lands in ac.shared and the element edit stays unlayered', () => {
    const dir = project({});
    scaffoldProject(dir, 'plain');
    const before = styleInner(read(dir, 'src/layouts/BaseLayout.astro'));
    const shared = commitStyleText({
      css: before,
      selector: '.card',
      state: '',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'blue', important: false },
      defs: DEFS,
    });
    const root = postcss.parse(shared);
    const cardLayer = (() => {
      let found: string | null = null;
      root.walkRules((rule) => {
        if (rule.selector !== '.card') return;
        let parent = rule.parent;
        while (parent && parent.type !== 'root') {
          if (parent.type === 'atrule' && parent.name === 'layer' && parent.nodes) found = parent.params;
          parent = parent.parent;
        }
      });
      return found;
    })();
    expect(cardLayer).toBe('ac.shared');
    expect(shared).toContain('box-sizing');
    expect(shared).toContain('.card');
    expect(shared.match(/@layer ac\.reset, ac\.framework, ac\.theme, ac\.shared;/g)).toHaveLength(1);
    const element = commitStyleText({
      css: '',
      selector: '.ace-8oo2erj1',
      state: '',
      breakpoint: BASE,
      prop: 'display',
      value: { value: 'flex', important: true },
      defs: DEFS,
    });
    const elementRoot = postcss.parse(element);
    let elementLayer: string | null = null;
    elementRoot.walkRules((rule) => {
      if (rule.selector !== '.ace-8oo2erj1') return;
      let parent = rule.parent;
      while (parent && parent.type !== 'root') {
        if (parent.type === 'atrule' && parent.name === 'layer' && parent.nodes) elementLayer = parent.params;
        parent = parent.parent;
      }
    });
    expect(elementLayer).toBeNull();
    const spec = [0, 1, 0] as const;
    expect(compareCascade(
      { important: true, specificity: spec, layer: 'ac.reset' },
      { important: true, specificity: spec, layer: null },
      0,
      1,
    )).toBeLessThan(0);
    expect(compareCascade(
      { important: true, specificity: spec, layer: 'ac.reset' },
      { important: false, specificity: spec, layer: null },
      0,
      1,
    )).toBeLessThan(0);
  });

  test('css that cannot be parsed is left as the starter wrote it', () => {
    const dir = project({ 'src/styles/global.css': '{{{ not css\n' });
    finish(dir, 'blog');
    expect(read(dir, 'src/styles/global.css')).toBe('{{{ not css\n');
    expect(meta(dir).cssLayers).toBe(1);
  });
});
