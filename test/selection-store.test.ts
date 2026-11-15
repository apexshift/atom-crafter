// @vitest-environment node
// Unit tests for src/selection/useSelectionStore.ts
// No React/jsdom needed — uses Zustand's getState/setState API directly.

import { describe, test, expect, beforeEach } from 'vitest';
import { useSelectionStore } from '../src/selection/useSelectionStore';

// ---------------------------------------------------------------------------
// Reset before each test
// ---------------------------------------------------------------------------

beforeEach(() => {
  useSelectionStore.setState({
    selectedId: null,
    pseudoScope: null,
    _classesForId: null,
    selectedClasses: [],
    classesTick: 0,
    hoverNodeId: null,
    revealTick: 0,
    selectorFocus: 0,
    classFocus: 0,
    contentFocus: 0,
  });
});

// ---------------------------------------------------------------------------
// setSelectedId
// ---------------------------------------------------------------------------

describe('useSelectionStore — setSelectedId', () => {
  test('sets a string id', () => {
    useSelectionStore.getState().setSelectedId('abc');
    expect(useSelectionStore.getState().selectedId).toBe('abc');
  });

  test('sets null to clear selection', () => {
    useSelectionStore.getState().setSelectedId('abc');
    useSelectionStore.getState().setSelectedId(null);
    expect(useSelectionStore.getState().selectedId).toBeNull();
  });

  test('accepts a functional updater', () => {
    useSelectionStore.getState().setSelectedId('abc');
    useSelectionStore.getState().setSelectedId((prev) => (prev === 'abc' ? 'xyz' : prev));
    expect(useSelectionStore.getState().selectedId).toBe('xyz');
  });

  test('functional updater receives current value', () => {
    useSelectionStore.getState().setSelectedId('layout');
    useSelectionStore.getState().setSelectedId((id) => (id === 'layout' ? null : id));
    expect(useSelectionStore.getState().selectedId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// receiveClasses
// ---------------------------------------------------------------------------

describe('useSelectionStore — receiveClasses', () => {
  test('stamps _classesForId with current selectedId', () => {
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

  test('_classesForId follows selectedId at time of call', () => {
    useSelectionStore.getState().setSelectedId('node-1');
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
});
