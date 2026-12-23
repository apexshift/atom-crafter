// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { serializePage } from '../../engine/astro/print.ts';
import { childrenOf, type Node } from '../../engine/page/node.ts';
import type { Insertable } from '../../engine/page/insertable.ts';
import {
  planStructureMove,
  structureMove,
  structureMoveCaps,
  structureMoveMany,
  STRUCTURE_MOVE_LABELS,
  STRUCTURE_MOVE_REASONS,
} from '../../engine/page/structureMove.ts';
import { page } from '../helpers/pageModel.ts';

function el(id: string, name: string, children: Node[] = [], slot?: string): Node {
  return {
    id,
    kind: 'element',
    name,
    props: slot ? { slot: { type: 'string', value: slot } } : {},
    children,
  };
}

function comp(id: string, name: string, children: Node[] = []): Node {
  return { id, kind: 'component', name, props: {}, children };
}

const INSERTABLES: Insertable[] = [
  { name: 'Card', slots: ['header', 'footer'] },
  { name: 'Section', slots: ['default', 'aside'] },
];

function idsOf(nodes: readonly Node[] | null | undefined): string[] {
  return (nodes ?? []).map((node) => node.id);
}

describe('structureMove', () => {
  test('⌘⇧↑ and ⌘⇧↓ move among siblings and stop at the first and last', () => {
    const model = page([el('body', 'body', [el('a', 'p'), el('b', 'p'), el('c', 'p')])]);
    const up = structureMove(model, 'b', 'up', []);
    expect(idsOf(childrenOf(up.model.nodes[0]))).toEqual(['b', 'a', 'c']);
    expect(up.model).not.toBe(model);
    expect(up.toast).toBeUndefined();
    const planned = planStructureMove(model, 'b', 'up', []);
    expect(planned.ok).toBe(true);
    if (planned.ok) expect(planned.label).toBe(STRUCTURE_MOVE_LABELS.up);

    const first = structureMove(model, 'a', 'up', []);
    expect(first.model).toBe(model);
    expect(first.toast).toBeUndefined();

    const down = structureMove(model, 'b', 'down', []);
    expect(idsOf(childrenOf(down.model.nodes[0]))).toEqual(['a', 'c', 'b']);

    const last = structureMove(model, 'c', 'down', []);
    expect(last.model).toBe(model);
    expect(last.toast).toBeUndefined();
  });

  test('⌘⇧← lifts the selection out of its parent, placing it where the parent sits', () => {
    const inner = el('p', 'p');
    const wrap = el('wrap', 'div', [el('keep', 'span'), inner]);
    const model = page([el('body', 'body', [wrap, el('after', 'section')])]);
    const result = structureMove(model, 'p', 'out', []);
    expect(result.model).not.toBe(model);
    expect(idsOf(childrenOf(result.model.nodes[0]))).toEqual(['p', 'wrap', 'after']);
    expect(idsOf(childrenOf(childrenOf(result.model.nodes[0])![1]))).toEqual(['keep']);
    expect(serializePage(result.model)).toMatch(/<p><\/p>\s*<div>/);
  });

  test('⌘⇧→ drops the selection into the previous sibling as its last child', () => {
    const model = page([el('body', 'body', [el('a', 'div'), el('b', 'p')])]);
    const result = structureMove(model, 'b', 'in', []);
    expect(idsOf(childrenOf(result.model.nodes[0]))).toEqual(['a']);
    expect(idsOf(childrenOf(childrenOf(result.model.nodes[0])![0]))).toEqual(['b']);
  });

  test('each move is one mutation of the page model', () => {
    const model = page([el('body', 'body', [el('a', 'p'), el('b', 'p')])]);
    const result = structureMove(model, 'b', 'up', []);
    expect(idsOf(childrenOf(result.model.nodes[0]))).toEqual(['b', 'a']);
    const undone = structureMove(result.model, 'b', 'down', []);
    expect(idsOf(childrenOf(undone.model.nodes[0]))).toEqual(['a', 'b']);
  });

  test('a move that nesting forbids does not change the page and names why', () => {
    const model = page([el('body', 'body', [el('h', 'h1'), el('d', 'div')])]);
    const intoHeading = structureMove(model, 'd', 'in', []);
    expect(intoHeading.model).toBe(model);
    expect(intoHeading.toast).toEqual({
      msg: 'This element cannot hold a Div.',
      kind: 'info',
    });

    const withImg = page([el('body', 'body', [el('pic', 'img'), el('d', 'div')])]);
    const intoImg = structureMove(withImg, 'd', 'in', []);
    expect(intoImg.model).toBe(withImg);
    expect(intoImg.toast?.msg).toBe(STRUCTURE_MOVE_REASONS.voidChild);

    const only = page([el('body', 'body', [el('only', 'p')])]);
    const noPrev = structureMove(only, 'only', 'in', []);
    expect(noPrev.model).toBe(only);
    expect(noPrev.toast?.msg).toBe(STRUCTURE_MOVE_REASONS.noPrevious);

    const rootPage = page([el('html', 'html')]);
    const root = structureMove(rootPage, 'html', 'out', []);
    expect(root.model).toBe(rootPage);
    expect(root.toast?.msg).toBe(STRUCTURE_MOVE_REASONS.noParent);
  });

  test('dropping into a component without a default slot is refused', () => {
    const model = page([el('body', 'body', [comp('card', 'Card'), el('p', 'p')])]);
    const result = structureMove(model, 'p', 'in', INSERTABLES);
    expect(result.model).toBe(model);
    expect(result.toast?.msg).toBe(STRUCTURE_MOVE_REASONS.noDefaultSlot);
  });

  test('dropping into a component with a default slot lands as its last default child', () => {
    const model = page([
      el('body', 'body', [
        comp('sec', 'Section', [el('kept', 'p')]),
        el('d', 'div'),
      ]),
    ]);
    const result = structureMove(model, 'd', 'in', INSERTABLES);
    expect(idsOf(childrenOf(result.model.nodes[0]))).toEqual(['sec']);
    expect(idsOf(childrenOf(childrenOf(result.model.nodes[0])![0]))).toEqual(['kept', 'd']);
  });

  test('a label comment travels with the row on a sibling move', () => {
    const note: Node = { id: 'n', kind: 'comment', value: ' Hero ' };
    const model = page([el('body', 'body', [el('a', 'p'), note, el('b', 'h1')])]);
    const result = structureMove(model, 'b', 'up', []);
    expect(childrenOf(result.model.nodes[0])!.map((node) => node.kind)).toEqual([
      'comment',
      'element',
      'element',
    ]);
    expect(idsOf(childrenOf(result.model.nodes[0]))).toEqual(['n', 'b', 'a']);
  });

  test('several siblings move as one group and non-siblings are disabled', () => {
    const model = page([el('body', 'body', [el('a', 'p'), el('b', 'p'), el('c', 'p')])]);
    const up = structureMoveMany(model, ['b', 'c'], 'up', []);
    expect(idsOf(childrenOf(up.model.nodes[0]))).toEqual(['b', 'c', 'a']);
    const nested = el('inner', 'span');
    const split = page([el('body', 'body', [el('h', 'h1', [nested]), el('p', 'p')])]);
    const caps = structureMoveCaps(split, ['h', 'inner'], []);
    expect(caps.up).toEqual({ disabled: true, tooltip: STRUCTURE_MOVE_REASONS.notSiblings });
  });

});
