import { describe, expect, test } from 'vitest';
import { buildRowList, moveFromKey, type RowKey, type StructureLine } from '../../electron-renderer/features/structure/rowList.ts';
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
  el('aside', 'aside', [el('hidden-kid', 'span')]),
];

const allOpen = new Map([
  ['hero', false],
  ['wrap', false],
  ['cond', false],
  ['else', false],
  ['card', false],
  ['aside', true],
]);

const drawn = (lines: StructureLine[]) =>
  lines.flatMap((line) => {
    if (line.kind === 'gap') return [];
    if (line.kind === 'slot') return [`slot ${line.name}`];
    if (line.kind === 'frontmatter') return [`1 Frontmatter`];
    if (line.kind === 'pseudo') return [`${line.level} ::${line.pseudo}`];
    return [`${line.level} ${line.label}${line.note ? ' +note' : ''}${line.expandable ? (line.collapsed ? ' [+]' : ' [-]') : ''}`];
  });

const rows = () =>
  buildRowList({ nodes: page(), collapseOverrides: allOpen, beforeIds: new Set(['hero']), afterIds: new Set(), liveClassesById: null, currentLayoutName: null });

describe('the Structure row list', () => {
  test('matches the drawn tree: nesting, a collapsed row, a note, a cond/else, named slots and a pseudo row', () => {
    expect(drawn(rows())).toEqual([
      '1 Frontmatter',
      '1 hero +note [-]',
      '2 ::before',
      '2 title',
      '2 wrap [-]',
      '3 copy',
      '1 if open [-]',
      '2 yes',
      '2 else [-]',
      '3 no',
      '1 Card [-]',
      'slot media',
      '2 media',
      '2 body',
      '1 aside [+]',
    ]);
  });

  test('children of a collapsed row are not listed, and rows start collapsed', () => {
    const lines = buildRowList({ nodes: page(), collapseOverrides: new Map() });
    expect(drawn(lines)).toEqual(['1 Frontmatter', '1 hero +note [+]', '1 if open [+]', '1 Card [+]', '1 aside [+]']);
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

describe('keys over the row list', () => {
  const at = (id: string, pseudo: RowKey['pseudo'] = null): RowKey => ({ id, pseudo });
  const lines = rows();

  test('↓ and ↑ follow the drawn rows across levels', () => {
    expect(moveFromKey(lines, at('hero'), 'ArrowDown')).toEqual({ select: at('hero', 'before') });
    expect(moveFromKey(lines, at('hero', 'before'), 'ArrowDown')).toEqual({ select: at('title') });
    expect(moveFromKey(lines, at('copy'), 'ArrowDown')).toEqual({ select: at('cond') });
    expect(moveFromKey(lines, at('cond'), 'ArrowUp')).toEqual({ select: at('copy') });
    expect(moveFromKey(lines, at('media'), 'ArrowUp')).toEqual({ select: at('card') });
    expect(moveFromKey(lines, at('aside'), 'ArrowDown')).toBeNull();
    expect(moveFromKey(lines, at('frontmatter'), 'ArrowUp')).toBeNull();
  });

  test('with no current row, ↓ takes the first and ↑ the last', () => {
    expect(moveFromKey(lines, null, 'ArrowDown')).toEqual({ select: at('frontmatter') });
    expect(moveFromKey(lines, null, 'ArrowUp')).toEqual({ select: at('aside') });
    expect(moveFromKey(lines, null, 'ArrowLeft')).toBeNull();
  });

  test('Home and End jump to the first and last row', () => {
    expect(moveFromKey(lines, at('copy'), 'Home')).toEqual({ select: at('frontmatter') });
    expect(moveFromKey(lines, at('copy'), 'End')).toEqual({ select: at('aside') });
  });

  test('→ opens a collapsed row, enters an open one, and does nothing on a leaf', () => {
    expect(moveFromKey(lines, at('aside'), 'ArrowRight')).toEqual({ expand: 'aside' });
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
    expect(moveFromKey(lines, at('aside'), 'ArrowLeft')).toBeNull();
  });

  test('letters do nothing', () => {
    expect(moveFromKey(lines, at('hero'), 'a')).toBeNull();
  });
});
