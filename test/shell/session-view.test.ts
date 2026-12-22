// @vitest-environment node
// Pure session derivations (#706): what the canvas, breadcrumbs, and
// inspectors show for a page model and a selection. No stores, no React.

import { describe, expect, test } from 'vitest';
import {
  findNodeById,
  trailOf,
  editedRelOf,
  openFileSrcRelOf,
  canvasPathOf,
  crumbLabelOf,
  crumbsOf,
  emptyNodeIdsOf,
  stateIdsOf,
  selectionKeysOf,
  overlayInfoOf,
} from '../../electron-renderer/app/sessionTreeView.ts';
import {
  schemaFor,
  withClassField,
  currentLayoutNameOf,
  selectedSchemaOf,
  slotOptionsOf,
  loopContextOf,
  sectionIdsOf,
  tagOptionsOf,
  createFromOf,
  definitionOf,
  commentAbove,
} from '../../electron-renderer/app/sessionInspectorView.ts';
import { routeToPath } from '../../electron-renderer/app/usePreviewMode.ts';
import type { Node, PageModel } from '../../engine/page/pageModel.ts';
import type { ComponentNode, ElementNode } from '../../engine/page/node.ts';

const el = (id: string, extra: Partial<ElementNode> = {}): Node => ({ id, kind: 'element', name: 'div', children: [], ...extra });
const comp = (id: string, name: string, extra: Partial<ComponentNode> = {}): Node => ({ id, kind: 'component', name, children: [], ...extra });
const model = (nodes: Node[], extra: Partial<PageModel> = {}): PageModel => ({ nodes, imports: [], ...extra });
const str = (value: string) => ({ type: 'string' as const, value });

// root: [layout(Base) > [section#hero > [h1], Card]]
const h1 = el('h1', { name: 'h1' });
const hero = el('hero', { name: 'section', props: { id: str('top') }, children: [h1] });
const card = comp('card', 'Card');
const layout = comp('layout', 'Base', { children: [hero, card] });
const page = model([layout], { imports: [{ name: 'Base', path: '../layouts/Base.astro' }] });

describe('tree lookups', () => {
  test('find a node anywhere in the tree, and nothing for an unknown id', () => {
    expect(findNodeById(page.nodes, 'h1')).toBe(h1);
    expect(findNodeById(page.nodes, 'nope')).toBeNull();
  });

  test('a canvas path is the index trail, scoped by the drilled-in file', () => {
    expect(canvasPathOf(page, null, 'h1')).toBe('0.0.0');
    expect(canvasPathOf(page, 'components/Card.astro', 'card')).toBe('components/Card.astro|0.1');
    expect(canvasPathOf(page, null, 'nope')).toBeNull();
    expect(canvasPathOf(null, null, 'h1')).toBeNull();
    expect(trailOf('components/Card.astro|0.1')).toEqual([0, 1]);
  });

  test('the edited file and the open file, relative to the project', () => {
    const stack = [{ path: '/p/src/pages/index.astro' }, { path: '/p/src/components/Card.astro' }];
    expect(editedRelOf(stack, '/p')).toBe('src/components/Card.astro');
    expect(editedRelOf(stack.slice(0, 1), '/p')).toBeNull();
    expect(openFileSrcRelOf('/p/src/pages/index.astro', '/p')).toBe('pages/index.astro');
    expect(openFileSrcRelOf(null, '/p')).toBeNull();
  });
});

describe('breadcrumbs and labels', () => {
  const label = (n: Node) => crumbLabelOf(n, 'Base', null);

  test('the page, then each ancestor of the selection', () => {
    expect(crumbsOf('index.astro', page, 'h1', label)).toEqual([
      { id: '', label: 'index' },
      { id: 'layout', label: 'Base' },
      { id: 'hero', label: 'section' },
      { id: 'h1', label: 'h1' },
    ]);
  });

  test('frontmatter is its own crumb, and no page means no page crumb', () => {
    expect(crumbsOf(null, page, 'frontmatter', label)).toEqual([{ id: 'frontmatter', label: 'Frontmatter' }]);
  });

  test('kinds without a tag get a word for what they are', () => {
    expect(label({ id: 't', kind: 'text', value: 'x' })).toBe('text');
    expect(label({ id: 'e', kind: 'expr', value: 'x' })).toBe('code');
    expect(label({ id: 'm', kind: 'map', head: 'posts.map((p) =>', children: [] })).toBe('posts.map');
    expect(label({ id: 'c', kind: 'cond', op: '&&', test: 'open', children: [] })).toBe('if open');
  });

  test('an element with no class of its own takes the class the canvas reports', () => {
    const live = new Map([['hero', ['hero_wrap']]]);
    expect(crumbLabelOf(el('hero', { name: 'section' }), '', live)).toBe('hero_wrap');
  });

  test('a calculated class with no preview answer is unknown, and the last answer stays', () => {
    const node = el('hero', {
      name: 'div',
      props: { 'class:list': { type: 'expr', value: 'cls' } },
    });
    expect(crumbLabelOf(node, '', null)).toBe('unknown');
    expect(crumbLabelOf(node, '', new Map([['hero', ['button_wrap']]]))).toBe('button_wrap');
  });

  test('with a page model, the canvas tag uses the comment, else tag plus first shared class', () => {
    const heading = el('h1', { name: 'h1', props: { class: str('ace-8oo2erj1 hero'), id: str('main') } });
    const unnamed = model([heading]);
    expect(crumbLabelOf(heading, '', null, unnamed)).toBe('h1.hero');
    const labeled = model([{ id: 'n', kind: 'comment', value: ' Banner ' }, heading]);
    expect(crumbLabelOf(heading, '', null, labeled)).toBe('h1 / Banner');
  });
});

describe('what the canvas reports', () => {
  test('an element that rendered nothing is marked empty; one that rendered is not', () => {
    const ids = emptyNodeIdsOf(['0', '0.0', '0.0.0'], page, null);
    expect(ids?.has('card')).toBe(true);
    expect(ids?.has('hero')).toBe(false);
    expect(emptyNodeIdsOf(null, page, null)).toBeNull();
  });

  test('hidden and inert paths map back to node ids', () => {
    const ids = stateIdsOf({ hidden: ['0.0'], inert: ['0.1'] }, page, null);
    expect([...ids.hidden]).toEqual(['hero']);
    expect([...ids.inert]).toEqual(['card']);
    expect(stateIdsOf(null, page, null).before).toBeNull();
    const layers = stateIdsOf({ before: ['0.0'], after: ['0.1'] }, page, null);
    expect([...(layers.before ?? [])]).toEqual(['hero']);
    expect([...(layers.after ?? [])]).toEqual(['card']);
  });

  test('a Fragment or a slot is not given a pseudo layer id', () => {
    const tree = model([
      comp('card', 'Card'),
      comp('frag', 'Fragment'),
      el('hole', { name: 'slot' }),
      el('inner'),
    ]);
    const layers = stateIdsOf({ before: ['0', '1', '2', '3'], after: ['1', '2'] }, tree, null);
    expect([...(layers.before ?? [])]).toEqual(['card', 'inner']);
    expect([...(layers.after ?? [])]).toEqual([]);
    const marks = stateIdsOf({ hidden: ['1'], inert: ['2'] }, tree, null);
    expect([...marks.hidden]).toEqual(['frag']);
    expect([...marks.inert]).toEqual(['hole']);
  });

  test('the hover overlay names a component as a component and an element by its tag', () => {
    const label = (n: Node) => crumbLabelOf(n, 'Base', null);
    expect(overlayInfoOf(page, '0.1', 'Base', label)).toMatchObject({ kind: 'component', label: 'Card', isLayout: false });
    expect(overlayInfoOf(page, '0.0.0', 'Base', label)).toMatchObject({ kind: 'element', tag: 'h1' });
    expect(overlayInfoOf(page, '0', 'Base', label)).toMatchObject({ isLayout: true, label: 'Base' });
    expect(overlayInfoOf(page, '9', 'Base', label)).toBeNull();
  });
});

describe('selection keys', () => {
  test('each drilled-in host, then the selected node in the open file', () => {
    const stack = [
      { path: '/p/src/pages/index.astro' },
      { path: '/p/src/components/Card.astro', hostKey: '0.1' },
    ];
    expect(selectionKeysOf(stack, '/p/src/components/Card.astro', '/p', page, 'h1')).toEqual([
      'src/pages/index.astro#0.1',
      'src/components/Card.astro#0.0.0',
    ]);
    expect(selectionKeysOf(stack.slice(0, 1), '/p/src/pages/index.astro', '/p', page, 'frontmatter')).toEqual([
      'src/pages/index.astro#frontmatter',
    ]);
    expect(selectionKeysOf([], null, '/p', page, 'h1')).toEqual([]);
  });
});

describe('inspector schema', () => {
  test('a component spreading rest props gains a class field; its own class wins', () => {
    expect(schemaFor({ hasRest: true, schema: [{ name: 'title' }] }).map((f) => f.name)).toEqual(['title', 'class']);
    expect(schemaFor({ hasRest: true, schema: [{ name: 'className' }] }).map((f) => f.name)).toEqual(['className']);
    expect(schemaFor(null)).toEqual([]);
  });

  test('elements always offer class first', () => {
    expect(withClassField([{ name: 'href' }]).map((f) => f.name)).toEqual(['class', 'href']);
    expect(withClassField([{ name: 'class' }]).map((f) => f.name)).toEqual(['class']);
  });

  test('the selected component shows its definition; text shows nothing', () => {
    const insertables = [{ name: 'Card', schema: [{ name: 'title' }] }];
    expect(selectedSchemaOf(card, 'card', [], '', insertables).map((f) => f.name)).toEqual(['title']);
    expect(selectedSchemaOf({ id: 't', kind: 'text', value: 'x' }, 't', [], '', insertables)).toEqual([]);
    expect(selectedSchemaOf(null, null, [], '', insertables)).toEqual([]);
  });
});

describe('layout and slots', () => {
  const layouts = [{ name: 'Base', path: '/p/src/layouts/Base.astro', slots: ['default', 'head'] }];

  test('the layout is named by its import, or by markdown frontmatter', () => {
    expect(currentLayoutNameOf(page, layout, layouts)).toBe('Base');
    const md = model([], { format: 'md', extraFrontmatter: "layout: '../layouts/Base.astro'" });
    expect(currentLayoutNameOf(md, null, layouts)).toBe('Base');
    expect(currentLayoutNameOf(model([]), null, layouts)).toBe('');
  });

  test("a node directly in the layout can go into the layout's slots", () => {
    expect(slotOptionsOf(page, 'hero', layouts, 'Base', [])).toEqual(['default', 'head']);
    expect(slotOptionsOf(page, 'layout', layouts, 'Base', [])).toBeNull();
    expect(slotOptionsOf(page, 'h1', layouts, 'Base', [])).toBeNull();
  });

  test('slot options keep the order the scanner returned', () => {
    const copy = el('copy', { name: 'p' });
    const wrap = comp('wrap', 'Card', { children: [copy] });
    expect(slotOptionsOf(model([wrap]), 'copy', [], '', [{ name: 'Card', slots: ['footer', 'default'] }])).toEqual([
      'footer',
      'default',
    ]);
  });
});

describe('binding scope', () => {
  test('a binding inside a loop sees the loop head', () => {
    const item = el('item');
    const loop: Node = { id: 'loop', kind: 'map', head: 'posts.map((p) =>', children: [item] };
    const m = model([loop], { extraFrontmatter: 'const posts = [];' });
    expect(loopContextOf(m, 'item')).toEqual({
      frontmatter: 'const posts = [];',
      imports: [],
      ancestorHeads: ['posts.map((p) =>'],
    });
    expect(loopContextOf(m, null)).toBeNull();
  });

  test('link fields can target every literal id on the page', () => {
    expect(sectionIdsOf(page)).toEqual(['top']);
    expect(sectionIdsOf(null)).toEqual([]);
  });
});

describe('tag picker', () => {
  test('HTML tags, then project components and layouts, without duplicates', () => {
    const opts = tagOptionsOf([{ name: 'Card' }, { name: 'Base', isLayout: true }], page);
    expect(opts.find((o) => o.name === 'div')?.kind).toBe('element');
    expect(opts.find((o) => o.name === 'Card')?.kind).toBe('component');
    expect(opts.find((o) => o.name === 'Base')?.kind).toBe('layout');
    expect(opts.filter((o) => o.name === 'Base')).toHaveLength(1);
  });
});

describe('make a component from the selection', () => {
  const none = () => [];

  test('an element is offered, named from its first class', () => {
    const node = el('x', { props: { class: str('pricing-card') } });
    expect(createFromOf(true, node, page, none)).toMatchObject({ name: 'PricingCard', label: '<div>' });
  });

  test('says why not for text, the layout, a read-only page, or nothing selected', () => {
    expect(createFromOf(true, { id: 't', kind: 'text', value: 'x' }, page, none).reason).toMatch(/element around this/);
    expect(createFromOf(true, layout, page, none).reason).toMatch(/already a component/);
    expect(createFromOf(false, hero, page, none).reason).toMatch(/Open a page/);
    expect(createFromOf(true, null, page, none).reason).toMatch(/Select an element/);
  });
});

describe('definitions and notes', () => {
  test('an instance finds its definition by name, or through its import path', () => {
    const insertables = [{ name: 'Base' }, { name: 'Card' }];
    expect(definitionOf(page, card, insertables)?.name).toBe('Card');
    const aliased = model([comp('a', 'Shell')], { imports: [{ name: 'Shell', path: './Base.astro' }] });
    expect(definitionOf(aliased, comp('a', 'Shell'), insertables)?.name).toBe('Base');
  });

  test('the comment right above a node is its note', () => {
    const note: Node = { id: 'n', kind: 'comment', value: 'hero image' };
    const m = model([note, el('img')]);
    expect(commentAbove(m, 'img')).toBe(note);
    expect(commentAbove(m, 'n')).toBeNull();
  });
});

describe('preview URL', () => {
  test('trailing slash follows the project setting, and files keep their extension', () => {
    expect(routeToPath('/about', 'always')).toBe('/about/');
    expect(routeToPath('/feed.xml', 'always')).toBe('/feed.xml');
    expect(routeToPath('/about/', 'never')).toBe('/about');
    expect(routeToPath('/about', 'ignore')).toBe('/about');
    expect(routeToPath(null, 'always')).toBe('/');
  });
});
