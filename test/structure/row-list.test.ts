// @vitest-environment node
import { describe, expect, test } from 'vitest';
import type { Node } from '../../engine/page/pageModel.ts';
import {
  firstSharedClass,
  slotDataFromInsertables,
  STRUCTURE_CHIP_MAX,
  STRUCTURE_INDENT_PX,
  structureRows,
  type StructureRowsInput,
} from '../../electron-renderer/features/structure/rowList.ts';

const empty = {
  slotData: new Map<string, readonly string[]>(),
  classesWithRules: new Set<string>(),
  siteHidden: new Set<string>(),
  canvasHidden: new Set<string>(),
};

function rows(nodes: Node[], extra: Partial<StructureRowsInput> = {}) {
  return structureRows({ nodes, ...empty, ...extra });
}

function el(id: string, name: string, children: Node[] = [], className?: string): Node {
  return {
    id,
    kind: 'element',
    name,
    props: className ? { class: { type: 'string', value: className } } : {},
    children,
  };
}

function comment(id: string, value: string): Node {
  return { id, kind: 'comment', value };
}

describe('structureRows', () => {
  test('paints the page model as an ordered list of drawn rows', () => {
    const tree = el('html', 'html', [el('head', 'head'), el('body', 'body', [el('title', 'h1', [], 'hero')])]);
    const drawn = rows([tree]);
    expect(drawn.map((row) => row.nodeId)).toEqual(['html', 'head', 'body']);
    expect(drawn[0]?.isRoot).toBe(true);
    expect(drawn[0]?.expandable).toBe(false);
    expect(drawn[0]?.collapsed).toBe(false);
    expect(drawn[0]?.indentPx).toBe(0);
    expect(drawn[1]?.depth).toBe(1);
    expect(drawn[1]?.indentPx).toBe(STRUCTURE_INDENT_PX);
    expect(drawn[2]?.hasKids).toBe(true);
    expect(drawn[2]?.collapsed).toBe(true);
    expect(drawn.some((row) => row.nodeId === 'title')).toBe(false);
  });

  test('an element row has a tag chip and no type icon, and skips the element class', () => {
    const node = el('hero', 'h1', [], 'ace-8oo2erj1 hero');
    const [row] = rows([node]);
    expect(row?.kind).toBe('element');
    expect(row?.icon).toBe('none');
    expect(row?.chip).toEqual({
      text: 'h1',
      title: 'h1',
      italic: false,
      tone: 'element',
      disabled: false,
    });
    expect(row?.label).toBe('.hero');
    expect(row?.label).not.toContain('ace-');
  });

  test('a component row has the cube and a purple name chip', () => {
    const node: Node = { id: 'btn', kind: 'component', name: 'Button', props: {}, children: [] };
    const [row] = rows([node]);
    expect(row?.kind).toBe('component');
    expect(row?.icon).toBe('cube');
    expect(row?.chip).toEqual({
      text: 'Button',
      title: 'Button',
      italic: false,
      tone: 'component',
      disabled: false,
    });
  });

  test('text, comments, raw code, loops, conditions, branches, assets, pseudos, and the layout header keep fixed icons', () => {
    const layout: Node = { id: 'layout', kind: 'component', name: 'Base', props: {}, children: [] };
    const drawn = rows([
      { id: 't', kind: 'text', value: 'Hello' },
      { id: 'c', kind: 'comment', value: 'note' },
      { id: 'r', kind: 'raw', name: 'style' },
      { id: 'm', kind: 'map', head: 'items.map((item) => (', children: [] },
      { id: 'if', kind: 'cond', op: '&&', test: 'ok', children: [] },
      { id: 'e', kind: 'branch', name: 'else', children: [] },
      { id: 'img', kind: 'component', name: 'Image', astroAsset: true, props: {}, children: [] },
      layout,
    ]);
    const byId = new Map(drawn.map((row) => [row.nodeId, row]));
    expect(byId.get('t')?.icon).toBe('text');
    expect(byId.get('c')?.icon).toBe('comment');
    expect(byId.get('r')?.icon).toBe('code');
    expect(byId.get('m')?.icon).toBe('repeat');
    expect(byId.get('if')?.icon).toBe('branch');
    expect(byId.get('e')?.icon).toBe('corner');
    expect(byId.get('img')?.icon).toBe('image');
    expect(byId.get('layout')?.icon).toBe('layout');
    expect(byId.get('layout')?.chip).toBeNull();
  });

  test('a comment directly above an element is the row label', () => {
    const drawn = rows([comment('n', ' Hero band '), el('hero', 'section', [], 'wrap')]);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]?.nodeId).toBe('hero');
    expect(drawn[0]?.label).toBe('Hero band');
    expect(drawn[0]?.chip?.text).toBe('section');
  });

  test('without a label, the row uses the first shared class and skips id and the element class', () => {
    const node: Node = {
      id: 'hero',
      kind: 'element',
      name: 'div',
      props: {
        class: { type: 'string', value: 'ace-8oo2erj1 card' },
        id: { type: 'string', value: 'main' },
      },
      children: [],
    };
    const [row] = rows([node]);
    expect(row?.chip?.text).toBe('div');
    expect(row?.label).toBe('.card');
    expect(row?.label).not.toBe('main');
    expect(row?.label).not.toContain('ace-');
  });

  test('a chip cuts off after 14 characters and a dynamic tag falls back to TAG', () => {
    const long: Node = { id: 'x', kind: 'element', name: 'custom-element-name', props: {}, children: [] };
    const dyn: Node = {
      id: 'd',
      kind: 'component',
      name: 'Tag',
      dynamicTag: true,
      props: {},
      children: [],
    };
    const [longRow, dynRow] = rows([long, dyn]);
    expect(STRUCTURE_CHIP_MAX).toBe(14);
    expect(longRow?.chip?.title).toBe('custom-element-name');
    expect(longRow?.chip?.text).toBe('custom-element');
    expect(longRow?.chip?.text.length).toBe(14);
    expect(dynRow?.chip).toEqual({
      text: 'TAG',
      title: 'TAG',
      italic: true,
      tone: 'element',
      disabled: true,
    });
    const known = rows([dyn], { liveTagsById: new Map([['d', 'article']]) });
    expect(known[0]?.chip).toEqual({
      text: 'article',
      title: 'article',
      italic: false,
      tone: 'element',
      disabled: false,
    });
  });

  test('pseudo layers stay rows of their parent, before and after the model children', () => {
    const section = el('section', 'section', [el('title', 'h1')]);
    const drawn = rows([section], {
      beforeIds: new Set(['section']),
      afterIds: new Set(['section']),
    });
    expect(drawn.map((row) => `${row.kind}:${row.label || row.chip?.text}`)).toEqual([
      'element:section',
      'pseudo:::before',
      'element:h1',
      'pseudo:::after',
    ]);
    expect(drawn[1]?.parentKey).toBe('section');
    expect(drawn[1]?.pseudo).toBe('before');
    expect(drawn.at(-1)?.pseudo).toBe('after');
  });

  test('hidden state and classes with rules are taken as inputs on each row', () => {
    const node = el('hero', 'div', [], 'hero');
    const [row] = rows([node], {
      siteHidden: new Set(['hero']),
      canvasHidden: new Set(['hero']),
      classesWithRules: new Set(['hero']),
    });
    expect(row?.siteHidden).toBe(true);
    expect(row?.canvasHidden).toBe(true);
    expect(row?.hasClassRules).toBe(true);
  });

  test('slot data lists declared slots in source order, including empty ones', () => {
    const child: Node = {
      id: 'copy',
      kind: 'element',
      name: 'p',
      props: { slot: { type: 'string', value: 'footer' } },
      children: [],
    };
    const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [child] };
    const drawn = rows([host], { slotData: new Map([['card', ['header', 'footer']]]) });
    expect(drawn.map((row) => `${row.kind}:${row.label || row.chip?.text}`)).toEqual([
      'component:Card',
      'slot-divider:header',
      'slot-divider:footer',
      'element:p',
    ]);
  });

  test('a tag in no family has a disabled chip, and a family tag does not', () => {
    const [html, img, heading] = rows([
      el('root', 'html'),
      el('pic', 'img'),
      el('title', 'h2'),
    ]);
    expect(html?.chip?.disabled).toBe(true);
    expect(img?.chip?.disabled).toBe(true);
    expect(heading?.chip?.disabled).toBe(false);
  });

  test('slotDataFromInsertables keys declared slots by instance id', () => {
    const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [] };
    const map = slotDataFromInsertables([host], [{ name: 'Card', slots: ['header', 'footer'] }]);
    expect([...map.get('card') ?? []]).toEqual(['header', 'footer']);
  });
});

describe('firstSharedClass', () => {
  test('skips the element class and prefers a live shared class when source has none', () => {
    const minted = el('a', 'div', [], 'ace-8oo2erj1');
    expect(firstSharedClass(minted, ['ace-8oo2erj1', 'card'])).toBe('card');
    expect(firstSharedClass(el('b', 'div', [], 'hero extra'), undefined)).toBe('hero');
  });
});
