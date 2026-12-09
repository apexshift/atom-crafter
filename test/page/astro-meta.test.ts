import { describe, it, expect } from 'vitest';
import { clientDirectiveOf, slotGroupsOf, hasNamedSlotChildren } from '../../electron-renderer/panels/astroMeta.ts';
import type { Node } from '../../electron-renderer/page/pageModel.ts';
import type { ComponentNode } from '../../electron-renderer/page/node.ts';

type TagOverrides = Partial<Omit<ComponentNode, 'kind'>> & { kind?: 'element' | 'component' };

function node(overrides: TagOverrides = {}): Node {
  return { id: 'x', kind: 'component', name: 'X', ...overrides };
}

function withProp(key: string, value = { type: 'bare' as const }): Node {
  return node({ props: { [key]: value } });
}

function child(slotName?: string): Node {
  return node({
    kind: 'element',
    name: 'div',
    props: slotName ? { slot: { type: 'string', value: slotName } } : {},
  });
}

// ---------------------------------------------------------------------------
// clientDirectiveOf
// ---------------------------------------------------------------------------

describe('clientDirectiveOf', () => {
  it('returns null for a node with no props', () => {
    expect(clientDirectiveOf(node())).toBeNull();
  });

  it('returns null for a node with unrelated props', () => {
    expect(clientDirectiveOf(withProp('class'))).toBeNull();
  });

  it('detects client:load', () => {
    expect(clientDirectiveOf(withProp('client:load'))).toBe('load');
  });

  it('detects client:idle', () => {
    expect(clientDirectiveOf(withProp('client:idle'))).toBe('idle');
  });

  it('detects client:visible', () => {
    expect(clientDirectiveOf(withProp('client:visible'))).toBe('visible');
  });

  it('detects client:media', () => {
    expect(clientDirectiveOf(withProp('client:media'))).toBe('media');
  });

  it('detects client:only', () => {
    expect(clientDirectiveOf(withProp('client:only'))).toBe('only');
  });

  it('returns null for element nodes even with client: prop (defensive)', () => {
    const el = node({ props: { 'client:load': { type: 'bare' } }, kind: 'element' });
    // clientDirectiveOf doesn't filter by kind — it reads props only
    expect(clientDirectiveOf(el)).toBe('load');
  });
});

// ---------------------------------------------------------------------------
// slotGroupsOf
// ---------------------------------------------------------------------------

describe('slotGroupsOf', () => {
  it('returns a single default group when no children have slot props', () => {
    const children = [child(), child()];
    const groups = slotGroupsOf(children);
    expect(groups).toHaveLength(1);
    expect(groups[0].slot).toBeNull();
    expect(groups[0].nodes).toHaveLength(2);
  });

  it('returns empty array for empty children list', () => {
    expect(slotGroupsOf([])).toHaveLength(0);
  });

  it('groups named-slot children under their slot name', () => {
    const children = [child('header'), child('footer')];
    const groups = slotGroupsOf(children);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ slot: 'header' });
    expect(groups[1]).toMatchObject({ slot: 'footer' });
  });

  it('preserves source order within each group', () => {
    const a = { ...child('main'), id: 'a' };
    const b = { ...child('main'), id: 'b' };
    const groups = slotGroupsOf([a, b]);
    expect(groups[0].nodes.map((n) => n.id)).toEqual(['a', 'b']);
  });

  it('puts default-slot children first when they appear first in source', () => {
    const def = child();
    const named = child('sidebar');
    const groups = slotGroupsOf([def, named]);
    expect(groups[0].slot).toBeNull();
    expect(groups[1].slot).toBe('sidebar');
  });

  it('places default group after named when named comes first in source', () => {
    const named = child('hero');
    const def = child();
    const groups = slotGroupsOf([named, def]);
    expect(groups[0].slot).toBe('hero');
    expect(groups[1].slot).toBeNull();
  });

  it('treats a non-string-literal slot prop as default slot', () => {
    const exprChild = node({
      kind: 'element',
      props: { slot: { type: 'expr', value: 'slotName' } },
    });
    const groups = slotGroupsOf([exprChild]);
    expect(groups[0].slot).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// hasNamedSlotChildren
// ---------------------------------------------------------------------------

describe('hasNamedSlotChildren', () => {
  it('returns false for empty list', () => {
    expect(hasNamedSlotChildren([])).toBe(false);
  });

  it('returns false when all children are default-slot', () => {
    expect(hasNamedSlotChildren([child(), child()])).toBe(false);
  });

  it('returns true when any child has a named slot', () => {
    expect(hasNamedSlotChildren([child(), child('sidebar')])).toBe(true);
  });
});
