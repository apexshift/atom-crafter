// @vitest-environment node
import { describe, expect, test } from 'vitest';
import type { Node } from '../../engine/page/pageModel.ts';
import { structureRows, type StructureRowsInput } from '../../electron-renderer/features/structure/rowList.ts';
import {
  currentRowKey,
  rangeNodeIds,
  rangeRowKeys,
  walkDrawnRows,
} from '../../electron-renderer/features/structure/rowWalk.ts';

const empty = {
  slotData: new Map<string, readonly string[]>(),
  classesWithRules: new Map(),
  siteHidden: new Set<string>(),
  canvasHidden: new Set<string>(),
};

function rows(nodes: Node[], extra: Partial<StructureRowsInput> = {}) {
  return structureRows({ nodes, ...empty, ...extra });
}

function el(id: string, name: string, children: Node[] = []): Node {
  return { id, kind: 'element', name, props: {}, children };
}

function step(
  nodes: Node[],
  from: string,
  action: Parameters<typeof walkDrawnRows>[2],
  extra: Partial<StructureRowsInput> = {},
) {
  const drawn = rows(nodes, extra);
  return walkDrawnRows(drawn, from, action);
}

describe('walkDrawnRows', () => {
  test('up and down move to the previous and next drawn row, Home and End to the ends', () => {
    const tree = el('html', 'html', [el('head', 'head'), el('body', 'body', [el('title', 'h1')])]);
    const drawn = rows([tree]);
    expect(drawn.map((row) => row.key)).toEqual(['html', 'head', 'body']);
    expect(walkDrawnRows(drawn, 'html', 'down')?.key).toBe('head');
    expect(walkDrawnRows(drawn, 'head', 'down')?.key).toBe('body');
    expect(walkDrawnRows(drawn, 'body', 'up')?.key).toBe('head');
    expect(walkDrawnRows(drawn, 'head', 'up')?.key).toBe('html');
    expect(walkDrawnRows(drawn, 'body', 'home')?.key).toBe('html');
    expect(walkDrawnRows(drawn, 'html', 'end')?.key).toBe('body');
    expect(walkDrawnRows(drawn, 'body', 'down')?.key).toBe('body');
  });

  test('right opens a collapsed row, then enters it; left closes an open row, then moves to its parent', () => {
    const tree = el('html', 'html', [el('head', 'head'), el('body', 'body', [el('title', 'h1')])]);
    const closed = step([tree], 'body', 'right');
    expect(closed).toEqual({ key: 'body', collapse: { nodeId: 'body', collapsed: false } });
    const open = rows([tree], { collapsed: new Map([['body', false]]) });
    expect(walkDrawnRows(open, 'body', 'right')?.key).toBe('title');
    expect(walkDrawnRows(open, 'body', 'left')).toEqual({
      key: 'body',
      collapse: { nodeId: 'body', collapsed: true },
    });
    expect(walkDrawnRows(open, 'title', 'left')?.key).toBe('body');
  });

  test('the walk includes slot lanes, component box rows, pseudo layers, and the layout header', () => {
    const copy: Node = { id: 'copy', kind: 'element', name: 'p', props: {}, children: [] };
    const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [copy] };
    const layout: Node = { id: 'layout', kind: 'component', name: 'Base', props: {}, children: [host] };
    const drawn = rows([layout], {
      slotData: new Map([
        ['layout', ['header', 'default']],
        ['card', ['header', 'default']],
      ]),
      collapsed: new Map([
        ['card', false],
      ]),
      beforeIds: new Set(['copy']),
      afterIds: new Set(['copy']),
      expandAll: true,
    });
    expect(drawn.map((row) => `${row.kind}:${row.key}`)).toEqual([
      'layout:layout',
      'slot:layout::slot::header',
      'slot:layout::slot::default',
      'component:card',
      'slot:card::slot::header',
      'slot:card::slot::default',
      'element:copy',
      'pseudo:copy::before',
      'pseudo:copy::after',
    ]);
    expect(walkDrawnRows(drawn, 'layout', 'down')?.key).toBe('layout::slot::header');
    expect(walkDrawnRows(drawn, 'layout::slot::header', 'down')?.key).toBe('layout::slot::default');
    expect(walkDrawnRows(drawn, 'card', 'right')?.key).toBe('card::slot::header');
    expect(walkDrawnRows(drawn, 'copy', 'down')?.key).toBe('copy::before');
    expect(walkDrawnRows(drawn, 'copy::before', 'down')?.key).toBe('copy::after');
    expect(walkDrawnRows(drawn, 'copy::after', 'left')?.key).toBe('copy');
  });

  test('currentRowKey prefers the element row over a slot that shares the host id', () => {
    const copy: Node = { id: 'copy', kind: 'element', name: 'p', props: {}, children: [] };
    const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [copy] };
    const drawn = rows([host], {
      slotData: new Map([['card', ['header', 'default']]]),
      expandAll: true,
      beforeIds: new Set(['copy']),
    });
    expect(currentRowKey(drawn, 'card', null)).toBe('card');
    expect(currentRowKey(drawn, 'copy', 'before')).toBe('copy::before');
    expect(currentRowKey(drawn, 'copy', null)).toBe('copy');
  });
});

describe('range selection over drawn rows', () => {
  test('shift range covers every drawn row from the anchor, including lanes', () => {
    const tree = el('html', 'html', [el('head', 'head'), el('body', 'body', [el('title', 'h1')])]);
    const drawn = rows([tree], { collapsed: new Map([['body', false]]) });
    expect(rangeRowKeys(drawn, 'html', 'title')).toEqual(['html', 'head', 'body', 'title']);
    expect(rangeRowKeys(drawn, 'title', 'head')).toEqual(['head', 'body', 'title']);
    expect(rangeNodeIds(drawn, 'html', 'title')).toEqual(['html', 'head', 'body', 'title']);
    expect(rangeNodeIds(drawn, 'head', 'html')).toEqual(['head', 'html']);
  });

  test('canvas range of elements skips slot lanes and puts the clicked node last', () => {
    const copy: Node = { id: 'copy', kind: 'element', name: 'p', props: {}, children: [] };
    const extra: Node = { id: 'extra', kind: 'element', name: 'span', props: {}, children: [] };
    const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [copy, extra] };
    const drawn = rows([host], {
      slotData: new Map([['card', ['header', 'default']]]),
      expandAll: true,
    });
    expect(drawn.some((row) => row.key === 'card::slot::default')).toBe(true);
    expect(rangeNodeIds(drawn, 'card', 'extra')).toEqual(['card', 'copy', 'extra']);
  });
});
