// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { serializePage } from '../../engine/astro/print.ts';
import { childrenOf, propsOf, type Node } from '../../engine/page/node.ts';
import {
  insertStructureDiv,
  planStructureInsert,
  STRUCTURE_DIV_ITEM,
  STRUCTURE_INSERT_REASONS,
} from '../../engine/page/structureInsert.ts';
import type { Insertable } from '../../engine/page/insertable.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { page } from '../helpers/pageModel.ts';

const MINTED = 'ace-8oo2erj1';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

function draws(text: string): () => number {
  const values = [...text].map((ch) => (ALPHABET.indexOf(ch) + 0.5) / ALPHABET.length);
  return () => {
    const value = values.shift();
    if (value === undefined) throw new Error('random was drawn more times than seeded');
    return value;
  };
}

function el(id: string, name: string, children: Node[] = [], slot?: string): Node {
  return {
    id,
    kind: 'element',
    name,
    props: slot ? { slot: { type: 'string', value: slot } } : {},
    children,
  };
}

function comp(
  id: string,
  name: string,
  children: Node[] = [],
): Node {
  return { id, kind: 'component', name, props: {}, children };
}

const INSERTABLES: Insertable[] = [
  { name: 'Card', slots: ['header', 'footer'] },
  { name: 'Section', slots: ['default', 'background'] },
  { name: 'Img', slots: [] },
  { name: 'Base', slots: ['header', 'footer'] },
  { name: 'Shell', slots: ['default'] },
];

function insert(
  model: ReturnType<typeof page>,
  anchor: Parameters<typeof insertStructureDiv>[0]['anchor'],
  where: 'child' | 'after',
  id = 'new',
) {
  return insertStructureDiv({
    model,
    anchor,
    where,
    insertables: INSERTABLES,
    id,
    random: draws('8oo2er'),
  });
}

function classWords(node: Node | null | undefined): string[] {
  const prop = node && 'props' in node ? propsOf(node)?.['class'] : undefined;
  return prop?.type === 'string' ? prop.value.split(/\s+/).filter(Boolean) : [];
}

function slotOf(node: Node | null | undefined): string | undefined {
  const prop = node && 'props' in node ? propsOf(node)?.['slot'] : undefined;
  return prop?.type === 'string' ? String(prop.value) : undefined;
}

describe('insertStructureDiv', () => {
  test('Add child inserts a Div as the last child, with its element class and no label', () => {
    const model = page([el('body', 'body', [el('h', 'h1'), el('p', 'p')])]);
    const result = insert(model, { type: 'node', nodeId: 'body' }, 'child');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const kids = childrenOf(result.mutation.model.nodes[0]) ?? [];
    expect(kids.map((node) => node.id)).toEqual(['h', 'p', 'new']);
    const added = kids[2];
    expect(added?.kind).toBe('element');
    expect(added && 'name' in added ? added.name : null).toBe('div');
    expect(childrenOf(added!)).toEqual([]);
    expect(classWords(added)).toEqual([MINTED]);
    expect(isElementClass(classWords(added)[0] ?? '')).toBe(true);
    expect(serializePage(result.mutation.model)).not.toContain('{/*');
    expect(serializePage(result.mutation.model)).not.toContain('<!--');
    expect(serializePage(result.mutation.model)).toMatch(/<div class="ace-8oo2erj1"><\/div>/);
    expect(result.mutation.notice).toBeNull();
  });

  test('Insert after places a Div straight after the row', () => {
    const model = page([el('body', 'body', [el('h', 'h1'), el('p', 'p')])]);
    const result = insert(model, { type: 'node', nodeId: 'h' }, 'after');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((childrenOf(result.mutation.model.nodes[0]) ?? []).map((node) => node.id)).toEqual([
      'h',
      'new',
      'p',
    ]);
  });

  test('Add child on a slot row places the element in that slot and sets slot', () => {
    const model = page([
      comp('card', 'Card', [el('title', 'h2', [], 'header'), el('copy', 'p', [], 'footer')]),
    ]);
    const result = insert(model, { type: 'slot', hostId: 'card', slot: 'header' }, 'child');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const kids = childrenOf(result.mutation.model.nodes[0]) ?? [];
    expect(kids.map((node) => node.id)).toEqual(['title', 'new', 'copy']);
    expect(slotOf(kids[1])).toBe('header');
    expect(serializePage(result.mutation.model)).toMatch(/slot="header"/);
  });

  test('Add child on a host with a default slot uses that slot and is last among default children', () => {
    const model = page([
      comp('sec', 'Section', [el('copy', 'p'), el('bg', 'div', [], 'background')]),
    ]);
    const result = insert(model, { type: 'node', nodeId: 'sec' }, 'child');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const kids = childrenOf(result.mutation.model.nodes[0]) ?? [];
    expect(kids.map((node) => node.id)).toEqual(['copy', 'new', 'bg']);
    expect(slotOf(kids[1])).toBeUndefined();
  });

  test('Insert after inside a slot keeps that slot', () => {
    const model = page([
      comp('card', 'Card', [el('title', 'h2', [], 'header'), el('copy', 'p', [], 'footer')]),
    ]);
    const result = insert(model, { type: 'node', nodeId: 'title' }, 'after');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const kids = childrenOf(result.mutation.model.nodes[0]) ?? [];
    expect(kids.map((node) => node.id)).toEqual(['title', 'new', 'copy']);
    expect(slotOf(kids[1])).toBe('header');
  });

  test('a void parent, a text-only parent, a component with no default slot, and a parent that cannot hold a Div are refused', () => {
    expect(insert(page([el('pic', 'img', [])]), { type: 'node', nodeId: 'pic' }, 'child')).toEqual({
      ok: false,
      reason: STRUCTURE_INSERT_REASONS.voidChild,
    });
    expect(insert(page([el('h', 'h1', [])]), { type: 'node', nodeId: 'h' }, 'child')).toEqual({
      ok: false,
      reason: STRUCTURE_INSERT_REASONS.cannotHold,
    });
    expect(insert(page([comp('img', 'Img')]), { type: 'node', nodeId: 'img' }, 'child')).toEqual({
      ok: false,
      reason: STRUCTURE_INSERT_REASONS.noDefaultSlot,
    });
    expect(
      insert(page([comp('card', 'Card')]), { type: 'node', nodeId: 'card' }, 'child'),
    ).toEqual({
      ok: false,
      reason: STRUCTURE_INSERT_REASONS.noDefaultSlot,
    });
    expect(
      insert(
        page([{ id: 'layout', kind: 'component', name: 'Base', props: {}, children: [] }]),
        { type: 'node', nodeId: 'layout' },
        'child',
      ),
    ).toEqual({
      ok: false,
      reason: STRUCTURE_INSERT_REASONS.noDefaultSlot,
    });
    expect(
      insert(page([el('p', 'p', [el('s', 'span')])]), { type: 'node', nodeId: 's' }, 'after'),
    ).toEqual({
      ok: false,
      reason: STRUCTURE_INSERT_REASONS.parentCannotHold,
    });
    expect(
      planStructureInsert(
        page([comp('card', 'Card')]),
        { type: 'slot', hostId: 'card', slot: 'header' },
        'after',
        STRUCTURE_DIV_ITEM,
        INSERTABLES,
      ),
    ).toEqual({
      ok: false,
      reason: STRUCTURE_INSERT_REASONS.notOnSlot,
    });
  });

  test('Add child on a slot still works when the host has no default slot', () => {
    const result = insert(page([comp('card', 'Card')]), { type: 'slot', hostId: 'card', slot: 'footer' }, 'child');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(slotOf(childrenOf(result.mutation.model.nodes[0])?.[0])).toBe('footer');
  });

  test('Add child on a heading still plans a span', () => {
    const plan = planStructureInsert(
      page([el('h', 'h1')]),
      { type: 'node', nodeId: 'h' },
      'child',
      { type: 'element', tag: 'span' },
      INSERTABLES,
    );
    expect(plan).toEqual({ ok: true, target: { parentId: 'h', index: 0 } });
  });
});
