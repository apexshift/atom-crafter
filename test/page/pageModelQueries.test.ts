// Tests for src/page/pageModelQueries.ts — pure tree-query functions.
// No DOM, no React, no IPC: just synthetic node fixtures.

import { describe, expect, test } from 'vitest';
import {
  loopVarsAt,
  slotHostOf,
  openingSelection,
  holdsInlineText,
  nextSelectedIdAfterReload,
  describeNode,
} from '../../engine/page/pageModelQueries.js';
import type { Node, PageModel } from '../../engine/page/pageModel.js';
import { childrenOf, isParent, type ElementNode } from '../../engine/page/node';

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

let _id = 0;
function id(): string {
  return `n${++_id}`;
}

function el(name: string, children: Node[] = [], extra: Partial<ElementNode> = {}): Node {
  return { id: id(), kind: 'element', name, children, ...extra };
}

function component(name: string, children: Node[] = []): Node {
  return { id: id(), kind: 'component', name, children };
}

function mapNode(data: string, item: string, children: Node[], index = ''): Node {
  const indexPart = index ? `, ${index}` : '';
  return {
    id: id(),
    kind: 'map',
    head: `${data}.map((${item}${indexPart}) => (`,
    children,
  };
}

function condNode(test: string, children: Node[] = []): Node {
  return { id: id(), kind: 'cond', op: '&&', test, children };
}

function branchNode(children: Node[] = []): Node {
  return { id: id(), kind: 'branch', name: 'then', children };
}

function chunkGroup(children: Node[] = []): Node {
  return { id: id(), kind: 'chunk-group', name: 'group', chunkFile: 'group.astro', children };
}

function model(nodes: Node[]): PageModel {
  return { nodes, imports: [] };
}

// ---------------------------------------------------------------------------
// loopVarsAt
// ---------------------------------------------------------------------------

describe('loopVarsAt', () => {
  test('returns empty array when node has no enclosing map', () => {
    const target = el('p');
    const nodes = [el('div', [target])];
    expect(loopVarsAt(nodes, target.id)).toEqual([]);
  });

  test('returns item var from a single enclosing map', () => {
    const target = el('span');
    const map = mapNode('items', 'item', [target]);
    const nodes = [map];
    expect(loopVarsAt(nodes, target.id)).toEqual(['item']);
  });

  test('returns item and index vars when map declares both', () => {
    const target = el('span');
    const map = mapNode('items', 'item', [target], 'idx');
    expect(loopVarsAt([map], target.id)).toEqual(['item', 'idx']);
  });

  test('accumulates scope across nested maps', () => {
    const target = el('span');
    const inner = mapNode('row.cells', 'cell', [target], 'ci');
    const outer = mapNode('rows', 'row', [inner], 'ri');
    const vars = loopVarsAt([outer], target.id);
    expect(vars).toEqual(expect.arrayContaining(['row', 'ri', 'cell', 'ci']));
    expect(vars).toHaveLength(4);
  });

  test('deduplicate vars when same name appears at multiple levels', () => {
    const target = el('span');
    const inner = mapNode('a', 'item', [target]);
    const outer = mapNode('b', 'item', [inner]);
    const vars = loopVarsAt([outer], target.id);
    expect(vars).toEqual(['item']); // deduped via Set
  });

  test('returns empty array when id is not found', () => {
    const nodes = [el('div', [el('p')])];
    expect(loopVarsAt(nodes, 'nonexistent')).toEqual([]);
  });

  test('outer map var not in scope inside a nested map that re-declares it', () => {
    // The inner map re-declares 'item', so it shadows the outer 'item' below it.
    // Target is a sibling of the inner map — still at the outer level.
    const target = el('span');
    const inner = mapNode('a', 'inner', [el('b')]);
    const outer = mapNode('b', 'item', [inner, target]);
    const vars = loopVarsAt([outer], target.id);
    expect(vars).toContain('item');
    expect(vars).not.toContain('inner'); // inner scope didn't reach target
  });
});

// ---------------------------------------------------------------------------
// slotHostOf
// ---------------------------------------------------------------------------

describe('slotHostOf', () => {
  test('returns null when node is at the page root', () => {
    const target = el('p');
    expect(slotHostOf(model([target]), target.id)).toBeNull();
  });

  test('returns null when direct parent is a plain element', () => {
    const target = el('p');
    const parent = el('div', [target]);
    expect(slotHostOf(model([parent]), target.id)).toBeNull();
  });

  test('returns the component when target is a direct child of a component', () => {
    const target = el('p');
    const host = component('Card', [target]);
    const result = slotHostOf(model([host]), target.id);
    expect(result?.id).toBe(host.id);
  });

  test('looks past a map wrapper to find the component slot host', () => {
    const target = el('p');
    const map = mapNode('items', 'item', [target]);
    const host = component('List', [map]);
    const result = slotHostOf(model([host]), target.id);
    expect(result?.id).toBe(host.id);
  });

  test('looks past a cond wrapper', () => {
    const target = el('p');
    const cond = condNode('x > 0', [target]);
    const host = component('Card', [cond]);
    expect(slotHostOf(model([host]), target.id)?.id).toBe(host.id);
  });

  test('looks past a branch wrapper', () => {
    const target = el('p');
    const branch = branchNode([target]);
    const host = component('Card', [branch]);
    expect(slotHostOf(model([host]), target.id)?.id).toBe(host.id);
  });

  test('looks past a chunk-group wrapper', () => {
    const target = el('p');
    const chunk = chunkGroup([target]);
    const host = component('Card', [chunk]);
    expect(slotHostOf(model([host]), target.id)?.id).toBe(host.id);
  });

  test('returns null when transparent wrappers lead to a plain element', () => {
    const target = el('p');
    const map = mapNode('items', 'item', [target]);
    const parent = el('div', [map]);
    expect(slotHostOf(model([parent]), target.id)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// openingSelection
// ---------------------------------------------------------------------------

describe('openingSelection', () => {
  test('returns null for empty list', () => {
    expect(openingSelection([])).toBeNull();
  });

  test('returns null for null/undefined', () => {
    expect(openingSelection(null)).toBeNull();
    expect(openingSelection(undefined)).toBeNull();
  });

  test('prefers a <body> element over the first node', () => {
    const head = el('head');
    const body = el('body');
    const result = openingSelection([el('html', [head, body])]);
    expect(result?.id).toBe(body.id);
  });

  test('returns the first element or component when there is no <body>', () => {
    const p = el('p');
    const nodes = [p, el('span')];
    expect(openingSelection(nodes)?.id).toBe(p.id);
  });

  test('falls back to first node of any kind when no element/component present', () => {
    const map = mapNode('items', 'item', []);
    expect(openingSelection([map])?.id).toBe(map.id);
  });

  test('skips leading map nodes to reach the first element', () => {
    const map = mapNode('items', 'item', []);
    const p = el('p');
    expect(openingSelection([map, p])?.id).toBe(p.id);
  });
});

// ---------------------------------------------------------------------------
// holdsInlineText
// ---------------------------------------------------------------------------

describe('holdsInlineText', () => {
  test('returns false for null', () => {
    expect(holdsInlineText(null)).toBe(false);
  });

  test('returns false for non-element nodes', () => {
    const map = mapNode('items', 'item', []);
    expect(holdsInlineText(map)).toBe(false);
  });

  test('returns false for void tags (self-closing, cannot hold text)', () => {
    expect(holdsInlineText(el('img'))).toBe(false);
    expect(holdsInlineText(el('br'))).toBe(false);
    expect(holdsInlineText(el('input'))).toBe(false);
    expect(holdsInlineText(el('hr'))).toBe(false);
  });

  test('returns true for an element with no children (empty, can hold text)', () => {
    expect(holdsInlineText(el('p', []))).toBe(true);
    expect(holdsInlineText(el('span'))).toBe(true);
  });

  test('returns true for an element with inline-only children (text nodes)', () => {
    const textNode: Node = { id: id(), kind: 'text', value: 'hello' };
    expect(holdsInlineText(el('p', [textNode]))).toBe(true);
  });

  test('returns false for an element that contains block children', () => {
    // A <p> containing a <div> is not an inline-text holder
    const child = el('div');
    expect(holdsInlineText(el('p', [child]))).toBe(false);
  });

  test('is case-insensitive for void tag names', () => {
    expect(holdsInlineText(el('IMG'))).toBe(false);
    expect(holdsInlineText(el('BR'))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// nextSelectedIdAfterReload (#694)
// Pure contract: previous tree + new tree + previous selected id → next id.
// Ids regenerate on parse; the index trail is the stable identity.
// ---------------------------------------------------------------------------

function cloneTreeWithNewIds(nodes: Node[]): Node[] {
  return nodes.map((n) => {
    const kids = childrenOf(n);
    return isParent(n) && kids ? { ...n, id: id(), children: cloneTreeWithNewIds(kids) } : { ...n, id: id() };
  });
}

describe('nextSelectedIdAfterReload', () => {
  test('maps the same trail to the new node’s id after ids regenerate', () => {
    const inner = el('p');
    const previous = [el('div', [el('h1'), inner])];
    const next = cloneTreeWithNewIds(previous);
    expect(childrenOf(next[0]!)![1]!.id).not.toBe(inner.id);
    expect(nextSelectedIdAfterReload(previous, next, inner.id)).toBe(childrenOf(next[0]!)![1]!.id);
  });

  test('passes layout and frontmatter sentinels through as non-tree selections', () => {
    const previous = [el('div')];
    const next = cloneTreeWithNewIds(previous);
    expect(nextSelectedIdAfterReload(previous, next, 'layout')).toBe('layout');
    expect(nextSelectedIdAfterReload(previous, next, 'frontmatter')).toBe('frontmatter');
  });

  test('returns null when the previous id has no trail in the old tree', () => {
    const previous = [el('div', [el('p')])];
    const next = cloneTreeWithNewIds(previous);
    expect(nextSelectedIdAfterReload(previous, next, 'ghost')).toBeNull();
  });

  test('returns null when the old trail is missing from the new tree', () => {
    const inner = el('p');
    const previous = [el('div', [el('h1'), inner])];
    const next = [el('div', [el('h1')])];
    expect(nextSelectedIdAfterReload(previous, next, inner.id)).toBeNull();
  });

  test('returns null when there was no previous selection', () => {
    const previous = [el('div')];
    const next = cloneTreeWithNewIds(previous);
    expect(nextSelectedIdAfterReload(previous, next, null)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// describeNode — how the Undo history names a node (#762)
// ---------------------------------------------------------------------------

describe('describeNode', () => {
  const str = (value: string) => ({ type: 'string' as const, value });

  test('takes the note above it, the way the Structure reads "Section / hero"', () => {
    const hero = component('Section');
    const m = model([{ id: id(), kind: 'comment', value: ' hero ' }, hero]);
    expect(describeNode(m, hero.id)).toBe('Section / hero');
  });

  test('a divider-style note reads as its label', () => {
    const intro = component('Section');
    const m = model([{ id: id(), kind: 'comment', value: ' ===== intro ===== ' }, intro]);
    expect(describeNode(m, intro.id)).toBe('Section / intro');
  });

  test('a long note is clipped', () => {
    const s = component('Section');
    const m = model([{ id: id(), kind: 'comment', value: 'a'.repeat(60) }, s]);
    expect(describeNode(m, s.id)).toBe(`Section / ${'a'.repeat(31)}…`);
  });

  test('without a note: its tag and first shared class, never its element class', () => {
    const withId = el('div', [], { props: { id: str('main'), class: str('wrap x') } });
    const minted = el('div', [], { props: { class: str('ace-t3h83t4f card big') } });
    const onlyMinted = el('p', [], { props: { class: str('ace-t3h83t4f') } });
    const m = model([withId, minted, onlyMinted]);
    expect(describeNode(m, withId.id)).toBe('div.wrap');
    expect(describeNode(m, minted.id)).toBe('div.card');
    expect(describeNode(m, onlyMinted.id)).toBe('p');
  });

  test('a calculated class names the node by the class the preview reported', () => {
    const n = el('div', [], { props: { 'class:list': { type: 'expr', value: 'cls' } } });
    const m = model([n]);
    expect(describeNode(m, n.id)).toBe('div');
    expect(describeNode(m, n.id, [], ['ace-t3h83t4f', 'button_wrap'])).toBe('div.button_wrap');
  });

  test('skips what the edit is changing', () => {
    const n = el('div', [], { props: { class: str('card') } });
    const m = model([{ id: id(), kind: 'comment', value: ' hero ' }, n]);
    expect(describeNode(m, n.id)).toBe('div / hero');
    expect(describeNode(m, n.id, ['label'])).toBe('div.card');
    expect(describeNode(m, n.id, ['label', 'class'])).toBe('div');
  });

  test('nested nodes are found, and a bare node is just its name', () => {
    const inner = el('h2');
    const m = model([el('section', [inner])]);
    expect(describeNode(m, inner.id)).toBe('h2');
  });

  test('a missing node or model falls back', () => {
    expect(describeNode(null, 'nope')).toBe('node');
    expect(describeNode(model([]), 'nope')).toBe('node');
  });
});
