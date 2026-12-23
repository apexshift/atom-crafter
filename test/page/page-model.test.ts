// @vitest-environment node
// Page model mutations: pure functions over a hand-constructed tree.

import {
  setProp,
  setProps,
  renameProp,
  setNodeText,
  setComment,
  setFrontmatter,
  setExtraFrontmatter,
  moveNode,
  removeNode,
  removeNodes,
  setNodesHidden,
  duplicateNode,
  changeNodeKind,
  changeElementTag,
  toggleElseBranch,
  setNodeContent,
  setNodeInline,
  changeLayout,
  insertNode,
  insertComponent,
  insertAstroAsset,
  replaceWithComponent,
  pasteSubtree,
  stripBindingsAt,
  addClass,
  addClassToNodes,
  addOwnClasses,
  setSrcAssetProp,
  removeDeadQueries,
  ensureCollectionQuery,
  type PageModel,
  type Node,
} from '../../engine/page/pageModel';
import { ASTRO_ASSETS_MODULE, PLACEHOLDER_PROPS } from '../../engine/asset/astroAssets.js';
import { QUERY_MARK } from '../../engine/page/dataSuggest.js';
import { frontmatterText, serializePage } from '../../engine/astro/print.ts';
import { parseTemplate } from '../../engine/astro/parseTemplate.ts';
import { childrenOf, nameOf, propsOf, type Props } from '../../engine/page/node';
import { kindOf } from '../helpers/nodes';
import { page } from '../helpers/pageModel.ts';
import { asPageNode } from '../../electron-renderer/app/panelAdapters.ts';
import type { ComponentRenderInfo } from '../../engine/drag/insertTarget.js';

const str = (value: string) => ({ type: 'string' as const, value });
const expr = (value: string) => ({ type: 'expr' as const, value });

function element(
  id: string,
  name: string,
  props: Props = {},
  children: Node[] | null = []
): Node {
  return { id, kind: 'element', name, props, children };
}

describe('pageModel — public seam', () => {
  test('does not export tree-walking helpers', async () => {
    const mod: Record<string, unknown> = await import('../../engine/page/pageModel');
    expect(mod.findNodeById).toBeUndefined();
    expect(mod.loopVarsAt).toBeUndefined();
    expect(mod.stripLostBindings).toBeUndefined();
    expect(mod.findParentList).toBeUndefined();
    expect(mod.pruneImports).toBeUndefined();
  });
});

describe('pageModel — setProp', () => {
  test('writes a prop onto the named node', () => {
    const model = page([element('h', 'h1', { class: str('title') })]);
    const { model: next } = setProp(model, 'h', 'id', str('hero'));
    expect(propsOf(next.nodes[0])).toEqual({ class: str('title'), id: str('hero') });
  });

  test('deletes a prop when the value is undefined', () => {
    const model = page([element('h', 'h1', { class: str('title'), id: str('hero') })]);
    const { model: next } = setProp(model, 'h', 'id', undefined);
    expect(propsOf(next.nodes[0])).toEqual({ class: str('title') });
  });

  test('does not mutate the input model', () => {
    const model = page([element('h', 'h1', { class: str('title') })]);
    setProp(model, 'h', 'id', str('hero'));
    expect(propsOf(model.nodes[0])).toEqual({ class: str('title') });
  });

  test('rejects in-place writes on the returned model (DEV freeze)', () => {
    const model = page([element('h', 'h1', { class: str('title') })]);
    const { model: next } = setProp(model, 'h', 'id', str('hero'));
    expect(() => {
      propsOf(next.nodes[0])!.class = str('mutated');
    }).toThrow();
  });

  test('leaves the model unchanged when the node is missing', () => {
    const model = page([element('h', 'h1')]);
    const { model: next } = setProp(model, 'missing', 'id', str('x'));
    expect(next.nodes).toEqual(model.nodes);
  });
});

describe('pageModel — setProps', () => {
  test('writes several props in one result', () => {
    const model = page([element('img', 'img')]);
    const { model: next } = setProps(model, 'img', {
      src: str('/hero.png'),
      width: { type: 'expr', value: '800' },
      alt: str('Hero'),
    });
    expect(propsOf(next.nodes[0])).toEqual({
      src: str('/hero.png'),
      width: { type: 'expr', value: '800' },
      alt: str('Hero'),
    });
  });

  test('deletes props whose patch value is undefined', () => {
    const model = page([element('img', 'img', { src: str('/a.png'), alt: str('A') })]);
    const { model: next } = setProps(model, 'img', { alt: undefined, width: { type: 'expr', value: '1' } });
    expect(propsOf(next.nodes[0])).toEqual({ src: str('/a.png'), width: { type: 'expr', value: '1' } });
  });
});

describe('pageModel — renameProp', () => {
  test('renames an attribute in place and keeps the rest in order', () => {
    const model = page([
      element('a', 'a', { class: str('link'), href: str('/x'), target: str('_blank') }),
    ]);
    const { model: next } = renameProp(model, 'a', 'href', 'src');
    expect(Object.keys(propsOf(next.nodes[0])!)).toEqual(['class', 'src', 'target']);
    expect(propsOf(next.nodes[0])!.src).toEqual(str('/x'));
  });

  test('does nothing when the old name is missing', () => {
    const model = page([element('a', 'a', { href: str('/x') })]);
    const { model: next } = renameProp(model, 'a', 'src', 'href');
    expect(propsOf(next.nodes[0])).toEqual({ href: str('/x') });
  });
});

describe('pageModel — setNodeText', () => {
  test('sets a text node value', () => {
    const model = page([{ id: 't', kind: 'text', value: 'Hello' }]);
    const { model: next } = setNodeText(model, 't', 'World');
    expect(kindOf(next.nodes[0], 'text').value).toBe('World');
  });

  test('sets a condition test', () => {
    const model = page([{ id: 'c', kind: 'cond', op: '&&', test: 'href', children: [] }]);
    const { model: next } = setNodeText(model, 'c', 'href && title');
    expect(kindOf(next.nodes[0], 'cond').test).toBe('href && title');
  });

  test('renames loop variable references in children', () => {
    const model = page([
      {
        id: 'loop',
        kind: 'map',
        head: 'posts.map((post) => (',
        children: [
          { id: 'e', kind: 'expr', value: 'post.data.title' },
          { id: 'p', kind: 'text', value: 'About {post.data.title}' },
        ],
      },
    ]);
    const { model: next } = setNodeText(model, 'loop', 'posts.map((item) => (', [
      { from: 'post', to: 'item' },
    ]);
    expect(kindOf(next.nodes[0], 'map').head).toBe('posts.map((item) => (');
    expect(kindOf(childrenOf(next.nodes[0])![0], 'expr').value).toBe('item.data.title');
    expect(kindOf(childrenOf(next.nodes[0])![1], 'text').value).toBe('About {item.data.title}');
  });

  test('orphans nested loops that read the previous item when the source changes', () => {
    const model = page([
      {
        id: 'loop',
        kind: 'map',
        head: 'services.map((service) => (',
        children: [
          {
            id: 'inner',
            kind: 'map',
            head: 'service.tags.map((tag) => (',
            children: [],
          },
        ],
      },
    ]);
    const { model: next } = setNodeText(model, 'loop', 'authors.map((service) => (');
    expect(kindOf(childrenOf(next.nodes[0])![0], 'map').head).toBe('[].map((tag) => (');
  });
});

describe('pageModel — setComment', () => {
  test('inserts a comment node above the target', () => {
    const model = page([element('h', 'h1')]);
    const { model: next } = setComment(model, 'h', 'Hero');
    expect(next.nodes[0].kind).toBe('comment');
    expect(kindOf(next.nodes[0], 'comment').value).toBe(' Hero ');
    expect(kindOf(next.nodes[0], 'comment').jsx).toBe(true);
    expect(next.nodes[1].id).toBe('h');
  });

  test('writes a new label as a JSX comment in the page source', () => {
    const model = page([element('h', 'h1')], { hadFrontmatter: false });
    const { model: next } = setComment(model, 'h', 'Hero');
    const source = serializePage(next);
    expect(source).toContain('{/* Hero */}');
    expect(source).not.toContain('<!--');
    const parsed = parseTemplate(source);
    expect(parsed.clean).toBe(true);
    expect(kindOf(parsed.nodes[0], 'comment').jsx).toBe(true);
    expect(kindOf(parsed.nodes[0], 'comment').value).toBe(' Hero ');
  });

  test('clears the comment node when the text is empty', () => {
    const model = page([
      { id: 'n', kind: 'comment', value: ' Hero ' },
      element('h', 'h1'),
    ]);
    const { model: next } = setComment(model, 'h', '');
    expect(next.nodes.map((n) => n.id)).toEqual(['h']);
  });

  test('keeps a divider rule when rewriting the label', () => {
    const model = page([
      { id: 'n', kind: 'comment', value: ' --------------- CTA ' },
      element('s', 'section'),
    ]);
    const { model: next } = setComment(model, 's', 'Call to action');
    expect(kindOf(next.nodes[0], 'comment').value).toMatch(/-+ Call to action /);
  });

  test('renames an HTML-comment label in place and keeps that form', () => {
    const model = page(
      [
        { id: 'n', kind: 'comment', value: ' Hero ' },
        element('h', 'h1'),
      ],
      { hadFrontmatter: false },
    );
    const { model: next } = setComment(model, 'h', 'Banner');
    expect(kindOf(next.nodes[0], 'comment').jsx).toBeUndefined();
    const source = serializePage(next);
    expect(source).toContain('<!-- Banner -->');
    expect(source).not.toContain('{/*');
  });

  test('a label that would end a JSX comment still round-trips', () => {
    const model = page([element('h', 'h1')], { hadFrontmatter: false });
    const { model: next } = setComment(model, 'h', 'end */ early');
    const source = serializePage(next);
    expect(source).toContain('{/*');
    expect(source).not.toContain('{/* end */');
    const parsed = parseTemplate(source);
    expect(parsed.clean).toBe(true);
    expect(parsed.nodes).toHaveLength(2);
    expect(nameOf(parsed.nodes[1])).toBe('h1');
    expect(kindOf(parsed.nodes[0], 'comment').value).toContain('end');
  });

  test('a label that would end an HTML comment still round-trips', () => {
    const model = page(
      [
        { id: 'n', kind: 'comment', value: ' note ' },
        element('h', 'h1'),
      ],
      { hadFrontmatter: false },
    );
    const { model: next } = setComment(model, 'h', 'end --> early');
    const source = serializePage(next);
    expect(source).toContain('<!--');
    expect(source).not.toContain('<!-- end -->');
    const parsed = parseTemplate(source);
    expect(parsed.clean).toBe(true);
    expect(parsed.nodes).toHaveLength(2);
    expect(nameOf(parsed.nodes[1])).toBe('h1');
    expect(kindOf(parsed.nodes[0], 'comment').value).toContain('end');
  });
});

describe('pageModel — setFrontmatter', () => {
  test('re-extracts default imports and leaves the rest as extraFrontmatter', () => {
    const model = page([], { extraFrontmatter: '' });
    const { model: next } = setFrontmatter(
      model,
      `import Card from '@/components/Card.astro';\nconst year = 2026;`
    );
    expect(next.imports).toEqual([{ name: 'Card', path: '@/components/Card.astro', quote: "'" }]);
    expect(next.extraFrontmatter).toBe('const year = 2026;');
  });

  test('re-extracts named imports preserving named:true', () => {
    const model = page([], { extraFrontmatter: '' });
    const { model: next } = setFrontmatter(
      model,
      `import { buildBreadcrumbs } from '../lib/breadcrumbs.ts';`
    );
    expect(next.imports).toEqual([{
      name: 'buildBreadcrumbs',
      imported: 'buildBreadcrumbs',
      path: '../lib/breadcrumbs.ts',
      quote: "'",
      named: true,
    }]);
    expect(next.extraFrontmatter).toBe('');
  });

  test('re-extracts multiple named specifiers from one line', () => {
    const model = page([], { extraFrontmatter: '' });
    const { model: next } = setFrontmatter(
      model,
      `import { Image, getImage } from 'astro:assets';`
    );
    expect(next.imports).toEqual([
      { name: 'Image', imported: 'Image', path: 'astro:assets', quote: "'", named: true },
      { name: 'getImage', imported: 'getImage', path: 'astro:assets', quote: "'", named: true },
    ]);
  });

  test('leaves import type { … } in extraFrontmatter', () => {
    const model = page([], { extraFrontmatter: '' });
    const { model: next } = setFrontmatter(
      model,
      `import type { BreadcrumbItem } from '../lib/breadcrumbs.ts';`
    );
    expect(next.imports).toEqual([]);
    expect(next.extraFrontmatter).toBe(`import type { BreadcrumbItem } from '../lib/breadcrumbs.ts';`);
  });

  test('round-trips: frontmatterText → setFrontmatter preserves named:true', () => {
    const original = [{
      name: 'buildBreadcrumbs',
      imported: 'buildBreadcrumbs',
      path: '../lib/breadcrumbs.ts',
      quote: "'",
      named: true as const,
    }];
    const model = page([], { extraFrontmatter: '' });
    const source = frontmatterText({ ...model, imports: original });
    const { model: next } = setFrontmatter(model, source);
    expect(next.imports).toEqual(original);
  });
});

describe('pageModel — setExtraFrontmatter', () => {
  test('replaces the non-import code and leaves imports alone', () => {
    const model = page([], {
      imports: [{ name: 'Card', path: '@/components/Card.astro' }],
      extraFrontmatter: 'const year = 2026;',
    });
    const { model: next } = setExtraFrontmatter(model, 'const year = 2027;');
    expect(next.imports).toEqual([{ name: 'Card', path: '@/components/Card.astro' }]);
    expect(next.extraFrontmatter).toBe('const year = 2027;');
  });
});

describe('pageModel — moveNode', () => {
  test('moves a node into a parent at the given index', () => {
    const child = element('p', 'p');
    const section = element('s', 'section');
    const model = page([section, child]);
    const { model: next } = moveNode(model, 'p', { parentId: 's', index: 0 }, []);
    expect(next.nodes.map((n) => n.id)).toEqual(['s']);
    expect(childrenOf(next.nodes[0])!.map((n) => n.id)).toEqual(['p']);
  });

  test('refuses to drop a node into its own subtree', () => {
    const inner = element('i', 'div');
    const outer = element('o', 'div', {}, [inner]);
    const model = page([outer]);
    const { model: next } = moveNode(model, 'o', { parentId: 'i', index: 0 }, []);
    expect(next.nodes[0].id).toBe('o');
    expect(childrenOf(next.nodes[0])![0].id).toBe('i');
  });

  test('returns a toast when leaving a loop strips lost bindings', () => {
    const item: Node = {
      id: 'item',
      kind: 'element',
      name: 'li',
      props: { href: expr('service.url') },
      children: [{ id: 't', kind: 'expr', value: 'service.text' }],
    };
    const loop: Node = {
      id: 'loop',
      kind: 'map',
      head: 'services.map((service) => (',
      children: [item],
    };
    const dest = element('out', 'div');
    const model = page([loop, dest]);
    const { model: next, toast } = moveNode(model, 'item', { parentId: 'out', index: 0 }, []);
    expect(toast).toEqual({
      msg: 'Removed 2 bindings that referenced service.',
      kind: 'info',
    });
    const moved = childrenOf(next.nodes.find((n) => n.id === 'out')!)![0];
    expect(propsOf(moved)!.href).toBeUndefined();
    expect(childrenOf(moved)![0]).toMatchObject({ kind: 'text', value: 'content' });
  });

  test('drops a slot attribute that no longer names a host slot', () => {
    const card = {
      id: 'card',
      kind: 'component' as const,
      name: 'Card',
      props: {},
      children: [
        element('col', 'div', { slot: str('column2') }),
      ],
    };
    const dest = element('out', 'div');
    const model = page([card, dest]);
    const insertables = [{ name: 'Card', slots: ['default', 'column2'] }];
    const { model: next } = moveNode(model, 'col', { parentId: 'out', index: 0 }, insertables);
    expect(propsOf(childrenOf(next.nodes.find((n) => n.id === 'out')!)![0])!.slot).toBeUndefined();
  });

  test('a drop onto a slot sets slot in the same move', () => {
    const copy = element('copy', 'p');
    const card = {
      id: 'card',
      kind: 'component' as const,
      name: 'Card',
      props: {},
      children: [copy, element('head', 'h2', { slot: str('header') })],
    };
    const model = page([card]);
    const { model: next } = moveNode(
      model,
      'copy',
      { parentId: 'card', index: 2, slot: 'header' },
      [{ name: 'Card', slots: ['header', 'default'] }],
    );
    const kids = childrenOf(next.nodes[0])!;
    expect(kids.map((n) => n.id)).toEqual(['head', 'copy']);
    expect(propsOf(kids[1]!)!['slot']).toEqual(str('header'));
  });

  test('a drop onto the default slot removes slot in the same move', () => {
    const head = element('head', 'h2', { slot: str('header') });
    const card = {
      id: 'card',
      kind: 'component' as const,
      name: 'Card',
      props: {},
      children: [head],
    };
    const model = page([card]);
    const { model: next } = moveNode(
      model,
      'head',
      { parentId: 'card', index: 0, slot: null },
      [{ name: 'Card', slots: ['header', 'default'] }],
    );
    expect(propsOf(childrenOf(next.nodes[0])![0]!)!['slot']).toBeUndefined();
  });

  test('an insert into a slot sets slot on the new node', () => {
    const card = {
      id: 'card',
      kind: 'component' as const,
      name: 'Card',
      props: {},
      children: [],
    };
    const model = page([card]);
    const { model: next } = insertNode(model, element('copy', 'p'), {
      parentId: 'card',
      index: 0,
      slot: 'header',
    });
    expect(propsOf(childrenOf(next.nodes[0])![0]!)!['slot']).toEqual(str('header'));
  });

  test('takes the comment above the node with it', () => {
    const note: Node = { id: 'n', kind: 'comment', value: ' Hero ' };
    const hero = element('h', 'h1');
    const dest = element('s', 'section');
    const model = page([note, hero, dest]);
    const { model: next } = moveNode(model, 'h', { parentId: 's', index: 0 }, []);
    expect(next.nodes.map((n) => n.id)).toEqual(['s']);
    expect(childrenOf(next.nodes[0])!.map((n) => n.kind)).toEqual(['comment', 'element']);
  });
});

describe('pageModel — removeNode', () => {
  test('removes the node and suggests the next sibling id', () => {
    const model = page([element('a', 'div'), element('b', 'div'), element('c', 'div')]);
    const { model: next, suggestedNextId, toast } = removeNode(model, 'b');
    expect(next.nodes.map((n) => n.id)).toEqual(['a', 'c']);
    expect(suggestedNextId).toBe('c');
    expect(toast).toBeUndefined();
  });

  test('returns an error toast for a chunk-group and leaves the tree', () => {
    const chunk: Node = { id: 'g', kind: 'chunk-group', name: 'hero', chunkFile: 'hero.astro', children: [] };
    const model = page([chunk]);
    const { model: next, toast } = removeNode(model, 'g');
    expect(next.nodes).toHaveLength(1);
    expect(next.nodes[0].id).toBe('g');
    expect(toast).toEqual({
      msg: 'This section comes from the page frontmatter — remove it from the code instead.',
      kind: 'error',
    });
  });

  test('returns a toast when unused frontmatter declarations go with the node', () => {
    const card: Node = {
      id: 'card',
      kind: 'component',
      name: 'Card',
      props: { options: expr('jobs') },
      children: [],
    };
    const leftover = element('d', 'div');
    const model = page([card, leftover], {
      imports: [{ name: 'Card', path: '@/components/Card.astro' }],
      extraFrontmatter: "const jobs = ['Designer'];\nconst year = 2026;",
    });
    const { model: next, toast } = removeNode(model, 'card');
    expect(next.nodes.map((n) => n.id)).toEqual(['d']);
    expect(next.extraFrontmatter).not.toMatch(/jobs|year/);
    expect(next.imports.find((i) => i.name === 'Card')).toBeUndefined();
    expect(toast).toEqual({
      msg: 'Also removed `jobs`, `year` from the frontmatter — nothing was reading them any more.',
      kind: 'info',
    });
  });
});

describe('pageModel — duplicateNode', () => {
  test('inserts a clone after the source and returns newNodeId', () => {
    const model = page([element('a', 'div', { class: str('x') }), element('b', 'div')]);
    const { model: next, newNodeId } = duplicateNode(model, 'a');
    expect(newNodeId).toBeTruthy();
    expect(newNodeId).not.toBe('a');
    expect(next.nodes.map((n) => n.id)).toEqual(['a', newNodeId, 'b']);
    expect(propsOf(next.nodes[1])).toEqual({ class: str('x') });
    expect(propsOf(next.nodes[1])).not.toBe(propsOf(model.nodes[0]));
  });

  test('returns an error toast for a chunk-group without duplicating', () => {
    const chunk: Node = { id: 'g', kind: 'chunk-group', name: 'hero', chunkFile: 'hero.astro', children: [] };
    const model = page([chunk]);
    const result = duplicateNode(model, 'g');
    expect(result.model.nodes).toHaveLength(1);
    expect(result.toast).toEqual({
      msg: 'Chunk sections are defined in the page frontmatter and cannot be duplicated here.',
      kind: 'error',
    });
  });
});

describe('pageModel — changeElementTag', () => {
  test('switches the tag and drops attributes that belong only to the old schema', () => {
    const model = page([
      element('img', 'img', { src: str('/a.png'), alt: str('A'), loading: str('eager'), class: str('hero') }),
    ]);
    const { model: next } = changeElementTag(model, 'img', 'div');
    expect(next.nodes[0]).toMatchObject({ kind: 'element', name: 'div' });
    expect(propsOf(next.nodes[0])).toEqual({ class: str('hero') });
    expect(childrenOf(next.nodes[0])).toEqual([]);
  });

  test('keeps the element class when the tag changes', () => {
    const model = page([element('d', 'div', { class: str('ace-8oo2erj1 hero') })]);
    const { model: next } = changeElementTag(model, 'd', 'section');
    expect(nameOf(next.nodes[0])).toBe('section');
    expect(propsOf(next.nodes[0])).toEqual({ class: str('ace-8oo2erj1 hero') });
  });

  test('void tags drop children', () => {
    const model = page([element('d', 'div', {}, [{ id: 't', kind: 'text', value: 'x' }])]);
    const { model: next } = changeElementTag(model, 'd', 'img');
    expect(nameOf(next.nodes[0])).toBe('img');
    expect(childrenOf(next.nodes[0])).toBeNull();
  });

  test('turning a component into an element drops its component props', () => {
    const model = page([
      {
        id: 'c',
        kind: 'component',
        name: 'Card',
        props: { options: str('Hi'), class: str('card') },
        children: [],
      },
    ], { imports: [{ name: 'Card', path: '@/components/Card.astro' }] });
    const { model: next } = changeElementTag(model, 'c', 'div');
    expect(next.nodes[0]).toMatchObject({ kind: 'element', name: 'div' });
    expect(propsOf(next.nodes[0])).toEqual({ class: str('card') });
    expect(next.imports.find((i) => i.name === 'Card')).toBeUndefined();
  });
});

describe('pageModel — changeNodeKind', () => {
  test('promotes an element to a scanned component and adds its import', () => {
    const model = page([
      element('img', 'img', { loading: str('eager'), class: str('box'), alt: str('Hero') }),
    ]);
    const { model: next } = changeNodeKind(model, 'img', 'Card', [{ name: 'Card', path: 'src/components/Card.astro' }], {
      importPath: '@/components/Card.astro',
    });
    expect(next.nodes[0]).toMatchObject({ kind: 'component', name: 'Card' });
    expect(propsOf(next.nodes[0])).toEqual({ class: str('box') });
    expect(next.imports).toEqual([{ name: 'Card', path: '@/components/Card.astro' }]);
  });

  test('adds an import from the insertable path when no importPath is given', () => {
    const model = page([element('d', 'div')]);
    const { model: next } = changeNodeKind(model, 'd', 'Card', [
      { name: 'Card', path: '@/components/Card.astro' },
    ]);
    expect(next.nodes[0]).toMatchObject({ kind: 'component', name: 'Card' });
    expect(next.imports).toEqual([{ name: 'Card', path: '@/components/Card.astro' }]);
  });

  test('leaves the model unchanged when nothing provides the name', () => {
    const model = page([element('d', 'div')]);
    const { model: next } = changeNodeKind(model, 'd', 'Unknown', []);
    expect(next.nodes[0]).toMatchObject({ kind: 'element', name: 'div' });
  });
});

describe('pageModel — toggleElseBranch', () => {
  test('adds an empty else branch and switches the op to ?', () => {
    const model = page([
      {
        id: 'c',
        kind: 'cond',
        test: 'href',
        op: '&&',
        children: [{ id: 'then', kind: 'branch', name: 'then', children: [element('a', 'a')] }],
      },
    ]);
    const { model: next } = toggleElseBranch(model, 'c', true);
    expect(kindOf(next.nodes[0], 'cond').op).toBe('?');
    expect(childrenOf(next.nodes[0])).toHaveLength(2);
    expect(childrenOf(next.nodes[0])![1]).toMatchObject({ kind: 'branch', name: 'else' });
  });

  test('removing else moves its children into the then branch', () => {
    const model = page([
      {
        id: 'c',
        kind: 'cond',
        test: 'href',
        op: '?',
        children: [
          { id: 'then', kind: 'branch', name: 'then', children: [element('a', 'a')] },
          { id: 'else', kind: 'branch', name: 'else', children: [element('b', 'span')] },
        ],
      },
    ]);
    const { model: next } = toggleElseBranch(model, 'c', false);
    expect(kindOf(next.nodes[0], 'cond').op).toBe('&&');
    expect(childrenOf(next.nodes[0])).toHaveLength(1);
    expect(childrenOf(childrenOf(next.nodes[0])![0])!.map((n) => nameOf(n))).toEqual(['a', 'span']);
  });
});

describe('pageModel — setNodeContent', () => {
  test('sets the first text child', () => {
    const model = page([element('p', 'p', {}, [{ id: 't', kind: 'text', value: 'Hi' }])]);
    const { model: next } = setNodeContent(model, 'p', 'Hello');
    expect(kindOf(childrenOf(next.nodes[0])![0], 'text').value).toBe('Hello');
  });

  test('removes the text child when emptied', () => {
    const model = page([element('p', 'p', {}, [{ id: 't', kind: 'text', value: 'Hi' }])]);
    const { model: next } = setNodeContent(model, 'p', '');
    expect(childrenOf(next.nodes[0])).toEqual([]);
  });

  test('inserts text at a remembered slot', () => {
    const model = page([
      element('p', 'p', {}, [
        { id: 'em', kind: 'element', name: 'em', props: {}, children: [] },
        { id: 's', kind: 'element', name: 'strong', props: {}, children: [] },
      ]),
    ]);
    const { model: next } = setNodeContent(model, 'p', 'between', 1);
    expect(childrenOf(next.nodes[0])!.map((n) => n.kind)).toEqual(['element', 'text', 'element']);
    expect(kindOf(childrenOf(next.nodes[0])![1], 'text').value).toBe('between');
  });
});

describe('pageModel — setNodeInline', () => {
  test('replaces children and assigns fresh ids', () => {
    const model = page([element('p', 'p', {}, [{ id: 'old', kind: 'text', value: 'old' }])]);
    const { model: next } = setNodeInline(model, 'p', [
      { id: '', kind: 'text', value: 'new' },
      { id: '', kind: 'element', name: 'em', props: {}, children: [{ id: '', kind: 'text', value: 'x' }] },
    ]);
    expect(childrenOf(next.nodes[0])).toHaveLength(2);
    expect(childrenOf(next.nodes[0])![0].id).toBeTruthy();
    expect(childrenOf(next.nodes[0])![0].id).not.toBe('old');
    expect(childrenOf(childrenOf(next.nodes[0])![1])![0].id).toBeTruthy();
    expect(kindOf(childrenOf(next.nodes[0])![0], 'text').value).toBe('new');
  });

  // RichContent.onChange emits nodes with no id property at all (id?: string).
  // asPageNode in App.tsx must pass these through — setNodeInline regenerates
  // ids anyway, so requiring a string id before the call is wrong. (#622)
  test('accepts id-less nodes as emitted by RichContent (#622)', () => {
    const model = page([element('a', 'a', { href: str('/page') }, [])]);
    // Nodes have no `id` property — exactly what RichContent.onChange emits.
    // Run them through the real adapter, the way the canvas commit does.
    const kids = [{ kind: 'text', value: 'Get Started' }].flatMap((k) => {
      const n = asPageNode(k);
      return n ? [n] : [];
    });
    expect(kids).toHaveLength(1);
    const { model: next } = setNodeInline(model, 'a', kids);
    expect(childrenOf(next.nodes[0])).toHaveLength(1);
    expect(kindOf(childrenOf(next.nodes[0])![0], 'text').value).toBe('Get Started');
    expect(childrenOf(next.nodes[0])![0].id).toBeTruthy();
    // props untouched — href is not affected by inline content changes
    expect(propsOf(next.nodes[0])?.href).toEqual(str('/page'));
  });
});

describe('pageModel — changeLayout', () => {
  test('wraps the page in a layout component and adds its import', () => {
    const model = page([element('h', 'h1')]);
    const { model: next } = changeLayout(model, { name: 'Base', importPath: '@/layouts/Base.astro' });
    expect(next.nodes[0]).toMatchObject({ id: 'layout', kind: 'component', name: 'Base' });
    expect(childrenOf(next.nodes[0])!.map((n) => n.id)).toEqual(['h']);
    expect(next.imports).toEqual([{ name: 'Base', path: '@/layouts/Base.astro' }]);
  });

  test('unwraps an existing layout, strips slot from released children, and notices', () => {
    const model = page(
      [{
        id: 'layout',
        kind: 'component',
        name: 'Base',
        props: {},
        children: [
          element('h', 'h1', { slot: str('header') }),
          element('p', 'p'),
        ],
      }],
      { imports: [{ name: 'Base', path: '@/layouts/Base.astro' }] }
    );
    const { model: next, toast } = changeLayout(model, null);
    expect(next.nodes.map((n) => n.id)).toEqual(['h', 'p']);
    expect(propsOf(next.nodes[0])?.['slot']).toBeUndefined();
    expect(propsOf(next.nodes[1])?.['slot']).toBeUndefined();
    expect(next.imports).toEqual([]);
    expect(toast).toEqual({ msg: 'Removed layout', kind: 'info' });
  });

  test('keeps every child slot when the layout changes and notices undeclared ones', () => {
    const model = page(
      [{
        id: 'layout',
        kind: 'component',
        name: 'Base',
        props: {},
        children: [
          element('h', 'h1', { slot: str('header') }),
          element('p', 'p'),
          element('s', 'aside', { slot: str('sidebar') }),
        ],
      }],
      { imports: [{ name: 'Base', path: '@/layouts/Base.astro' }] }
    );
    const { model: next, toast } = changeLayout(
      model,
      { name: 'Side', importPath: '@/layouts/Side.astro' },
      { declaredSlots: ['sidebar', 'default'] },
    );
    expect(next.nodes[0]).toMatchObject({ id: 'layout', kind: 'component', name: 'Side' });
    const kids = childrenOf(next.nodes[0])!;
    expect(kids.map((n) => n.id)).toEqual(['h', 'p', 's']);
    expect(propsOf(kids[0])?.['slot']).toEqual(str('header'));
    expect(propsOf(kids[1])?.['slot']).toBeUndefined();
    expect(propsOf(kids[2])?.['slot']).toEqual(str('sidebar'));
    expect(toast).toEqual({ msg: "1 element is in a slot Side doesn't have", kind: 'info' });
    expect(next.imports).toEqual([{ name: 'Side', path: '@/layouts/Side.astro' }]);
  });

  test('does not drop children when every slot is declared', () => {
    const model = page(
      [{
        id: 'layout',
        kind: 'component',
        name: 'Base',
        props: {},
        children: [
          element('h', 'h1', { slot: str('header') }),
          element('p', 'p'),
        ],
      }],
      { imports: [{ name: 'Base', path: '@/layouts/Base.astro' }] }
    );
    const { model: next, toast } = changeLayout(
      model,
      { name: 'Wide', importPath: '@/layouts/Wide.astro' },
      { declaredSlots: ['header', 'default'] },
    );
    expect(childrenOf(next.nodes[0])!.map((n) => n.id)).toEqual(['h', 'p']);
    expect(toast).toBeUndefined();
  });

  test('writes layout: into markdown frontmatter', () => {
    const model = page([{ id: 'md', kind: 'text', value: 'Hi' }], {
      format: 'md',
      extraFrontmatter: 'title: Hello',
    });
    const { model: next } = changeLayout(model, {
      name: 'Base',
      importPath: '../../layouts/Base.astro',
      relativePath: '../../layouts/Base.astro',
    });
    expect(next.extraFrontmatter).toBe('layout: ../../layouts/Base.astro\ntitle: Hello');
    expect(next.layoutPath).toBe('../../layouts/Base.astro');
    expect(next.nodes[0].kind).toBe('text');
  });
});

describe('pageModel — insertNode', () => {
  test('appends a node at the page root', () => {
    const model = page([element('a', 'div')]);
    const node = element('b', 'p');
    const { model: next, nodeId } = insertNode(model, node, null);
    expect(nodeId).toBe('b');
    expect(next.nodes.map((n) => n.id)).toEqual(['a', 'b']);
  });

  test('inserts into a parent at an index', () => {
    const model = page([element('p', 'div', {}, [element('a', 'span'), element('c', 'span')])]);
    const { model: next } = insertNode(model, element('b', 'em'), { parentId: 'p', index: 1 });
    expect(childrenOf(next.nodes[0])!.map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });

  test('does not mutate the input model', () => {
    const model = page([element('a', 'div')]);
    insertNode(model, element('b', 'p'), null);
    expect(model.nodes.map((n) => n.id)).toEqual(['a']);
  });
});

describe('pageModel — insertComponent', () => {
  test('adds the import and inserts a component node', () => {
    const model = page([element('a', 'div')]);
    const { model: next, nodeId } = insertComponent(model, {
      name: 'Card',
      target: null,
      importPaths: { relative: '../components/Card.astro' },
      nodeId: 'c1',
    });
    expect(nodeId).toBe('c1');
    expect(next.imports).toEqual([{ name: 'Card', path: '../components/Card.astro' }]);
    expect(next.nodes[1]).toMatchObject({ id: 'c1', kind: 'component', name: 'Card', children: null });
  });

  test('seeds a text child when the default slot takes text', () => {
    const model = page([]);
    const { model: next } = insertComponent(model, {
      name: 'Heading',
      target: null,
      importPaths: { relative: './Heading.astro' },
      slots: ['default'],
      slotText: true,
      nodeId: 'h',
    });
    expect(childrenOf(next.nodes[0])).toHaveLength(1);
    expect(childrenOf(next.nodes[0])![0]).toMatchObject({ kind: 'text', value: 'Text' });
  });

  test('does not duplicate an existing import', () => {
    const model = page([], { imports: [{ name: 'Card', path: './Card.astro' }] });
    const { model: next } = insertComponent(model, {
      name: 'Card',
      target: null,
      importPaths: { relative: './Other.astro' },
      nodeId: 'c',
    });
    expect(next.imports).toEqual([{ name: 'Card', path: './Card.astro' }]);
  });
});

describe('pageModel — insertAstroAsset', () => {
  test('adds a named astro:assets import and a placeholder Image', () => {
    const model = page([]);
    const { model: next, nodeId } = insertAstroAsset(model, {
      name: 'Image',
      target: null,
      nodeId: 'img1',
    });
    expect(nodeId).toBe('img1');
    expect(next.imports).toEqual([
      { name: 'Image', imported: 'Image', path: ASTRO_ASSETS_MODULE, named: true },
    ]);
    expect(next.nodes[0]).toMatchObject({
      id: 'img1',
      kind: 'component',
      name: 'Image',
      props: PLACEHOLDER_PROPS,
      children: null,
    });
  });
});

describe('pageModel — replaceWithComponent', () => {
  test('swaps the node for a component instance and adds its import', () => {
    const model = page([element('old', 'div', {}, [element('kid', 'span')])], {
      imports: [],
    });
    const { model: next, newNodeId } = replaceWithComponent(model, {
      nodeId: 'old',
      name: 'Card',
      props: ['title', 'body'],
      importPaths: { relative: './Card.astro' },
      newNodeId: 'inst',
    });
    expect(newNodeId).toBe('inst');
    expect(next.nodes[0]).toEqual({
      id: 'inst',
      kind: 'component',
      name: 'Card',
      props: {
        title: { type: 'expr', value: 'title' },
        body: { type: 'expr', value: 'body' },
      },
      children: null,
    });
    expect(next.imports).toEqual([{ name: 'Card', path: './Card.astro' }]);
  });
});

describe('pageModel — pasteSubtree', () => {
  test('pastes after a void selection and brings imports and frontmatter', () => {
    const model = page([element('sel', 'img', {}, null)], {
      imports: [],
      extraFrontmatter: '',
    });
    const clip = element('paste', 'section');
    const { model: next, nodeId } = pasteSubtree(model, {
      node: clip,
      selectedId: 'sel',
      resolvedImports: [{ name: 'Card', paths: { relative: './Card.astro' } }],
      carriedImports: [{ name: 'hero', path: './hero.png' }],
      statements: [{ name: 'jobs', statement: 'const jobs = ["a"];' }],
      insertables: [],
    });
    expect(nodeId).toBe('paste');
    expect(next.nodes.map((n) => n.id)).toEqual(['sel', 'paste']);
    expect(next.imports).toEqual([
      { name: 'Card', path: './Card.astro' },
      { name: 'hero', path: './hero.png' },
    ]);
    expect(next.extraFrontmatter).toContain('const jobs = ["a"];');
  });

  test('pastes into a selection that accepts children', () => {
    const model = page([element('parent', 'div', {}, [])]);
    const { model: next } = pasteSubtree(model, {
      node: element('kid', 'p'),
      selectedId: 'parent',
      insertables: [],
    });
    expect(childrenOf(next.nodes[0])!.map((n) => n.id)).toEqual(['kid']);
  });

  const renders = (name: string, tag: string): ComponentRenderInfo => ({
    name,
    slots: ['default'],
    renderTag: { tag },
  });

  // #760: a heading holds phrasing content only — an <h2> pasted onto an <h2>
  // lands beside it, never inside, or the canvas and the model disagree.
  test('pastes a heading onto a heading as its next sibling', () => {
    const model = page([element('wrap', 'section', {}, [element('h', 'h2', {}, []), element('after', 'p')])]);
    const { model: next } = pasteSubtree(model, {
      node: element('copy', 'h2'),
      selectedId: 'h',
      insertables: [],
    });
    const kids = childrenOf(next.nodes[0])!;
    expect(kids.map((n) => n.id)).toEqual(['h', 'copy', 'after']);
    expect(childrenOf(kids[0])).toEqual([]);
  });

  test('pastes a block onto a paragraph as its next sibling', () => {
    const model = page([element('p', 'p', {}, [])]);
    const { model: next } = pasteSubtree(model, {
      node: element('copy', 'div'),
      selectedId: 'p',
      insertables: [],
    });
    expect(next.nodes.map((n) => n.id)).toEqual(['p', 'copy']);
  });

  test('pastes a block out past a heading when an inline child of it is selected', () => {
    const model = page([
      element('wrap', 'section', {}, [element('h', 'h2', {}, [element('b', 'strong', {}, [])])]),
    ]);
    const { model: next } = pasteSubtree(model, {
      node: element('copy', 'div'),
      selectedId: 'b',
      insertables: [],
    });
    const kids = childrenOf(next.nodes[0])!;
    expect(kids.map((n) => n.id)).toEqual(['h', 'copy']);
    expect(childrenOf(kids[0])!.map((n) => n.id)).toEqual(['b']);
  });

  test('still pastes inline content into a heading', () => {
    const model = page([element('h', 'h2', {}, [])]);
    const { model: next } = pasteSubtree(model, {
      node: element('copy', 'strong'),
      selectedId: 'h',
      insertables: [],
    });
    expect(childrenOf(next.nodes[0])!.map((n) => n.id)).toEqual(['copy']);
  });

  test('pastes a component that renders as a block beside a heading', () => {
    const model = page([element('h', 'h2', {}, [])]);
    const { model: next } = pasteSubtree(model, {
      node: { id: 'copy', kind: 'component', name: 'Section', props: {}, children: [] },
      selectedId: 'h',
      insertables: [renders('Section', 'section')],
    });
    expect(next.nodes.map((n) => n.id)).toEqual(['h', 'copy']);
  });

  test('pastes a block beside a slotted component that renders as a heading', () => {
    const model = page([{ id: 'h', kind: 'component', name: 'Heading', props: {}, children: [] }]);
    const { model: next } = pasteSubtree(model, {
      node: element('copy', 'div'),
      selectedId: 'h',
      insertables: [renders('Heading', 'h2')],
    });
    expect(next.nodes.map((n) => n.id)).toEqual(['h', 'copy']);
  });

  // #772: a loop/condition wrapper has no tag of its own — check what it
  // renders, or a map of <h2> still nests inside a heading.
  test('pastes a loop of headings beside a heading, not inside it', () => {
    const model = page([element('h', 'h2', {}, [])]);
    const loop: Node = {
      id: 'copy',
      kind: 'map',
      head: 'items.map((i) => (',
      children: [element('inner', 'h2', {}, [])],
    };
    const { model: next } = pasteSubtree(model, {
      node: loop,
      selectedId: 'h',
      insertables: [],
    });
    expect(next.nodes.map((n) => n.id)).toEqual(['h', 'copy']);
    expect(childrenOf(next.nodes[0])).toEqual([]);
  });

  test('pastes a condition whose then-branch is a block beside a paragraph', () => {
    const model = page([element('p', 'p', {}, [])]);
    const cond: Node = {
      id: 'copy',
      kind: 'cond',
      op: '&&',
      test: 'show',
      children: [
        {
          id: 'then',
          kind: 'branch',
          name: 'then',
          children: [element('block', 'div', {}, [])],
        },
      ],
    };
    const { model: next } = pasteSubtree(model, {
      node: cond,
      selectedId: 'p',
      insertables: [],
    });
    expect(next.nodes.map((n) => n.id)).toEqual(['p', 'copy']);
  });

  test('still pastes a loop of phrasing content into a heading', () => {
    const model = page([element('h', 'h2', {}, [])]);
    const loop: Node = {
      id: 'copy',
      kind: 'map',
      head: 'items.map((i) => (',
      children: [element('inner', 'span', {}, [])],
    };
    const { model: next } = pasteSubtree(model, {
      node: loop,
      selectedId: 'h',
      insertables: [],
    });
    expect(childrenOf(next.nodes[0])!.map((n) => n.id)).toEqual(['copy']);
  });

  test('pastes a nested wrapper of blocks out past an inline selection inside a heading', () => {
    const model = page([
      element('wrap', 'section', {}, [element('h', 'h2', {}, [element('b', 'strong', {}, [])])]),
    ]);
    const loop: Node = {
      id: 'copy',
      kind: 'map',
      head: 'items.map((i) => (',
      children: [element('inner', 'div', {}, [])],
    };
    const { model: next } = pasteSubtree(model, {
      node: loop,
      selectedId: 'b',
      insertables: [],
    });
    const kids = childrenOf(next.nodes[0])!;
    expect(kids.map((n) => n.id)).toEqual(['h', 'copy']);
    expect(childrenOf(kids[0])!.map((n) => n.id)).toEqual(['b']);
  });
});

describe('pageModel — stripBindingsAt', () => {
  test('drops expression props that read lost loop vars and toasts', () => {
    const model = page([
      {
        id: 'n',
        kind: 'element',
        name: 'a',
        props: { href: expr('item.url'), class: str('x') },
        children: [],
      },
    ]);
    const { model: next, toast, removed } = stripBindingsAt(model, 'n', ['item']);
    expect(removed).toBe(1);
    expect(propsOf(next.nodes[0])).toEqual({ class: str('x') });
    expect(toast?.kind).toBe('info');
    expect(toast?.msg).toMatch(/item/);
  });
});

describe('pageModel — addClass', () => {
  test('adds a class to a plain class attribute', () => {
    const model = page([element('n', 'div', { class: str('a') })]);
    const { model: next, toast } = addClass(model, 'n', 'b');
    expect(toast).toBeUndefined();
    expect(propsOf(next.nodes[0])!.class).toEqual(str('a b'));
  });

  test('returns a toast when the class expression cannot be edited safely', () => {
    const model = page([element('n', 'div', { class: expr('props.className') })]);
    const { model: next, toast } = addClass(model, 'n', 'x');
    expect(next).toBe(model);
    expect(toast?.msg).toMatch(/Add x to this element yourself/);
  });

  test('is a no-op when the class is already present', () => {
    const model = page([element('n', 'div', { class: str('a b') })]);
    const { model: next } = addClass(model, 'n', 'a');
    expect(next).toBe(model);
  });
});

describe('pageModel — setNodesHidden', () => {
  test('sets or clears a bare hidden prop on nodes that can take props', () => {
    const text: Node = { id: 't', kind: 'text', value: 'hi' };
    const model = page([
      element('a', 'div'),
      element('b', 'span', { hidden: { type: 'bare' } }),
      text,
    ]);
    const hidden = setNodesHidden(model, ['a', 'b', 't'], true);
    expect(propsOf(hidden.model.nodes[0])!.hidden).toEqual({ type: 'bare' });
    expect(propsOf(hidden.model.nodes[1])!.hidden).toEqual({ type: 'bare' });
    expect(hidden.model.nodes[2]).toMatchObject({ id: 't', kind: 'text', value: 'hi' });
    const shown = setNodesHidden(hidden.model, ['a', 'b', 't'], false);
    expect(propsOf(shown.model.nodes[0])!.hidden).toBeUndefined();
    expect(propsOf(shown.model.nodes[1])!.hidden).toBeUndefined();
    expect(shown.model.nodes[2]).toMatchObject({ id: 't', kind: 'text', value: 'hi' });
  });
});

describe('pageModel — removeNodes', () => {
  test('a parent and its child in the set removes the parent once', () => {
    const model = page([
      element('parent', 'div', {}, [element('child', 'span')]),
      element('keep', 'p'),
    ]);
    const once = removeNode(model, 'parent');
    const { model: next } = removeNodes(model, ['parent', 'child']);
    expect(next.nodes.map((n) => n.id)).toEqual(['keep']);
    expect(next.nodes.map((n) => n.id)).toEqual(once.model.nodes.map((n) => n.id));
  });

  test('two siblings are both removed in the returned model', () => {
    const model = page([element('a', 'div'), element('b', 'section'), element('c', 'p')]);
    const { model: next } = removeNodes(model, ['a', 'c', 'missing']);
    expect(next.nodes.map((n) => n.id)).toEqual(['b']);
  });
});

describe('pageModel — addClassToNodes', () => {
  test('adds the class on every editable node in one model and leaves a node that already has it', () => {
    const model = page([
      element('a', 'div'),
      element('b', 'section', { class: str('card') }),
      element('c', 'p', { class: expr('props.className') }),
    ]);
    const { model: next, skipped } = addClassToNodes(model, ['a', 'b', 'c'], 'card');
    expect(propsOf(next.nodes[0])!.class).toEqual(str('card'));
    expect(propsOf(next.nodes[1])!.class).toEqual(str('card'));
    expect(propsOf(next.nodes[2])!.class).toEqual(expr('props.className'));
    expect(skipped).toBe(1);
    expect(next.nodes[0]).not.toBe(model.nodes[0]);
    expect(propsOf(next.nodes[1])).toEqual(propsOf(model.nodes[1]));
  });
});

describe('pageModel — addOwnClasses', () => {
  test('writes each element its own class in one model', () => {
    const model = page([
      element('a', 'h1', { class: str('card') }),
      element('b', 'p'),
      element('c', 'span', { class: expr('props.className') }),
    ]);
    const { model: next, skipped } = addOwnClasses(model, [
      { nodeId: 'a', className: 'ace-8oo2erj1' },
      { nodeId: 'b', className: 'ace-k7n3mq18' },
      { nodeId: 'c', className: 'ace-9aa2bb3c' },
    ]);
    expect(propsOf(next.nodes[0])!['class']).toEqual(str('card ace-8oo2erj1'));
    expect(propsOf(next.nodes[1])!['class']).toEqual(str('ace-k7n3mq18'));
    expect(propsOf(next.nodes[2])!['class']).toEqual(expr('props.className'));
    expect(skipped).toBe(1);
    expect(propsOf(model.nodes[0])!['class']).toEqual(str('card'));
  });
});

describe('pageModel — setSrcAssetProp', () => {
  test('imports a src asset and binds an element prop to local.src', () => {
    const model = page([element('img', 'img')]);
    const { model: next } = setSrcAssetProp(model, {
      nodeId: 'img',
      propName: 'src',
      paths: { relative: '../assets/hero.png' },
      withoutRoot: 'assets/hero.png',
    });
    expect(next.imports).toEqual([{ name: 'hero', path: '../assets/hero.png' }]);
    expect(propsOf(next.nodes[0])!.src).toEqual(expr('hero.src'));
  });

  test('binds a component prop to the import name itself', () => {
    const model = page([{ id: 'i', kind: 'component', name: 'Image', props: {}, children: null }], {
      imports: [{ name: 'Image', imported: 'Image', path: ASTRO_ASSETS_MODULE, named: true }],
    });
    const { model: next } = setSrcAssetProp(model, {
      nodeId: 'i',
      propName: 'src',
      paths: { relative: './pic.png' },
      withoutRoot: 'pic.png',
    });
    expect(propsOf(next.nodes[0])!.src).toEqual(expr('pic'));
  });
});

describe('pageModel — removeDeadQueries', () => {
  test('removes unused marked queries and the getCollection import', () => {
    const model = page([element('a', 'div')], {
      imports: [
        { name: 'getCollection', imported: 'getCollection', path: 'astro:content', named: true },
      ],
      extraFrontmatter: `const posts = await getCollection('blog'); // ${QUERY_MARK}`,
    });
    const { model: next } = removeDeadQueries(model);
    expect(next.extraFrontmatter || '').not.toMatch(/posts/);
    expect(next.imports).toEqual([]);
  });

  test('keeps a query still named in the markup', () => {
    const fm = `const posts = await getCollection('blog'); // ${QUERY_MARK}`;
    const model = page(
      [{ id: 'e', kind: 'expr', value: 'posts.map(p => p.title)' }],
      {
        imports: [
          { name: 'getCollection', imported: 'getCollection', path: 'astro:content', named: true },
        ],
        extraFrontmatter: fm,
      }
    );
    const { model: next } = removeDeadQueries(model);
    expect(next).toBe(model);
  });
});

describe('pageModel — ensureCollectionQuery', () => {
  test('adds getCollection import and a marked query', () => {
    const model = page([]);
    const { model: next, name } = ensureCollectionQuery(model, 'blog');
    expect(name).toBe('blogEntries');
    expect(next.imports).toEqual([
      {
        name: 'getCollection',
        imported: 'getCollection',
        path: 'astro:content',
        quote: "'",
        named: true,
      },
    ]);
    expect(next.extraFrontmatter).toBe(
      `const blogEntries = await getCollection('blog'); // ${QUERY_MARK}`
    );
  });

  test('reuses an existing query for the same collection', () => {
    const fm = `const posts = await getCollection('blog'); // ${QUERY_MARK}`;
    const model = page([], {
      imports: [
        { name: 'getCollection', imported: 'getCollection', path: 'astro:content', named: true },
      ],
      extraFrontmatter: fm,
    });
    const { model: next, name } = ensureCollectionQuery(model, 'blog');
    expect(name).toBe('posts');
    expect(next).toBe(model);
  });
});
