// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { changeElementTag, changeNodeKind, insertAstroAsset, insertComponent, insertNode, moveNode, type Node, type PageModel } from '../../engine/page/pageModel.ts';
import { findNodeById } from '../../engine/page/pageModelQueries.ts';
import { classesIn, getsElementClass } from '../../engine/page/elementClasses.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { elementChipFor } from '../../electron-renderer/features/style-panel/lib/element-chip.ts';

const NON_BOX = ['head', 'title', 'meta', 'link', 'base', 'script', 'style', 'template', 'slot', 'br', 'wbr'];
const noComponent = () => false;

function page(nodes: Node[]): PageModel {
  return { nodes, imports: [] };
}

function el(id: string, name: string, children: Node[] | null = [], cls?: string): Node {
  return { id, kind: 'element', name, props: cls ? { class: { type: 'string', value: cls } } : {}, children };
}

function classesOn(model: PageModel, id: string): string[] {
  const node = findNodeById(model.nodes, id);
  const prop = node && (node.kind === 'element' || node.kind === 'component') ? node.props?.['class'] : undefined;
  return prop?.type === 'string' ? prop.value.split(/\s+/).filter(Boolean) : [];
}

function oneElementClass(model: PageModel, id: string): string {
  const classes = classesOn(model, id);
  expect(classes).toHaveLength(1);
  const [name = ''] = classes;
  expect(isElementClass(name)).toBe(true);
  return name;
}

describe('the box rule', () => {
  test.each(NON_BOX)('a <%s> gets no element class', (name) => {
    expect(getsElementClass({ kind: 'element', name }, noComponent)).toBe(false);
  });

  test.each(['html', 'body', 'div', 'section', 'img', 'hr'])('a <%s> gets an element class', (name) => {
    expect(getsElementClass({ kind: 'element', name }, noComponent)).toBe(true);
  });

  test.each(['text', 'comment', 'expr', 'raw', 'raw-line', 'map', 'cond', 'branch', 'chunk-group'])('a %s node gets no element class', (kind) => {
    expect(getsElementClass({ kind, name: 'div' }, () => true)).toBe(false);
  });

  test('a component instance gets one only when the component accepts class', () => {
    const accepts = (name: string) => name === 'Card';
    expect(getsElementClass({ kind: 'component', name: 'Card' }, accepts)).toBe(true);
    expect(getsElementClass({ kind: 'component', name: 'Badge' }, accepts)).toBe(false);
  });

  test('a classless meta has no element chip, a classless div has a pending one', () => {
    expect(elementChipFor({ kind: 'element', name: 'meta' }, [], noComponent)).toEqual({ kind: 'none' });
    expect(elementChipFor({ kind: 'element', name: 'div' }, [], noComponent)).toEqual({ kind: 'pending' });
    expect(elementChipFor({ kind: 'element', name: 'div' }, ['card'], noComponent)).toEqual({ kind: 'pending' });
    expect(elementChipFor({ kind: 'component', name: 'Card' }, [], noComponent)).toEqual({ kind: 'classless-component', componentName: 'Card' });
    expect(elementChipFor(undefined, [], noComponent)).toEqual({ kind: 'none' });
  });
});

describe('inserting mints the element class in the same model', () => {
  const existing = page([el('a', 'div', [], 'ace-k3f9q28b card')]);

  test('insertNode gives a box element exactly one element class', () => {
    const { model, nodeId } = insertNode(existing, el('n', 'section'), null);
    const name = oneElementClass(model, nodeId);
    expect(name).not.toBe('ace-k3f9q28b');
    expect(classesOn(model, 'a')).toEqual(['ace-k3f9q28b', 'card']);
  });

  test('insertNode gives a non-box element or a non-element node no class', () => {
    expect(classesIn(insertNode(existing, el('m', 'meta', null), null).model.nodes)).toEqual(classesIn(existing.nodes));
    const blocks: Node[] = [
      { id: 's', kind: 'raw', name: 'style', props: {}, inner: '' },
      { id: 't', kind: 'text', value: 'Text' },
      { id: 'c', kind: 'comment', value: ' Comment ' },
      { id: 'x', kind: 'expr', value: '{/* code */}' },
      { id: 'd', kind: 'raw-line', value: '<!doctype html>' },
      { id: 'l', kind: 'map', head: '[].map((item) => (', children: [] },
    ];
    for (const block of blocks) {
      expect(classesIn(insertNode(existing, block, null).model.nodes)).toEqual(classesIn(existing.nodes));
    }
  });

  test('a nested inserted subtree mints one distinct class for every box element in it', () => {
    const tree = el('sec', 'section', [
      el('h', 'h2', [{ id: 'ht', kind: 'text', value: 'Heading' }]),
      el('list', 'ul', [el('i1', 'li'), el('i2', 'li')]),
      el('br', 'br', null),
      { id: 'note', kind: 'comment', value: ' note ' },
    ]);
    const { model } = insertNode(existing, tree, null);
    const minted = ['sec', 'h', 'list', 'i1', 'i2'].map((id) => oneElementClass(model, id));
    expect(new Set(minted).size).toBe(5);
    expect(minted).not.toContain('ace-k3f9q28b');
    expect(classesOn(model, 'br')).toEqual([]);
  });

  test('an inserted element that already carries an element class keeps it and gains no other', () => {
    const { model, nodeId } = insertNode(page([]), el('k', 'div', [], 'ace-k3f9q28b'), null);
    expect(classesOn(model, nodeId)).toEqual(['ace-k3f9q28b']);
  });

  test('insertComponent mints for a component that accepts class', () => {
    const { model, nodeId } = insertComponent(existing, { name: 'Card', target: null, importPaths: { relative: '../components/Card.astro' }, acceptsClass: true });
    oneElementClass(model, nodeId);
  });

  test('insertComponent mints nothing for a component that does not accept class', () => {
    const { model, nodeId } = insertComponent(existing, { name: 'Badge', target: null, importPaths: { relative: '../components/Badge.astro' }, slots: ['default'], slotText: true });
    expect(findNodeById(model.nodes, nodeId)).toBeTruthy();
    expect(classesIn(model.nodes)).toEqual(classesIn(existing.nodes));
  });

  test('insertAstroAsset mints for Image and Picture, which accept class', () => {
    for (const name of ['Image', 'Picture']) {
      const { model, nodeId } = insertAstroAsset(existing, { name, target: null });
      oneElementClass(model, nodeId);
    }
  });

  test('moving an element mints nothing', () => {
    const before = page([el('a', 'div'), el('b', 'section', [el('c', 'p')])]);
    const { model } = moveNode(before, 'a', { parentId: 'b', index: 0 }, []);
    expect(findNodeById(model.nodes, 'b')).toMatchObject({ children: [{ id: 'a' }, { id: 'c' }] });
    expect(classesIn(model.nodes).size).toBe(0);
  });
});

describe('changing what an element is', () => {
  const styled = page([el('e', 'div', [], 'ace-k3f9q28b card')]);
  const card = { name: 'Card', path: '/p/src/components/Card.astro', acceptsClass: true };
  const badge = { name: 'Badge', path: '/p/src/components/Badge.astro', acceptsClass: false };

  test('change tag keeps the element class', () => {
    const { model } = changeElementTag(styled, 'e', 'section');
    expect(findNodeById(model.nodes, 'e')).toMatchObject({ kind: 'element', name: 'section' });
    expect(classesOn(model, 'e')).toEqual(['ace-k3f9q28b', 'card']);
  });

  test('element to a component that accepts class keeps the class and raises nothing', () => {
    const result = changeNodeKind(styled, 'e', 'Card', [card], { importPath: '../components/Card.astro' });
    expect(findNodeById(result.model.nodes, 'e')).toMatchObject({ kind: 'component', name: 'Card' });
    expect(classesOn(result.model, 'e')).toEqual(['ace-k3f9q28b', 'card']);
    expect(result.toast).toBeUndefined();
  });

  test('element to a component that does not accept class drops the element class with a notice', () => {
    const result = changeNodeKind(styled, 'e', 'Badge', [badge], { importPath: '../components/Badge.astro' });
    expect(findNodeById(result.model.nodes, 'e')).toMatchObject({ kind: 'component', name: 'Badge' });
    expect(classesOn(result.model, 'e')).toEqual(['card']);
    expect(result.toast?.kind).toBe('info');
    expect(result.toast?.msg).toContain('ace-k3f9q28b');
  });

  test('element to Image keeps the class, since Image accepts class', () => {
    const { model } = changeNodeKind(styled, 'e', 'Image', []);
    expect(classesOn(model, 'e')).toEqual(['ace-k3f9q28b', 'card']);
  });
});
