// @vitest-environment node
// Code dock binding seam: pane show/apply over the page model (#100).

import type { Node, PageModel, PropValue } from '../../src/page/pageModel';
import {
  applyPane,
  paneViews,
  frontmatterSource,
  routeSelectionToPane,
  type DockSelection,
  type TemplateCodec,
} from '../../src/code-dock/codeDockBinding';
import {
  serializeNodes as astroSerializeNodes,
  parseTemplate as astroParseTemplate,
  type AstroNode,
  type PropValue as AstroPropValue,
} from '../../electron/astroParser.ts';

// astroParser works over its own AstroNode/PropValue shapes; the page model's
// Node/PropValue are looser (an index signature, an unknown-typed value) so
// TypeScript won't accept one where the other is expected. These two
// converters are the actual boundary crossing — not a cast.
function toAstroProp(prop: PropValue): AstroPropValue {
  switch (prop.type) {
    case 'string':
      return { type: 'string', value: String(prop.value) };
    case 'expr':
      return { type: 'expr', value: String(prop.value) };
    case 'bare':
      return { type: 'bare' };
    case 'spread':
      return { type: 'spread', value: String(prop.value) };
    default:
      throw new Error(`code-dock-binding test codec: unsupported prop type ${prop.type}`);
  }
}

// Node and AstroNode share every field beyond props/children by name and
// type (both are the same parsed-template shape, just typed by two different
// modules) — spreading `rest` through carries the formatting-fidelity fields
// (source, blankBefore, attrSource, tightClose, …) that serializeNodes needs
// for byte-exact round-tripping, instead of this seam quietly losing them.
function toAstroNode(node: Node): AstroNode {
  const { props, children, dynamicTag, ...rest } = node;
  const astroProps: Record<string, AstroPropValue> = {};
  for (const [key, prop] of Object.entries(props ?? {})) {
    if (prop !== undefined) astroProps[key] = toAstroProp(prop);
  }
  return {
    ...rest,
    props: props ? astroProps : undefined,
    children: children == null ? children : children.map(toAstroNode),
    dynamicTag: typeof dynamicTag === 'boolean' ? dynamicTag : undefined,
  };
}

function toPageProp(prop: AstroPropValue): PropValue {
  return { ...prop };
}

function toPageNode(node: AstroNode): Node {
  const { props, children, ...rest } = node;
  return {
    ...rest,
    props: props ? Object.fromEntries(Object.entries(props).map(([key, prop]) => [key, toPageProp(prop)])) : undefined,
    children: children == null ? children : children.map(toPageNode),
  };
}

const codec: TemplateCodec = {
  serializeNodes: (nodes) => astroSerializeNodes(nodes.map(toAstroNode)),
  parseTemplate: (source) => {
    const result = astroParseTemplate(source);
    return { nodes: result.nodes.map(toPageNode), clean: result.clean };
  },
};

const str = (value: string): PropValue => ({ type: 'string', value });

function element(
  id: string,
  name: string,
  props: Node['props'] = {},
  children: Node[] | null = []
): Node {
  return { id, kind: 'element', name, props, children };
}

function page(nodes: Node[], extra: Partial<PageModel> = {}): PageModel {
  return { nodes, imports: extra.imports ?? [], ...extra };
}

function sel(node: Node): DockSelection {
  return { type: 'node', node };
}

describe('code dock binding — Frontmatter', () => {
  test('shows inner body only (imports + extra, no --- fences)', () => {
    const model = page([], {
      imports: [{ name: 'Base', path: '../layouts/Base.astro' }],
      extraFrontmatter: 'const title = "Home";',
    });
    const views = paneViews(model, { type: 'none' });
    expect(views.frontmatter).toEqual({
      status: 'value',
      value: "import Base from '../layouts/Base.astro';\n\nconst title = \"Home\";",
    });
    expect(views.frontmatter.status === 'value' && views.frontmatter.value).not.toMatch(/---/);
  });

  test('apply writes frontmatter via setFrontmatter (re-extracts imports)', () => {
    const model = page([], { imports: [], extraFrontmatter: '' });
    const result = applyPane(
      model,
      'frontmatter',
      "import Hero from '../components/Hero.astro';\n\nconst n = 1;",
      { type: 'none' },
      codec
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.imports).toEqual([{ name: 'Hero', path: '../components/Hero.astro', quote: "'" }]);
    expect(result.model.extraFrontmatter).toBe('const n = 1;');
  });

  test('frontmatterSource emits braces for named imports', () => {
    const model = page([], {
      imports: [{
        name: 'buildBreadcrumbs',
        imported: 'buildBreadcrumbs',
        path: '../lib/breadcrumbs.ts',
        quote: "'",
        named: true,
      }],
    });
    expect(frontmatterSource(model)).toBe("import { buildBreadcrumbs } from '../lib/breadcrumbs.ts';");
  });

  test('frontmatterSource groups multiple named specifiers onto one line', () => {
    const model = page([], {
      imports: [
        { name: 'Image', imported: 'Image', path: 'astro:assets', quote: "'", named: true },
        { name: 'getImage', imported: 'getImage', path: 'astro:assets', quote: "'", named: true },
      ],
    });
    expect(frontmatterSource(model)).toBe("import { Image, getImage } from 'astro:assets';");
  });

  test('applyPane round-trip preserves named import braces', () => {
    const model = page([], {
      imports: [{
        name: 'buildBreadcrumbs',
        imported: 'buildBreadcrumbs',
        path: '../lib/breadcrumbs.ts',
        quote: "'",
        named: true,
      }],
    });
    const source = frontmatterSource(model);
    const result = applyPane(model, 'frontmatter', source, { type: 'none' }, codec);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.imports).toEqual([{
      name: 'buildBreadcrumbs',
      imported: 'buildBreadcrumbs',
      path: '../lib/breadcrumbs.ts',
      quote: "'",
      named: true,
    }]);
  });
});

describe('code dock binding — CSS / JS', () => {
  test('shows style/script inner for the matching raw selection', () => {
    const style: Node = { id: 's', kind: 'raw', name: 'style', inner: '.x{color:red}', props: {}, children: null };
    const script: Node = { id: 'j', kind: 'raw', name: 'script', inner: 'console.log(1)', props: {}, children: null };
    const model = page([style, script]);

    expect(paneViews(model, sel(style)).css).toEqual({ status: 'value', value: '.x{color:red}' });
    // Sole script still binds even while a style node is selected.
    expect(paneViews(model, sel(style)).js).toEqual({ status: 'value', value: 'console.log(1)' });
    expect(paneViews(model, sel(script)).js).toEqual({ status: 'value', value: 'console.log(1)' });
    expect(paneViews(model, sel(script)).css).toEqual({ status: 'value', value: '.x{color:red}' });
  });

  test('falls back to the sole style/script in the file when selection is elsewhere', () => {
    // Drill-in opens on the first markup node; components typically have one
    // <style> and one <script> as siblings — those panes should still bind.
    const div = element('e', 'div');
    const style: Node = { id: 's', kind: 'raw', name: 'style', inner: '.hero{}', props: {}, children: null };
    const script: Node = { id: 'j', kind: 'raw', name: 'script', inner: 'ready()', props: {}, children: null };
    const model = page([div, style, script]);

    expect(paneViews(model, sel(div)).css).toEqual({ status: 'value', value: '.hero{}' });
    expect(paneViews(model, sel(div)).js).toEqual({ status: 'value', value: 'ready()' });
    expect(paneViews(model, { type: 'none' }).css).toEqual({ status: 'value', value: '.hero{}' });
  });

  test('stays empty when multiple style/script blocks exist and none is selected', () => {
    const div = element('e', 'div');
    const a: Node = { id: 's1', kind: 'raw', name: 'style', inner: '.a{}', props: {}, children: null };
    const b: Node = { id: 's2', kind: 'raw', name: 'style', inner: '.b{}', props: {}, children: null };
    const model = page([div, a, b]);

    expect(paneViews(model, sel(div)).css.status).toBe('empty');
    expect(paneViews(model, sel(a)).css).toEqual({ status: 'value', value: '.a{}' });
  });

  test('apply updates raw.inner; sole-file fallback writes without a raw selection', () => {
    const div = element('e', 'div');
    const style: Node = { id: 's', kind: 'raw', name: 'style', inner: '.a{}', props: {}, children: null };
    const model = page([div, style]);

    const ok = applyPane(model, 'css', '.b{}', sel(style), codec);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.model.nodes.find((n) => n.id === 's')?.inner).toBe('.b{}');

    const viaFallback = applyPane(model, 'css', '.c{}', sel(div), codec);
    expect(viaFallback.ok).toBe(true);
    if (viaFallback.ok) {
      expect(viaFallback.model.nodes.find((n) => n.id === 's')?.inner).toBe('.c{}');
    }
  });

  test('apply refuses when there is no unambiguous style/script target', () => {
    const div = element('e', 'div');
    const a: Node = { id: 's1', kind: 'raw', name: 'style', inner: '.a{}', props: {}, children: null };
    const b: Node = { id: 's2', kind: 'raw', name: 'style', inner: '.b{}', props: {}, children: null };
    const refused = applyPane(page([div, a, b]), 'css', '.c{}', sel(div), codec);
    expect(refused).toEqual({ ok: false, reason: 'Nothing to write for this selection.' });

    const none = applyPane(page([div]), 'css', '.c{}', sel(div), codec);
    expect(none).toEqual({ ok: false, reason: 'Nothing to write for this selection.' });
  });

  test('CSS / JS apply does not require a template codec', () => {
    const style: Node = { id: 's', kind: 'raw', name: 'style', inner: '.a{}', props: {}, children: null };
    const ok = applyPane(page([style]), 'css', '.b{}', sel(style), null);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.model.nodes[0].inner).toBe('.b{}');
  });
});

describe('code dock binding — HTML matrix', () => {
  test('element shows serialized whole subtree', () => {
    const node = element('h', 'section', { class: str('hero') }, [
      element('t', 'h1', {}, [{ id: 'x', kind: 'text', value: 'Hi' }]),
    ]);
    const model = page([node]);
    const view = paneViews(model, sel(node), codec).html;
    expect(view.status).toBe('value');
    if (view.status !== 'value') return;
    expect(view.value).toContain('<section');
    expect(view.value).toContain('class="hero"');
    expect(view.value).toContain('<h1>');
    expect(view.value).toContain('Hi');
  });

  test('element without a codec gets an honest empty reason (not “select an element”)', () => {
    const node = element('h', 'div');
    const view = paneViews(page([node]), sel(node), null).html;
    expect(view).toEqual({
      status: 'empty',
      reason: 'HTML source for this selection isn’t available yet.',
    });
  });

  test('empty reasons for non-element selections', () => {
    const model = page([]);
    const cases: Array<[DockSelection, string]> = [
      [{ type: 'none' }, 'Select an HTML element in the navigator.'],
      [{ type: 'multi' }, 'Select a single HTML element in the navigator.'],
      [{ type: 'frontmatter' }, 'Select an HTML element in the navigator.'],
      [sel({ id: 'c', kind: 'component', name: 'Hero', props: {}, children: null }), 'Component instances aren’t editable as HTML here — open the component file.'],
      [sel({ id: 't', kind: 'text', value: 'hi' }), 'Select an HTML element in the navigator.'],
      [sel({ id: 's', kind: 'raw', name: 'style', inner: '', props: {}, children: null }), 'Select a <style> block in the navigator.'],
      [sel({ id: 'j', kind: 'raw', name: 'script', inner: '', props: {}, children: null }), 'Select a <script> block in the navigator.'],
      [sel({ id: 'b', kind: 'branch', children: [] }), 'Select an HTML element in the navigator.'],
      [sel({ id: 'm', kind: 'map', head: 'items.map((i) => (', children: [] }), 'Select an HTML element in the navigator.'],
      [sel({ id: 'g', kind: 'chunk-group', children: [] }), 'Select an HTML element in the navigator.'],
    ];
    for (const [selection, reason] of cases) {
      expect(paneViews(model, selection, codec).html).toEqual({ status: 'empty', reason });
    }
  });
});

describe('code dock binding — HTML apply', () => {
  test('replaces subtree, keeps selection id, does not invent imports', () => {
    const node = element('h', 'div', { class: str('a') }, []);
    const model = page([node], { imports: [] });
    const result = applyPane(model, 'html', '<section class="b"><p>Hi</p></section>\n', sel(node), codec);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const root = result.model.nodes[0];
    expect(root.id).toBe('h');
    expect(root.kind).toBe('element');
    expect(root.name).toBe('section');
    expect(root.props?.class).toEqual(str('b'));
    expect(root.children?.[0]?.name).toBe('p');
    expect(result.model.imports).toEqual([]);
  });

  test('refuses bail, multi-root, and empty markup', () => {
    const node = element('h', 'div', {}, []);
    const model = page([node]);

    const bail = applyPane(model, 'html', '<div>unclosed', sel(node), codec);
    expect(bail.ok).toBe(false);

    const multi = applyPane(model, 'html', '<p>a</p><p>b</p>\n', sel(node), codec);
    expect(multi).toEqual({ ok: false, reason: 'HTML pane edits must be a single root element.' });

    const empty = applyPane(model, 'html', '   \n', sel(node), codec);
    expect(empty).toEqual({ ok: false, reason: 'HTML pane edits can’t be empty.' });

    const wrong = applyPane(model, 'html', '<p>x</p>\n', { type: 'none' }, codec);
    expect(wrong.ok).toBe(false);
  });

  test('new capitalized tag replaces without adding an import', () => {
    const node = element('h', 'div', {}, []);
    const model = page([node], { imports: [] });
    const result = applyPane(model, 'html', '<Widget />\n', sel(node), codec);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.nodes[0].kind).toBe('component');
    expect(result.model.nodes[0].name).toBe('Widget');
    expect(result.model.nodes[0].id).toBe('h');
    expect(result.model.imports).toEqual([]);
  });
});

describe('code dock binding — Enter / Edit code routing (#104)', () => {
  test('routes frontmatter, style, script, and HTML element to matching panes', () => {
    expect(routeSelectionToPane({ type: 'frontmatter' })).toBe('frontmatter');
    expect(
      routeSelectionToPane(
        sel({ id: 's', kind: 'raw', name: 'style', inner: '', props: {}, children: null })
      )
    ).toBe('css');
    expect(
      routeSelectionToPane(
        sel({ id: 'j', kind: 'raw', name: 'script', inner: '', props: {}, children: null })
      )
    ).toBe('js');
    expect(routeSelectionToPane(sel(element('e', 'div')))).toBe('html');
  });

  test('empty-matrix selections are Enter no-ops (including host component instances)', () => {
    const noOps: DockSelection[] = [
      { type: 'none' },
      { type: 'multi' },
      sel({ id: 'c', kind: 'component', name: 'Hero', props: {}, children: null }),
      sel({ id: 't', kind: 'text', value: 'hi' }),
      sel({ id: 'r', kind: 'raw', name: 'svg', inner: '', props: {}, children: null }),
      sel({ id: 'b', kind: 'branch', children: [] }),
      sel({ id: 'm', kind: 'map', head: 'items.map((i) => (', children: [] }),
      sel({ id: 'g', kind: 'chunk-group', children: [] }),
    ];
    for (const selection of noOps) {
      expect(routeSelectionToPane(selection)).toBe(null);
    }
  });
});

describe('pageModel — replaceSubtree', () => {
  test('swaps the named node in place', async () => {
    const { replaceSubtree } = await import('../../src/page/pageModel');
    const model = page([element('a', 'div', {}, [element('b', 'span', {}, [])])]);
    const { model: next } = replaceSubtree(model, 'b', element('b', 'strong', {}, []));
    expect(next.nodes[0].children?.[0].name).toBe('strong');
    expect(model.nodes[0].children?.[0].name).toBe('span');
  });
});

