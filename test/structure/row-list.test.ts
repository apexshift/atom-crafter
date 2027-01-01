// @vitest-environment node
import { describe, expect, test } from 'vitest';
import type { Node } from '../../engine/page/pageModel.ts';
import {
  firstSharedClass,
  siteHiddenIdsOf,
  slotDataFromInsertables,
  STRUCTURE_CHIP_MAX,
  STRUCTURE_FIRST_INDENT_PX,
  STRUCTURE_HOST_MIN_PX,
  STRUCTURE_NEST_INDENT_PX,
  STRUCTURE_ROW_MIN_PX,
  STRUCTURE_SLOT_MIN_PX,
  stripeTooltip,
  structureRows,
  type ClassRuleIndex,
  type ClassRuleInfo,
  type StructureRowsInput,
} from '../../electron-renderer/features/structure/rowList.ts';

const empty = {
  slotData: new Map<string, readonly string[]>(),
  classesWithRules: new Map<string, ClassRuleInfo>(),
  siteHidden: new Set<string>(),
  canvasHidden: new Set<string>(),
};

function rules(
  names: readonly string[],
  extra: { propertyCount?: number; breakpoints?: readonly string[]; states?: readonly string[] } = {},
): ClassRuleIndex {
  return new Map(
    names.map((name) => [
      name,
      {
        propertyCount: extra.propertyCount ?? 1,
        breakpoints: extra.breakpoints ?? [],
        states: extra.states ?? [],
      },
    ]),
  );
}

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
    expect(drawn[1]?.indentPx).toBe(STRUCTURE_FIRST_INDENT_PX);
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
      classesWithRules: rules(['hero']),
    });
    expect(row?.siteHidden).toBe(true);
    expect(row?.canvasHidden).toBe(true);
    expect(row?.stripe.kind).toBe('shared');
  });

  test('the stripe is green, blue, split, amber, or none from the class-rule index and inline style', () => {
    const ace = 'ace-8oo2erj1';
    const index = rules([ace, 'hero'], { propertyCount: 6, breakpoints: ['desktop', 'mobile'], states: [':hover'] });
    const none = el('plain', 'div');
    const element = el('own', 'div', [], ace);
    const shared = el('from-shared', 'div', [], 'hero');
    const both = el('mixed', 'div', [], `${ace} hero`);
    const inline: Node = {
      id: 'inline',
      kind: 'element',
      name: 'div',
      props: {
        class: { type: 'string', value: `${ace} hero` },
        style: { type: 'string', value: 'color: red' },
      },
      children: [],
    };
    const drawn = rows([none, element, shared, both, inline], { classesWithRules: index });
    const byId = new Map(drawn.map((row) => [row.nodeId, row]));
    expect(byId.get('plain')?.stripe.kind).toBe('none');
    expect(byId.get('own')?.stripe).toMatchObject({
      kind: 'element',
      propertyCount: 6,
      breakpoints: ['desktop', 'mobile'],
      states: [':hover'],
      sharedClasses: [],
    });
    expect(byId.get('from-shared')?.stripe).toMatchObject({
      kind: 'shared',
      sharedClasses: ['hero'],
    });
    expect(byId.get('mixed')?.stripe).toMatchObject({
      kind: 'both',
      sharedClasses: ['hero'],
    });
    expect(byId.get('inline')?.stripe.kind).toBe('inline');
    expect(stripeTooltip(byId.get('own')!.stripe)).toBe(
      'Element class: 6 properties (desktop, mobile, :hover)',
    );
    expect(stripeTooltip(byId.get('from-shared')!.stripe)).toBe('Shared: .hero · 6 properties (desktop, mobile, :hover)');
    expect(stripeTooltip(byId.get('mixed')!.stripe)).toBe(
      'Element class: 6 properties (desktop, mobile, :hover) · Shared: .hero',
    );
    expect(stripeTooltip(byId.get('inline')!.stripe)).toBe('Inline style overrides the Style panel');
  });

  test('tag rules are absent from the index, so they do not stripe a row', () => {
    const node = el('title', 'h1');
    const [row] = rows([node], { classesWithRules: rules([]) });
    expect(row?.stripe.kind).toBe('none');
  });

  test('the stripe ignores the editing breakpoint because the row list does not take one', () => {
    const node = el('hero', 'div', [], 'hero');
    const index = rules(['hero'], { breakpoints: ['mobile'] });
    const first = rows([node], { classesWithRules: index });
    const second = rows([node], { classesWithRules: index });
    expect(first[0]?.stripe).toEqual(second[0]?.stripe);
    expect(first[0]?.stripe.breakpoints).toEqual(['mobile']);
  });

  test('site-hidden and canvas-hidden are independent flags on the drawn rows', () => {
    const site = el('site', 'p');
    const canvas = el('canvas', 'p');
    const both = el('both', 'p');
    const drawn = rows([site, canvas, both], {
      siteHidden: new Set(['site', 'both']),
      canvasHidden: new Set(['canvas', 'both']),
    });
    const byId = new Map(drawn.map((row) => [row.nodeId, row]));
    expect(byId.get('site')).toMatchObject({ siteHidden: true, canvasHidden: false });
    expect(byId.get('canvas')).toMatchObject({ siteHidden: false, canvasHidden: true });
    expect(byId.get('both')).toMatchObject({ siteHidden: true, canvasHidden: true });
  });

  test('siteHiddenIdsOf reads a bare hidden prop and skips other nodes', () => {
    const hidden: Node = {
      id: 'gone',
      kind: 'element',
      name: 'p',
      props: { hidden: { type: 'bare' } },
      children: [],
    };
    const shown = el('stay', 'p');
    const text: Node = { id: 't', kind: 'text', value: 'hi' };
    expect([...siteHiddenIdsOf([hidden, shown, text])]).toEqual(['gone']);
  });

  test('a layout is a boxed host and a component with two slots lists them in source order', () => {
    const child: Node = {
      id: 'copy',
      kind: 'element',
      name: 'p',
      props: { slot: { type: 'string', value: 'footer' } },
      children: [],
    };
    const host: Node = {
      id: 'card',
      kind: 'component',
      name: 'Card',
      props: { slot: { type: 'string', value: 'footer' } },
      children: [child],
    };
    const layout: Node = { id: 'layout', kind: 'component', name: 'Base', props: {}, children: [host] };
    const drawn = rows([layout], {
      slotData: new Map([
        ['layout', ['header', 'footer']],
        ['card', ['footer', 'header']],
      ]),
      collapsed: new Map([['card', false]]),
    });
    const layoutRow = drawn.find((row) => row.nodeId === 'layout');
    expect(layoutRow?.box).toBe('layout');
    expect(layoutRow?.kind).toBe('layout');
    expect(drawn.filter((row) => row.parentKey === 'layout').map((row) => `${row.kind}:${row.label}`)).toEqual([
      'slot:header',
      'slot:footer',
    ]);
    expect(drawn.find((row) => row.key === 'layout::slot::header')?.hint).toBe('empty');
    expect(drawn.find((row) => row.key === 'layout::slot::footer')?.hint).toBe('1');
    const card = drawn.find((row) => row.nodeId === 'card' && row.kind === 'component');
    expect(card?.box).toBe('component');
    expect(card?.expandable).toBe(true);
    expect(drawn.filter((row) => row.parentKey === 'card').map((row) => `${row.kind}:${row.label}`)).toEqual([
      'slot:footer',
      'slot:header',
    ]);
  });

  test('children whose slot the host does not declare sit in an amber box', () => {
    const stray: Node = {
      id: 'stray',
      kind: 'element',
      name: 'p',
      props: { slot: { type: 'string', value: 'aside' } },
      children: [],
    };
    const extra: Node = {
      id: 'extra',
      kind: 'element',
      name: 'p',
      props: { slot: { type: 'string', value: 'sidebar' } },
      children: [],
    };
    const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [stray, extra] };
    const drawn = rows([host], { slotData: new Map([['card', ['header', 'footer']]]) });
    const amber = drawn.filter((row) => row.kind === 'undeclared');
    expect(amber.map((row) => `${row.label}:${row.hint}:${row.key}`)).toEqual([
      'aside:not in layout:card::slot::aside',
      'sidebar:not in layout:card::slot::sidebar',
    ]);
    expect(amber.every((row) => row.box === 'undeclared')).toBe(true);
    expect(drawn.find((row) => row.nodeId === 'stray')?.parentKey).toBe('card::slot::aside');
    expect(drawn.find((row) => row.nodeId === 'extra')?.parentKey).toBe('card::slot::sidebar');
  });

  test('a host with fewer than two slots has no slot boxes; a layout keeps its outer box', () => {
    const inner: Node = { id: 'copy', kind: 'element', name: 'p', props: {}, children: [] };
    const plain: Node = { id: 'btn', kind: 'component', name: 'Button', props: {}, children: [inner] };
    const layout: Node = { id: 'layout', kind: 'component', name: 'Base', props: {}, children: [plain] };
    const drawn = rows([layout], {
      slotData: new Map([
        ['layout', ['default']],
        ['btn', ['default']],
      ]),
      collapsed: new Map([['btn', false]]),
    });
    expect(drawn.find((row) => row.nodeId === 'layout')?.box).toBe('layout');
    expect(drawn.some((row) => row.kind === 'slot')).toBe(false);
    const button = drawn.find((row) => row.nodeId === 'btn');
    expect(button?.box).toBeNull();
    expect(button?.kind).toBe('component');
    expect(drawn.find((row) => row.nodeId === 'copy')?.parentKey).toBe('btn');
  });

  test('indent restarts inside a slot while aria level keeps climbing', () => {
    const copy: Node = { id: 'copy', kind: 'element', name: 'p', props: {}, children: [] };
    const inner: Node = { id: 'inner', kind: 'element', name: 'span', props: {}, children: [] };
    const wrap: Node = { id: 'wrap', kind: 'element', name: 'div', props: {}, children: [inner] };
    const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [copy, wrap] };
    const drawn = rows([host], {
      slotData: new Map([['card', ['header', 'default']]]),
      collapsed: new Map([['wrap', false]]),
    });
    const slot = drawn.find((row) => row.key === 'card::slot::default');
    const leaf = drawn.find((row) => row.nodeId === 'copy');
    const parent = drawn.find((row) => row.nodeId === 'wrap');
    const nested = drawn.find((row) => row.nodeId === 'inner');
    expect(slot?.indentPx).toBe(0);
    expect(leaf?.indentPx).toBe(0);
    expect(parent?.indentPx).toBe(STRUCTURE_FIRST_INDENT_PX);
    expect(nested?.indentPx).toBe(STRUCTURE_FIRST_INDENT_PX + STRUCTURE_NEST_INDENT_PX);
    expect(leaf?.ariaLevel).toBeGreaterThan(slot?.ariaLevel ?? 0);
    expect(leaf?.parentKey).toBe('card::slot::default');
    expect(parent?.parentKey).toBe('card::slot::default');
    expect(nested?.parentKey).toBe('wrap');
    expect(leaf?.slot).toBe('default');
  });

  test('a named slot element keeps its name as the row label', () => {
    const node: Node = {
      id: 'hole',
      kind: 'element',
      name: 'slot',
      props: { name: { type: 'string', value: 'header' } },
      children: [],
    };
    const [row] = rows([node]);
    expect(row?.label).toBe('header');
    expect(row?.chip?.text).toBe('slot');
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

  test('row, slot, and host boxes have the widths the panel paints', () => {
    expect(STRUCTURE_FIRST_INDENT_PX).toBe(22);
    expect(STRUCTURE_NEST_INDENT_PX).toBe(9);
    expect(STRUCTURE_ROW_MIN_PX).toBe(180);
    expect(STRUCTURE_SLOT_MIN_PX).toBe(240);
    expect(STRUCTURE_HOST_MIN_PX).toBe(260);
  });

  test('slotDataFromInsertables keys declared slots by instance id', () => {
    const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [] };
    const map = slotDataFromInsertables([host], [{ name: 'Card', slots: ['header', 'footer'] }]);
    expect([...map.get('card') ?? []]).toEqual(['header', 'footer']);
  });

  test('search matches labels, tags, and the element class', () => {
    const ace = 'ace-8oo2erj1';
    const tree = el('html', 'html', [
      comment('n1', 'Banner'),
      el('title', 'h1', [], `${ace} hero`),
    ]);
    const byLabel = rows([tree], { query: 'banner' });
    expect(byLabel.find((row) => row.nodeId === 'title')?.searchHit).toBe('match');
    const byTag = rows([tree], { query: 'h1' });
    expect(byTag.find((row) => row.nodeId === 'title')?.searchHit).toBe('match');
    const byClass = rows([tree], { query: ace });
    expect(byClass.find((row) => row.nodeId === 'title')?.searchHit).toBe('match');
    expect(byClass.find((row) => row.nodeId === 'title')?.label).not.toContain('ace-');
  });

  test('matches are marked, ancestors are dimmed, and a collapsed parent of a match opens', () => {
    const tree = el('html', 'html', [
      el('head', 'head'),
      el('body', 'body', [el('title', 'h1', [], 'hero')]),
    ]);
    expect(rows([tree]).some((row) => row.nodeId === 'title')).toBe(false);
    const found = rows([tree], { query: 'hero' });
    expect(found.map((row) => `${row.nodeId}:${row.searchHit}`)).toEqual([
      'html:dim',
      'body:dim',
      'title:match',
    ]);
    expect(found.find((row) => row.nodeId === 'body')?.collapsed).toBe(false);
    expect(found.find((row) => row.nodeId === 'html')?.collapsed).toBe(false);
  });

  test('each filter keeps the matching kind and dims ancestors', () => {
    const ace = 'ace-8oo2erj1';
    const index = rules([ace, 'hero']);
    const inline: Node = {
      id: 'paint',
      kind: 'element',
      name: 'span',
      props: { style: { type: 'string', value: 'color: red' } },
      children: [],
    };
    const tree = el('html', 'html', [
      comment('n1', 'Hero'),
      el('title', 'h1', [], ace),
      { id: 'copy', kind: 'text', value: 'Hello' },
      { id: 'btn', kind: 'component', name: 'Button', props: {}, children: [] },
      el('hid', 'div'),
      el('ghost', 'div'),
      el('own', 'div', [], ace),
      el('from-shared', 'div', [], 'hero'),
      el('mixed', 'div', [], `${ace} hero`),
      inline,
    ]);
    const extra = {
      classesWithRules: index,
      siteHidden: new Set(['hid']),
      canvasHidden: new Set(['ghost']),
    };
    const ids = (filter: NonNullable<StructureRowsInput['filter']>) =>
      rows([tree], { ...extra, filter })
        .filter((row) => row.searchHit === 'match')
        .map((row) => row.nodeId);

    expect(ids('elements')).toEqual([
      'html',
      'title',
      'hid',
      'ghost',
      'own',
      'from-shared',
      'mixed',
      'paint',
    ]);
    expect(ids('components')).toEqual(['btn']);
    expect(ids('text')).toEqual(['copy']);
    expect(ids('hidden')).toEqual(['hid', 'ghost']);
    expect(ids('labelled')).toEqual(['title']);
    expect(ids('styled')).toEqual(['title', 'own', 'from-shared', 'mixed', 'paint']);
    expect(ids('styled-element')).toEqual(['title', 'own', 'mixed']);
    expect(ids('styled-shared')).toEqual(['from-shared', 'mixed']);
    expect(ids('styled-inline')).toEqual(['paint']);
    const hidden = rows([tree], { ...extra, filter: 'hidden' });
    expect(hidden.find((row) => row.nodeId === 'html')?.searchHit).toBe('dim');
    expect(hidden.some((row) => row.nodeId === 'copy')).toBe(false);
  });

  test('Hidden matches site hide and canvas hide, and not a row that is only CSS-hidden', () => {
    const node = el('hero', 'div', [], 'hero');
    const cssAtBreakpoint = rules(['hero'], { breakpoints: ['(max-width: 768px)'] });
    const site = rows([node], { siteHidden: new Set(['hero']), filter: 'hidden' });
    expect(site[0]?.searchHit).toBe('match');
    const canvas = rows([node], { canvasHidden: new Set(['hero']), filter: 'hidden' });
    expect(canvas[0]?.searchHit).toBe('match');
    const cssDrawn = rows([node], {
      classesWithRules: cssAtBreakpoint,
      cssHidden: new Set(['hero']),
    });
    expect(cssDrawn[0]?.cssHidden).toBe(true);
    expect(cssDrawn[0]?.searchHit).toBe(null);
    const cssOnly = rows([node], {
      classesWithRules: cssAtBreakpoint,
      cssHidden: new Set(['hero']),
      filter: 'hidden',
    });
    expect(cssOnly.some((row) => row.nodeId === 'hero' && row.searchHit === 'match')).toBe(false);
  });
});

describe('firstSharedClass', () => {
  test('skips the element class and prefers a live shared class when source has none', () => {
    const minted = el('a', 'div', [], 'ace-8oo2erj1');
    expect(firstSharedClass(minted, ['ace-8oo2erj1', 'card'])).toBe('card');
    expect(firstSharedClass(el('b', 'div', [], 'hero extra'), undefined)).toBe('hero');
  });
});
