import { describe, expect, test } from 'vitest';
import { branchIds, buildRowList, drawsIcon, guideEnd, moveFromKey, type NodeLine, type RowKey, type RowListInput, type StructureLine } from '../../electron-renderer/features/structure/rowList.ts';
import type { Node } from '../../engine/page/pageModel.ts';

const el = (id: string, name: string, children: Node[] = [], slot?: string): Node => ({
  id,
  kind: 'element',
  name,
  props: { class: { type: 'string', value: id }, ...(slot ? { slot: { type: 'string', value: slot } } : {}) },
  children,
});

const page = (): Node[] => [
  { id: 'note', kind: 'comment', value: ' Hero banner ' },
  el('hero', 'section', [el('title', 'h1', [{ id: 't', kind: 'text', value: 'Hi' }]), el('wrap', 'div', [el('copy', 'p')])]),
  {
    id: 'cond',
    kind: 'cond',
    op: '&&',
    test: 'open',
    children: [
      { id: 'then', kind: 'branch', name: 'then', children: [el('yes', 'span')] },
      { id: 'else', kind: 'branch', name: 'else', children: [el('no', 'em')] },
    ],
  },
  { id: 'card', kind: 'component', name: 'Card', props: {}, children: [el('media', 'img', [], 'media'), el('body', 'p')] },
  el('aside', 'aside', [el('list', 'ul', [el('item', 'li')])]),
];

const allOpen = new Map([
  ['hero', false],
  ['wrap', false],
  ['cond', false],
  ['else', false],
  ['card', false],
  ['list', true],
]);

const drawn = (lines: StructureLine[]) =>
  lines.flatMap((line) => {
    if (line.kind === 'gap') return [];
    if (line.kind === 'slot') return [`slot ${line.name}`];
    if (line.kind === 'frontmatter') return [`1 Frontmatter`];
    if (line.kind === 'pseudo') return [`${line.level} ::${line.pseudo}`];
    const name = [line.chip?.text, line.label].filter(Boolean).join(' ');
    const fold = { leaf: '', open: ' [-]', closed: ' [+]', root: ' [root]' }[line.fold];
    return [`${line.level} ${name}${line.note ? ' +note' : ''}${fold}`];
  });

const rows = () =>
  buildRowList({ nodes: page(), collapseOverrides: allOpen, beforeIds: new Set(['hero']), afterIds: new Set(), liveClassesById: null, currentLayoutName: null });

describe('the Structure row list', () => {
  test('matches the drawn tree: nesting, a collapsed row, a note, a cond/else, named slots and a pseudo row', () => {
    expect(drawn(rows())).toEqual([
      '1 Frontmatter',
      '1 section Hero banner +note [root]',
      '2 ::before',
      '2 h1 .title',
      '2 div .wrap [-]',
      '3 p .copy',
      '1 if open [root]',
      '2 span .yes',
      '2 else [-]',
      '3 em .no',
      '1 Card [root]',
      'slot media',
      '2 img .media',
      '2 p .body',
      '1 aside .aside [root]',
      '2 ul .list [+]',
    ]);
  });

  test('children of a collapsed row are not listed, and rows below a root start collapsed', () => {
    const lines = buildRowList({ nodes: page(), collapseOverrides: new Map() });
    expect(drawn(lines)).toEqual([
      '1 Frontmatter',
      '1 section Hero banner +note [root]',
      '2 h1 .title',
      '2 div .wrap [+]',
      '1 if open [root]',
      '2 span .yes',
      '2 else [+]',
      '1 Card [root]',
      'slot media',
      '2 img .media',
      '2 p .body',
      '1 aside .aside [root]',
      '2 ul .list [+]',
    ]);
  });

  test('a top-level row is a root: always open whatever the overrides say, so it has no collapse state', () => {
    const lines = buildRowList({ nodes: page(), collapseOverrides: new Map([['hero', true], ['aside', true]]) });
    expect(drawn(lines)).toContain('1 section Hero banner +note [root]');
    expect(drawn(lines)).toContain('2 div .wrap [+]');
    expect(drawn(lines)).toContain('2 ul .list [+]');
  });

  test('a top-level row with nothing under it is a leaf, not a root', () => {
    const lines = buildRowList({ nodes: [el('solo', 'hr')], collapseOverrides: new Map() });
    expect(drawn(lines)).toEqual(['1 Frontmatter', '1 hr .solo']);
  });

  test('gaps sit above each row, above a note rather than between it and its row, and after each list', () => {
    const lines = buildRowList({ nodes: [{ id: 'n', kind: 'comment', value: 'x' }, el('a', 'div'), el('b', 'div')], collapseOverrides: new Map() });
    const gaps = lines.flatMap((l) => (l.kind === 'gap' ? [l.target.index] : []));
    expect(gaps).toEqual([0, 2, 3]);
  });

  test('indent and level are their own fields and agree today', () => {
    for (const line of rows()) {
      if (line.kind === 'node' || line.kind === 'pseudo') expect(line.level).toBe(line.indent + 1);
    }
  });

  test('a then is never a row: a drop on the if goes into the then', () => {
    const cond = rows().find((l) => l.kind === 'node' && l.key.id === 'cond');
    expect(cond?.kind === 'node' && cond.dropInto).toEqual({ parentId: 'then', index: 2 });
  });
});

const ace = 'ace-k3f9q28b';

const rowOf = (nodes: Node[], id: string, extra: Partial<RowListInput> = {}): NodeLine => {
  const line = buildRowList({ nodes, collapseOverrides: new Map([['cond', false], ['else', false]]), ...extra }).find(
    (l): l is NodeLine => l.kind === 'node' && l.key.id === id,
  );
  if (!line) throw new Error(`no row for ${id}`);
  return line;
};

const tagged = (id: string, name: string, props: NonNullable<Extract<Node, { kind: 'element' }>['props']> = {}): Node => ({
  id,
  kind: 'element',
  name,
  props,
  children: [],
});

describe('row chips', () => {
  test('an element has a green tag chip and no icon, a component a purple name chip beside its icon', () => {
    const nodes: Node[] = [tagged('box', 'div'), { id: 'card', kind: 'component', name: 'Card', props: {}, children: [] }];
    const box = rowOf(nodes, 'box');
    const card = rowOf(nodes, 'card');
    expect(box.chip).toEqual({ tone: 'element', text: 'div', title: null, unknown: false });
    expect(drawsIcon(box)).toBe(false);
    expect(card.chip).toEqual({ tone: 'component', text: 'Card', title: null });
    expect(drawsIcon(card)).toBe(true);
  });

  test('text, comments, code, loops, conditions, branches, image assets and the layout keep their icon and have no chip', () => {
    const nodes: Node[] = [
      { id: 'layout', kind: 'component', name: 'Layout', props: {}, children: [] },
      { id: 'words', kind: 'text', value: 'Hello' },
      { id: 'remark', kind: 'comment', value: ' loose ' },
      { id: 'after-remark', kind: 'text', value: 'x' },
      { id: 'code', kind: 'expr', value: 'title' },
      { id: 'line', kind: 'raw-line', value: 'const a = 1' },
      { id: 'loop', kind: 'map', head: 'items.map((item) =>', children: [tagged('li', 'li')] },
      {
        id: 'cond',
        kind: 'cond',
        op: '?',
        test: 'open',
        children: [
          { id: 'then', kind: 'branch', name: 'then', children: [tagged('yes', 'span')] },
          { id: 'else', kind: 'branch', name: 'else', children: [tagged('no', 'em')] },
        ],
      },
      { id: 'pic', kind: 'component', name: 'Image', props: {}, astroAsset: true },
    ];
    const rows = ['layout', 'words', 'remark', 'code', 'line', 'loop', 'cond', 'else', 'pic'].map((id) => rowOf(nodes, id, { currentLayoutName: 'BaseLayout' }));
    for (const row of rows) {
      expect(row.chip, row.key.id).toBeNull();
      expect(drawsIcon(row), row.key.id).toBe(true);
    }
    expect(rows.map((r) => r.label)).toEqual(['Layout', 'Hello', 'loose', 'title', 'const a = 1', 'items.map', 'if open', 'else', 'Image']);
  });

  test('a tag longer than 14 characters is cut, with the whole tag as its title', () => {
    const nodes: Node[] = [
      tagged('long', 'my-custom-element-x'),
      tagged('fits', 'fourteen-chars'),
      { id: 'big', kind: 'component', name: 'VeryLongComponentName', props: {}, children: [] },
    ];
    expect(rowOf(nodes, 'long').chip).toEqual({ tone: 'element', text: 'my-custom-elem…', title: 'my-custom-element-x', unknown: false });
    expect(rowOf(nodes, 'fits').chip).toEqual({ tone: 'element', text: 'fourteen-chars', title: null, unknown: false });
    expect(rowOf(nodes, 'big').chip).toEqual({ tone: 'component', text: 'VeryLongCompon…', title: 'VeryLongComponentName' });
  });

  test('a dynamic <Tag> shows the tag the canvas rendered', () => {
    const nodes: Node[] = [{ id: 'dyn', kind: 'component', name: 'Tag', props: {}, children: [], dynamicTag: true }];
    const row = rowOf(nodes, 'dyn', { renderedTagsById: new Map([['dyn', 'h2']]) });
    expect(row.chip).toEqual({ tone: 'element', text: 'h2', title: null, unknown: false });
    expect(drawsIcon(row)).toBe(false);
  });

  test('a dynamic <Tag> the canvas has not rendered shows an unknown TAG', () => {
    const nodes: Node[] = [{ id: 'dyn', kind: 'component', name: 'Tag', props: {}, children: [], dynamicTag: true }];
    expect(rowOf(nodes, 'dyn').chip).toEqual({ tone: 'element', text: 'TAG', title: null, unknown: true });
    expect(rowOf(nodes, 'dyn', { renderedTagsById: new Map([['other', 'h2']]) }).chip).toEqual({ tone: 'element', text: 'TAG', title: null, unknown: true });
  });
});

describe('chip row labels', () => {
  test('the label is the first shared class, never the element class', () => {
    const nodes: Node[] = [
      tagged('both', 'section', { class: { type: 'string', value: `${ace} hero wide` } }),
      tagged('only-ace', 'section', { class: { type: 'string', value: ace } }),
      tagged('bare', 'section'),
      { id: 'card', kind: 'component', name: 'Card', props: { class: { type: 'string', value: `${ace} promo` } }, children: [] },
    ];
    expect(rowOf(nodes, 'both').label).toBe('.hero');
    expect(rowOf(nodes, 'only-ace').label).toBe('');
    expect(rowOf(nodes, 'bare').label).toBe('');
    expect(rowOf(nodes, 'card').label).toBe('.promo');
  });

  test('the note directly above a row is its label', () => {
    const nodes: Node[] = [
      { id: 'note', kind: 'comment', value: ' Hero   banner ' },
      tagged('hero', 'section', { class: { type: 'string', value: `${ace} hero` } }),
    ];
    const row = rowOf(nodes, 'hero');
    expect(row.label).toBe('Hero banner');
    expect(row.note?.id).toBe('note');
  });

  test('a class given as an expression takes the class the canvas reported, skipping the element class', () => {
    const nodes: Node[] = [
      tagged('listed', 'div', { 'class:list': { type: 'expr', value: `["${ace}", open && "is-open"]` } }),
      tagged('computed', 'div', { class: { type: 'expr', value: 'classes' } }),
    ];
    const liveClassesById = new Map([
      ['listed', [ace, 'promo']],
      ['computed', ['card', 'wide']],
    ]);
    expect(rowOf(nodes, 'listed', { liveClassesById }).label).toBe('.promo');
    expect(rowOf(nodes, 'computed', { liveClassesById }).label).toBe('.card');
    expect(rowOf(nodes, 'computed').label).toBe('');
  });

  test('a named slot with no note or class is labelled by its name', () => {
    const nodes: Node[] = [
      tagged('named', 'slot', { name: { type: 'string', value: 'media' } }),
      tagged('default', 'slot'),
    ];
    expect(rowOf(nodes, 'named').label).toBe('media');
    expect(rowOf(nodes, 'default').label).toBe('');
  });

  test('a plain class ignores what the canvas reported', () => {
    const nodes: Node[] = [tagged('plain', 'div', { class: { type: 'string', value: ace } })];
    expect(rowOf(nodes, 'plain', { liveClassesById: new Map([['plain', [ace, 'from-script']]]) }).label).toBe('');
  });
});

describe('keys over the row list', () => {
  const at = (id: string, pseudo: RowKey['pseudo'] = null): RowKey => ({ id, pseudo });
  const lines = rows();

  test('↓ and ↑ follow the drawn rows across levels', () => {
    expect(moveFromKey(lines, at('hero'), 'ArrowDown')).toEqual({ select: at('hero', 'before') });
    expect(moveFromKey(lines, at('hero', 'before'), 'ArrowDown')).toEqual({ select: at('title') });
    expect(moveFromKey(lines, at('copy'), 'ArrowDown')).toEqual({ select: at('cond') });
    expect(moveFromKey(lines, at('cond'), 'ArrowUp')).toEqual({ select: at('copy') });
    expect(moveFromKey(lines, at('media'), 'ArrowUp')).toEqual({ select: at('card') });
    expect(moveFromKey(lines, at('list'), 'ArrowDown')).toBeNull();
    expect(moveFromKey(lines, at('frontmatter'), 'ArrowUp')).toBeNull();
  });

  test('with no current row, ↓ takes the first and ↑ the last', () => {
    expect(moveFromKey(lines, null, 'ArrowDown')).toEqual({ select: at('frontmatter') });
    expect(moveFromKey(lines, null, 'ArrowUp')).toEqual({ select: at('list') });
    expect(moveFromKey(lines, null, 'ArrowLeft')).toBeNull();
  });

  test('Home and End jump to the first and last row', () => {
    expect(moveFromKey(lines, at('copy'), 'Home')).toEqual({ select: at('frontmatter') });
    expect(moveFromKey(lines, at('copy'), 'End')).toEqual({ select: at('list') });
  });

  test('→ opens a collapsed row, enters an open one or a root, and does nothing on a leaf', () => {
    expect(moveFromKey(lines, at('list'), 'ArrowRight')).toEqual({ expand: 'list' });
    expect(moveFromKey(lines, at('wrap'), 'ArrowRight')).toEqual({ select: at('copy') });
    expect(moveFromKey(lines, at('hero'), 'ArrowRight')).toEqual({ select: at('hero', 'before') });
    expect(moveFromKey(lines, at('card'), 'ArrowRight')).toEqual({ select: at('media') });
    expect(moveFromKey(lines, at('title'), 'ArrowRight')).toBeNull();
  });

  test('← closes an open row, otherwise goes to the parent row', () => {
    expect(moveFromKey(lines, at('wrap'), 'ArrowLeft')).toEqual({ collapse: 'wrap' });
    expect(moveFromKey(lines, at('copy'), 'ArrowLeft')).toEqual({ select: at('wrap') });
    expect(moveFromKey(lines, at('hero', 'before'), 'ArrowLeft')).toEqual({ select: at('hero') });
    expect(moveFromKey(lines, at('no'), 'ArrowLeft')).toEqual({ select: at('else') });
    expect(moveFromKey(lines, at('body'), 'ArrowLeft')).toEqual({ select: at('card') });
    expect(moveFromKey(lines, at('list'), 'ArrowLeft')).toEqual({ select: at('aside') });
  });

  test('← never closes a root, and there is no row above it to go to', () => {
    expect(moveFromKey(lines, at('hero'), 'ArrowLeft')).toBeNull();
    expect(moveFromKey(lines, at('aside'), 'ArrowLeft')).toBeNull();
  });

  test('letters do nothing', () => {
    expect(moveFromKey(lines, at('hero'), 'a')).toBeNull();
  });
});

describe('the branch a row expands or collapses at once', () => {
  const find = (nodes: Node[], id: string): Node | null => {
    for (const n of nodes) {
      if (n.id === id) return n;
      const found = 'children' in n && Array.isArray(n.children) ? find(n.children, id) : null;
      if (found) return found;
    }
    return null;
  };
  const nodeIn = (nodes: Node[], id: string): Node => {
    const found = find(nodes, id);
    if (!found) throw new Error(`no node ${id}`);
    return found;
  };
  const branch = (id: string) => new Set(branchIds(nodeIn(page(), id)));

  test('holds the row and every row inside it that has rows of its own', () => {
    expect(branch('hero')).toEqual(new Set(['hero', 'wrap']));
    expect(branch('aside')).toEqual(new Set(['aside', 'list']));
    expect(branch('card')).toEqual(new Set(['card']));
  });

  test('follows the drawn tree: the then is skipped, the else is a row', () => {
    expect(branch('cond')).toEqual(new Set(['cond', 'else']));
  });

  test('is empty for a leaf and for an element whose only children are its words', () => {
    expect(branch('copy')).toEqual(new Set());
    expect(branch('title')).toEqual(new Set());
  });

  test('collapsing a whole branch keeps a root open and closes everything under it', () => {
    const collapseOverrides = new Map(branchIds(nodeIn(page(), 'hero')).map((id) => [id, true]));
    const lines = buildRowList({ nodes: page(), collapseOverrides });
    expect(drawn(lines).slice(1, 4)).toEqual(['1 section Hero banner +note [root]', '2 h1 .title', '2 div .wrap [+]']);
  });
});

describe('the guide under a root', () => {
  const lines = rows();
  const reach = (id: string) => {
    const at = lines.findIndex((l) => l.kind === 'node' && l.key.id === id);
    const end = guideEnd(lines, at);
    return drawn(lines.slice(at + 1, end + 1));
  };

  test('runs from below the root to its last card, at any depth', () => {
    expect(reach('hero')).toEqual(['2 ::before', '2 h1 .title', '2 div .wrap [-]', '3 p .copy']);
    expect(reach('cond')).toEqual(['2 span .yes', '2 else [-]', '3 em .no']);
    expect(reach('card')).toEqual(['slot media', '2 img .media', '2 p .body']);
  });

  test('stops at that card, so the gaps after it sit outside', () => {
    const at = lines.findIndex((l) => l.kind === 'node' && l.key.id === 'hero');
    expect(lines[guideEnd(lines, at)]).toMatchObject({ kind: 'node', key: { id: 'copy' } });
  });

  test('is not drawn under a leaf or a row below the root', () => {
    expect(reach('title')).toEqual([]);
    expect(reach('wrap')).toEqual([]);
    const solo = buildRowList({ nodes: [el('solo', 'hr')], collapseOverrides: new Map() });
    expect(guideEnd(solo, 2)).toBe(2);
  });
});
