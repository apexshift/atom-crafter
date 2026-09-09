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
  duplicateNode,
  changeNodeKind,
  changeElementTag,
  toggleElseBranch,
  setNodeContent,
  setNodeInline,
  changeLayout,
  type PageModel,
  type Node,
} from '../src/pageModel';

const str = (value: string) => ({ type: 'string' as const, value });
const expr = (value: string) => ({ type: 'expr' as const, value });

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

describe('pageModel — public seam', () => {
  test('does not export tree-walking helpers', async () => {
    const mod: Record<string, unknown> = await import('../src/pageModel');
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
    expect(next.nodes[0].props).toEqual({ class: str('title'), id: str('hero') });
  });

  test('deletes a prop when the value is undefined', () => {
    const model = page([element('h', 'h1', { class: str('title'), id: str('hero') })]);
    const { model: next } = setProp(model, 'h', 'id', undefined);
    expect(next.nodes[0].props).toEqual({ class: str('title') });
  });

  test('does not mutate the input model', () => {
    const model = page([element('h', 'h1', { class: str('title') })]);
    setProp(model, 'h', 'id', str('hero'));
    expect(model.nodes[0].props).toEqual({ class: str('title') });
  });

  test('rejects in-place writes on the returned model (DEV freeze)', () => {
    const model = page([element('h', 'h1', { class: str('title') })]);
    const { model: next } = setProp(model, 'h', 'id', str('hero'));
    expect(() => {
      next.nodes[0].props!.class = str('mutated');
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
      width: { type: 'number', value: 800 },
      alt: str('Hero'),
    });
    expect(next.nodes[0].props).toEqual({
      src: str('/hero.png'),
      width: { type: 'number', value: 800 },
      alt: str('Hero'),
    });
  });

  test('deletes props whose patch value is undefined', () => {
    const model = page([element('img', 'img', { src: str('/a.png'), alt: str('A') })]);
    const { model: next } = setProps(model, 'img', { alt: undefined, width: { type: 'number', value: 1 } });
    expect(next.nodes[0].props).toEqual({ src: str('/a.png'), width: { type: 'number', value: 1 } });
  });
});

describe('pageModel — renameProp', () => {
  test('renames an attribute in place and keeps the rest in order', () => {
    const model = page([
      element('a', 'a', { class: str('link'), href: str('/x'), target: str('_blank') }),
    ]);
    const { model: next } = renameProp(model, 'a', 'href', 'src');
    expect(Object.keys(next.nodes[0].props!)).toEqual(['class', 'src', 'target']);
    expect(next.nodes[0].props!.src).toEqual(str('/x'));
  });

  test('does nothing when the old name is missing', () => {
    const model = page([element('a', 'a', { href: str('/x') })]);
    const { model: next } = renameProp(model, 'a', 'src', 'href');
    expect(next.nodes[0].props).toEqual({ href: str('/x') });
  });
});

describe('pageModel — setNodeText', () => {
  test('sets a text node value', () => {
    const model = page([{ id: 't', kind: 'text', value: 'Hello' }]);
    const { model: next } = setNodeText(model, 't', 'World');
    expect(next.nodes[0].value).toBe('World');
  });

  test('sets a condition test', () => {
    const model = page([{ id: 'c', kind: 'cond', test: 'href', children: [] }]);
    const { model: next } = setNodeText(model, 'c', 'href && title');
    expect(next.nodes[0].test).toBe('href && title');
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
    expect(next.nodes[0].head).toBe('posts.map((item) => (');
    expect(next.nodes[0].children![0].value).toBe('item.data.title');
    expect(next.nodes[0].children![1].value).toBe('About {item.data.title}');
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
    expect(next.nodes[0].children![0].head).toBe('[].map((tag) => (');
  });
});

describe('pageModel — setComment', () => {
  test('inserts a comment node above the target', () => {
    const model = page([element('h', 'h1')]);
    const { model: next } = setComment(model, 'h', 'Hero');
    expect(next.nodes[0].kind).toBe('comment');
    expect(next.nodes[0].value).toBe(' Hero ');
    expect(next.nodes[1].id).toBe('h');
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
    expect(next.nodes[0].value).toMatch(/-+ Call to action /);
  });
});

describe('pageModel — setFrontmatter', () => {
  test('re-extracts default imports and leaves the rest as extraFrontmatter', () => {
    const model = page([], { extraFrontmatter: '' });
    const { model: next } = setFrontmatter(
      model,
      `import Card from '@/components/Card.astro';\nconst year = 2026;`
    );
    expect(next.imports).toEqual([{ name: 'Card', path: '@/components/Card.astro' }]);
    expect(next.extraFrontmatter).toBe('const year = 2026;');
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
    expect(next.nodes[0].children!.map((n) => n.id)).toEqual(['p']);
  });

  test('refuses to drop a node into its own subtree', () => {
    const inner = element('i', 'div');
    const outer = element('o', 'div', {}, [inner]);
    const model = page([outer]);
    const { model: next } = moveNode(model, 'o', { parentId: 'i', index: 0 }, []);
    expect(next.nodes[0].id).toBe('o');
    expect(next.nodes[0].children![0].id).toBe('i');
  });

  test('returns a toast when leaving a loop strips lost bindings', () => {
    const item = {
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
    const moved = next.nodes.find((n) => n.id === 'out')!.children![0];
    expect(moved.props!.href).toBeUndefined();
    expect(moved.children![0]).toMatchObject({ kind: 'text', value: 'content' });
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
    expect(next.nodes.find((n) => n.id === 'out')!.children![0].props!.slot).toBeUndefined();
  });

  test('takes the comment above the node with it', () => {
    const note = { id: 'n', kind: 'comment', value: ' Hero ' };
    const hero = element('h', 'h1');
    const dest = element('s', 'section');
    const model = page([note, hero, dest]);
    const { model: next } = moveNode(model, 'h', { parentId: 's', index: 0 }, []);
    expect(next.nodes.map((n) => n.id)).toEqual(['s']);
    expect(next.nodes[0].children!.map((n) => n.kind)).toEqual(['comment', 'element']);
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
    const chunk: Node = { id: 'g', kind: 'chunk-group', name: 'hero', children: [] };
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
    expect(next.nodes[1].props).toEqual({ class: str('x') });
    expect(next.nodes[1].props).not.toBe(model.nodes[0].props);
  });

  test('returns an error toast for a chunk-group without duplicating', () => {
    const chunk: Node = { id: 'g', kind: 'chunk-group', name: 'hero', children: [] };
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
    expect(next.nodes[0].props).toEqual({ class: str('hero') });
    expect(next.nodes[0].children).toEqual([]);
  });

  test('void tags drop children', () => {
    const model = page([element('d', 'div', {}, [{ id: 't', kind: 'text', value: 'x' }])]);
    const { model: next } = changeElementTag(model, 'd', 'img');
    expect(next.nodes[0].name).toBe('img');
    expect(next.nodes[0].children).toBeNull();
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
    expect(next.nodes[0].props).toEqual({ class: str('card') });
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
    expect(next.nodes[0].props).toEqual({ class: str('box') });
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
    expect(next.nodes[0].op).toBe('?');
    expect(next.nodes[0].children).toHaveLength(2);
    expect(next.nodes[0].children![1]).toMatchObject({ kind: 'branch', name: 'else' });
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
    expect(next.nodes[0].op).toBe('&&');
    expect(next.nodes[0].children).toHaveLength(1);
    expect(next.nodes[0].children![0].children!.map((n) => n.name)).toEqual(['a', 'span']);
  });
});

describe('pageModel — setNodeContent', () => {
  test('sets the first text child', () => {
    const model = page([element('p', 'p', {}, [{ id: 't', kind: 'text', value: 'Hi' }])]);
    const { model: next } = setNodeContent(model, 'p', 'Hello');
    expect(next.nodes[0].children![0].value).toBe('Hello');
  });

  test('removes the text child when emptied', () => {
    const model = page([element('p', 'p', {}, [{ id: 't', kind: 'text', value: 'Hi' }])]);
    const { model: next } = setNodeContent(model, 'p', '');
    expect(next.nodes[0].children).toEqual([]);
  });

  test('inserts text at a remembered slot', () => {
    const model = page([
      element('p', 'p', {}, [
        { id: 'em', kind: 'element', name: 'em', props: {}, children: [] },
        { id: 's', kind: 'element', name: 'strong', props: {}, children: [] },
      ]),
    ]);
    const { model: next } = setNodeContent(model, 'p', 'between', 1);
    expect(next.nodes[0].children!.map((n) => n.kind)).toEqual(['element', 'text', 'element']);
    expect(next.nodes[0].children![1].value).toBe('between');
  });
});

describe('pageModel — setNodeInline', () => {
  test('replaces children and assigns fresh ids', () => {
    const model = page([element('p', 'p', {}, [{ id: 'old', kind: 'text', value: 'old' }])]);
    const { model: next } = setNodeInline(model, 'p', [
      { id: '', kind: 'text', value: 'new' },
      { id: '', kind: 'element', name: 'em', props: {}, children: [{ id: '', kind: 'text', value: 'x' }] },
    ]);
    expect(next.nodes[0].children).toHaveLength(2);
    expect(next.nodes[0].children![0].id).toBeTruthy();
    expect(next.nodes[0].children![0].id).not.toBe('old');
    expect(next.nodes[0].children![1].children![0].id).toBeTruthy();
    expect(next.nodes[0].children![0].value).toBe('new');
  });
});

describe('pageModel — changeLayout', () => {
  test('wraps the page in a layout component and adds its import', () => {
    const model = page([element('h', 'h1')]);
    const { model: next } = changeLayout(model, { name: 'Base', importPath: '@/layouts/Base.astro' });
    expect(next.nodes[0]).toMatchObject({ id: 'layout', kind: 'component', name: 'Base' });
    expect(next.nodes[0].children!.map((n) => n.id)).toEqual(['h']);
    expect(next.imports).toEqual([{ name: 'Base', path: '@/layouts/Base.astro' }]);
  });

  test('unwraps an existing layout and prunes its import', () => {
    const model = page(
      [{ id: 'layout', kind: 'component', name: 'Base', props: {}, children: [element('h', 'h1')] }],
      { imports: [{ name: 'Base', path: '@/layouts/Base.astro' }] }
    );
    const { model: next } = changeLayout(model, null);
    expect(next.nodes.map((n) => n.id)).toEqual(['h']);
    expect(next.imports).toEqual([]);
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
