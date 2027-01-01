// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  dropPlaceOnRow,
  dropTargetForZone,
  rowIndentPx,
  siblingAfterIndex,
  slotChildIndentPx,
  slotLaneLabel,
  SLOT_EMPTY_HINT,
  STRUCTURE_FIRST_INDENT_PX,
  STRUCTURE_NEST_INDENT_PX,
  zoneFromPointer,
  type StructureDropHit,
} from '../../electron-renderer/features/structure/rowGeometry.ts';

describe('rowIndentPx', () => {
  test('root stays at 0 and first nested level is 22px, then +9px', () => {
    expect(rowIndentPx(true, 0)).toBe(0);
    expect(rowIndentPx(true, 4)).toBe(0);
    expect(rowIndentPx(false, 0)).toBe(STRUCTURE_FIRST_INDENT_PX);
    expect(rowIndentPx(false, 1)).toBe(22);
    expect(rowIndentPx(false, 2)).toBe(22 + STRUCTURE_NEST_INDENT_PX);
    expect(rowIndentPx(false, 3)).toBe(22 + 2 * 9);
  });
});

describe('slotChildIndentPx', () => {
  test('a leaf sits flush and a parent keeps the first indent', () => {
    expect(slotChildIndentPx(false)).toBe(0);
    expect(slotChildIndentPx(true)).toBe(STRUCTURE_FIRST_INDENT_PX);
    expect(slotLaneLabel('header')).toBe('Slot: header');
    expect(SLOT_EMPTY_HINT).toBe('empty');
  });
});

describe('zoneFromPointer', () => {
  test('a host row uses 25/50/25 bands', () => {
    expect(zoneFromPointer(0, 0, 100, true)).toBe('before');
    expect(zoneFromPointer(24, 0, 100, true)).toBe('before');
    expect(zoneFromPointer(25, 0, 100, true)).toBe('inside');
    expect(zoneFromPointer(50, 0, 100, true)).toBe('inside');
    expect(zoneFromPointer(75, 0, 100, true)).toBe('inside');
    expect(zoneFromPointer(76, 0, 100, true)).toBe('after');
    expect(zoneFromPointer(99, 0, 100, true)).toBe('after');
  });

  test('a leaf row uses 50/50 before and after', () => {
    expect(zoneFromPointer(0, 0, 100, false)).toBe('before');
    expect(zoneFromPointer(49, 0, 100, false)).toBe('before');
    expect(zoneFromPointer(50, 0, 100, false)).toBe('after');
    expect(zoneFromPointer(99, 0, 100, false)).toBe('after');
  });

  test('a host row with no measured height is treated as inside', () => {
    expect(zoneFromPointer(0, 0, 0, true)).toBe('inside');
  });
});

describe('dropPlaceOnRow', () => {
  const row = {
    key: 'div',
    nodeId: 'div',
    kind: 'element',
    dropParentId: 'body',
    dropIndex: 1,
  };

  test('matches inside, before, and after hits on the same row', () => {
    const inside: StructureDropHit = { intoId: 'div', place: 'inside', valid: true };
    expect(dropPlaceOnRow(inside, row)).toEqual({ place: 'inside', valid: true });
    const before: StructureDropHit = {
      parentId: 'body',
      index: 1,
      place: 'before',
      valid: false,
      rowKey: 'div',
    };
    expect(dropPlaceOnRow(before, row)).toEqual({ place: 'before', valid: false });
    const after: StructureDropHit = {
      parentId: 'body',
      index: 2,
      place: 'after',
      valid: true,
      rowKey: 'div',
    };
    expect(dropPlaceOnRow(after, row)).toEqual({ place: 'after', valid: true });
  });

  test('ignores a hit aimed at a different parent or node', () => {
    expect(
      dropPlaceOnRow({ intoId: 'span', place: 'inside', valid: true }, row),
    ).toBeNull();
    expect(
      dropPlaceOnRow({ parentId: 'html', index: 1, place: 'before', valid: true, rowKey: 'html' }, row),
    ).toBeNull();
  });

  test('a slot row matches inside on its own key', () => {
    const slot = { ...row, key: 'layout::slot::default', kind: 'slot' };
    expect(
      dropPlaceOnRow({ intoId: 'layout::slot::default', place: 'inside', valid: true }, slot),
    ).toEqual({ place: 'inside', valid: true });
  });

  test('before and after bind to the hovered row key so a slot title does not share the line', () => {
    const slot = {
      key: 'card::slot::default',
      nodeId: 'card',
      kind: 'slot',
      dropParentId: 'card',
      dropIndex: 0,
    };
    const nested = {
      key: 'nested',
      nodeId: 'nested',
      kind: 'component',
      dropParentId: 'card',
      dropIndex: 0,
    };
    const afterNested: StructureDropHit = {
      parentId: 'card',
      index: 1,
      place: 'after',
      valid: true,
      rowKey: 'nested',
    };
    expect(dropPlaceOnRow(afterNested, nested)).toEqual({ place: 'after', valid: true });
    expect(dropPlaceOnRow(afterNested, slot)).toBeNull();
  });
});

describe('dropTargetForZone', () => {
  const slotted = { dropParentId: 'layout', dropIndex: 0, slot: 'sidebar' };

  test('dropping inside a slotted element does not stamp that slot on the child', () => {
    expect(dropTargetForZone('inside', slotted, 1, 'div-in-sidebar', 2)).toEqual({
      parentId: 'div-in-sidebar',
      index: 2,
    });
    expect(dropTargetForZone('inside', slotted, 1, 'div-in-sidebar', 2).slot).toBeUndefined();
  });

  test('before and after on a slotted row keep the slot', () => {
    expect(dropTargetForZone('before', slotted, 1, 'div-in-sidebar', 2)).toEqual({
      parentId: 'layout',
      index: 0,
      slot: 'sidebar',
    });
    expect(dropTargetForZone('after', slotted, 1, 'div-in-sidebar', 2)).toEqual({
      parentId: 'layout',
      index: 1,
      slot: 'sidebar',
    });
  });
});

describe('siblingAfterIndex', () => {
  test('uses the next sibling drop index, or the trailing index on the last row', () => {
    expect(siblingAfterIndex(0, 2, 1, 3)).toBe(1);
    expect(siblingAfterIndex(2, 2, undefined, 3)).toBe(3);
  });
});
