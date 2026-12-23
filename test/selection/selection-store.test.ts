// @vitest-environment node
// Unit tests for src/selection/useSelectionStore.ts
// No React/jsdom needed — uses Zustand's getState/setState API directly.

import { describe, test, expect, beforeEach } from 'vitest';
import { selectAnchorId, useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore';

// ---------------------------------------------------------------------------
// Reset before each test
// ---------------------------------------------------------------------------

beforeEach(() => {
  useSelectionStore.setState({
    selectedIds: [],
    pseudoScope: null,
    _classesForId: null,
    selectedClasses: [],
    classesTick: 0,
    hoverNodeId: null,
    revealTick: 0,
    selectorFocus: 0,
    classFocus: 0,
    contentFocus: 0,
    labelRenameTick: 0,
    structureSearchFocus: 0,
    rangeAnchorId: null,
  });
});

// ---------------------------------------------------------------------------
// setSelectedId
// ---------------------------------------------------------------------------

function selection() {
  const state = useSelectionStore.getState();
  return {
    ids: state.selectedIds,
    anchor: selectAnchorId(state),
    pseudoScope: state.pseudoScope,
  };
}

describe('useSelectionStore — setSelectedId', () => {
  test('sets a string id and clears pseudo scope', () => {
    useSelectionStore.setState({ pseudoScope: 'before' });
    useSelectionStore.getState().setSelectedId('abc');
    expect(selection()).toEqual({ ids: ['abc'], anchor: 'abc', pseudoScope: null });
  });

  test('replaces a multi-selection with the new id', () => {
    useSelectionStore.setState({ selectedIds: ['a', 'b'] });
    useSelectionStore.getState().setSelectedId('wrap');
    expect(useSelectionStore.getState().selectedIds).toEqual(['wrap']);
  });

  test('sets null to clear selection', () => {
    useSelectionStore.getState().setSelectedId('abc');
    useSelectionStore.setState({ pseudoScope: 'after' });
    useSelectionStore.getState().setSelectedId(null);
    expect(selection()).toEqual({ ids: [], anchor: null, pseudoScope: null });
  });

  test('accepts a functional updater of the previous anchor', () => {
    useSelectionStore.setState({ selectedIds: ['keep', 'abc'], pseudoScope: 'before' });
    useSelectionStore.getState().setSelectedId((prev) => (prev === 'abc' ? 'xyz' : prev));
    expect(selection()).toEqual({ ids: ['xyz'], anchor: 'xyz', pseudoScope: null });
  });

  test('functional updater receives current value', () => {
    useSelectionStore.getState().setSelectedId('layout');
    useSelectionStore.getState().setSelectedId((id) => (id === 'layout' ? null : id));
    expect(selection()).toEqual({ ids: [], anchor: null, pseudoScope: null });
  });
});

describe('useSelectionStore — toggleSelectedId', () => {
  test('selects the only id and clears pseudo scope', () => {
    useSelectionStore.setState({ pseudoScope: 'before' });
    useSelectionStore.getState().toggleSelectedId('a');
    expect(selection()).toEqual({ ids: ['a'], anchor: 'a', pseudoScope: null });
  });

  test('inserts a new id before the anchor and keeps pseudo scope', () => {
    useSelectionStore.getState().setSelectedId('anchor');
    useSelectionStore.getState().setPseudoScope('after');
    useSelectionStore.getState().toggleSelectedId('extra');
    expect(selection()).toEqual({ ids: ['extra', 'anchor'], anchor: 'anchor', pseudoScope: 'after' });
  });

  test('removes a non-anchor and keeps the anchor and pseudo scope', () => {
    useSelectionStore.setState({ selectedIds: ['extra', 'anchor'], pseudoScope: 'before' });
    useSelectionStore.getState().toggleSelectedId('extra');
    expect(selection()).toEqual({ ids: ['anchor'], anchor: 'anchor', pseudoScope: 'before' });
  });

  test('removing the anchor promotes the new last id and clears pseudo scope', () => {
    useSelectionStore.setState({ selectedIds: ['extra', 'anchor'], pseudoScope: 'before' });
    useSelectionStore.getState().toggleSelectedId('anchor');
    expect(selection()).toEqual({ ids: ['extra'], anchor: 'extra', pseudoScope: null });
  });

  test('removing the only id clears the list and pseudo scope', () => {
    useSelectionStore.setState({ selectedIds: ['only'], pseudoScope: 'after' });
    useSelectionStore.getState().toggleSelectedId('only');
    expect(selection()).toEqual({ ids: [], anchor: null, pseudoScope: null });
  });

  test('ignores an empty string and does not duplicate an id', () => {
    useSelectionStore.setState({ selectedIds: ['anchor'], pseudoScope: 'before' });
    useSelectionStore.getState().toggleSelectedId('');
    expect(selection()).toEqual({ ids: ['anchor'], anchor: 'anchor', pseudoScope: 'before' });
    useSelectionStore.getState().toggleSelectedId('extra');
    useSelectionStore.getState().toggleSelectedId('extra');
    expect(selection()).toEqual({ ids: ['anchor'], anchor: 'anchor', pseudoScope: 'before' });
  });
});

describe('useSelectionStore — setRangeSelection', () => {
  test('keeps the origin and puts the cursor last', () => {
    useSelectionStore.getState().setSelectedId('a');
    useSelectionStore.getState().setPseudoScope('before');
    useSelectionStore.getState().setRangeSelection(['a', 'b', 'c']);
    expect(useSelectionStore.getState().selectedIds).toEqual(['a', 'b', 'c']);
    expect(useSelectionStore.getState().rangeAnchorId).toBe('a');
    expect(selectAnchorId(useSelectionStore.getState())).toBe('c');
    expect(useSelectionStore.getState().pseudoScope).toBeNull();
  });

  test('a later range keeps the same origin until a replace', () => {
    useSelectionStore.getState().setSelectedId('a');
    useSelectionStore.getState().setRangeSelection(['a', 'b']);
    useSelectionStore.getState().setRangeSelection(['a', 'b', 'c']);
    expect(useSelectionStore.getState().rangeAnchorId).toBe('a');
    useSelectionStore.getState().setSelectedId('c');
    expect(useSelectionStore.getState().rangeAnchorId).toBe('c');
    expect(useSelectionStore.getState().selectedIds).toEqual(['c']);
  });
});

// ---------------------------------------------------------------------------
// receiveClasses
// ---------------------------------------------------------------------------

describe('useSelectionStore — receiveClasses', () => {
  test('stamps _classesForId with the anchor', () => {
    useSelectionStore.getState().setSelectedId('node-1');
    useSelectionStore.getState().receiveClasses(['foo', 'bar']);
    expect(useSelectionStore.getState()._classesForId).toBe('node-1');
  });

  test('updates selectedClasses', () => {
    useSelectionStore.getState().receiveClasses(['bg-red', 'text-lg']);
    expect(useSelectionStore.getState().selectedClasses).toEqual(['bg-red', 'text-lg']);
  });

  test('bumps classesTick on each call', () => {
    expect(useSelectionStore.getState().classesTick).toBe(0);
    useSelectionStore.getState().receiveClasses(['a']);
    expect(useSelectionStore.getState().classesTick).toBe(1);
    useSelectionStore.getState().receiveClasses(['b']);
    expect(useSelectionStore.getState().classesTick).toBe(2);
  });

  test('_classesForId follows the anchor at time of call', () => {
    useSelectionStore.setState({ selectedIds: ['other', 'node-1'] });
    useSelectionStore.getState().receiveClasses(['x']);
    expect(useSelectionStore.getState()._classesForId).toBe('node-1');

    useSelectionStore.getState().setSelectedId('node-2');
    useSelectionStore.getState().receiveClasses(['y']);
    expect(useSelectionStore.getState()._classesForId).toBe('node-2');
  });
});

// ---------------------------------------------------------------------------
// setSelectedClasses
// ---------------------------------------------------------------------------

describe('useSelectionStore — setSelectedClasses', () => {
  test('replaces classes array', () => {
    useSelectionStore.getState().receiveClasses(['old']);
    useSelectionStore.getState().setSelectedClasses([]);
    expect(useSelectionStore.getState().selectedClasses).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// setHoverNodeId
// ---------------------------------------------------------------------------

describe('useSelectionStore — setHoverNodeId', () => {
  test('sets hover node id', () => {
    useSelectionStore.getState().setHoverNodeId('nav-row-5');
    expect(useSelectionStore.getState().hoverNodeId).toBe('nav-row-5');
  });

  test('clears to null', () => {
    useSelectionStore.getState().setHoverNodeId('nav-row-5');
    useSelectionStore.getState().setHoverNodeId(null);
    expect(useSelectionStore.getState().hoverNodeId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// setRevealTick
// ---------------------------------------------------------------------------

describe('useSelectionStore — setRevealTick', () => {
  test('increments reveal tick via updater', () => {
    useSelectionStore.getState().setRevealTick((n) => n + 1);
    expect(useSelectionStore.getState().revealTick).toBe(1);
    useSelectionStore.getState().setRevealTick((n) => n + 1);
    expect(useSelectionStore.getState().revealTick).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// setSelectorFocus / setClassFocus / setContentFocus
// ---------------------------------------------------------------------------

describe('useSelectionStore — focus impulse counters', () => {
  test('setSelectorFocus increments via updater', () => {
    expect(useSelectionStore.getState().selectorFocus).toBe(0);
    useSelectionStore.getState().setSelectorFocus((n) => n + 1);
    expect(useSelectionStore.getState().selectorFocus).toBe(1);
  });

  test('setClassFocus increments via updater', () => {
    expect(useSelectionStore.getState().classFocus).toBe(0);
    useSelectionStore.getState().setClassFocus((n) => n + 1);
    expect(useSelectionStore.getState().classFocus).toBe(1);
  });

  test('setContentFocus increments via updater', () => {
    expect(useSelectionStore.getState().contentFocus).toBe(0);
    useSelectionStore.getState().setContentFocus((n) => n + 1);
    expect(useSelectionStore.getState().contentFocus).toBe(1);
  });

  test('selector, class, and content focus counters are independent', () => {
    useSelectionStore.getState().setSelectorFocus((n) => n + 1);
    useSelectionStore.getState().setClassFocus((n) => n + 1);
    useSelectionStore.getState().setClassFocus((n) => n + 1);
    useSelectionStore.getState().setContentFocus((n) => n + 1);
    expect(useSelectionStore.getState().selectorFocus).toBe(1);
    expect(useSelectionStore.getState().classFocus).toBe(2);
    expect(useSelectionStore.getState().contentFocus).toBe(1);
  });

  test('setLabelRenameTick increments via updater', () => {
    expect(useSelectionStore.getState().labelRenameTick).toBe(0);
    useSelectionStore.getState().setLabelRenameTick((n) => n + 1);
    expect(useSelectionStore.getState().labelRenameTick).toBe(1);
  });

  test('setStructureSearchFocus increments via updater', () => {
    expect(useSelectionStore.getState().structureSearchFocus).toBe(0);
    useSelectionStore.getState().setStructureSearchFocus((n) => n + 1);
    expect(useSelectionStore.getState().structureSearchFocus).toBe(1);
  });
});
