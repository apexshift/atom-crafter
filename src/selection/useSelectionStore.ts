// consumer: selection Zustand store — selectedId and per-selection UI signals.
// This store must not import any other store.

import { create } from 'zustand';

export type PseudoElementScope = 'before' | 'after' | null;

export interface SelectionStore {
  // Core identity
  selectedId: string | null;
  // Generated box of the selected page node, or null for the element itself.
  pseudoScope: PseudoElementScope;
  // Which selectedId the last receiveClasses call described (replaces classesForRef)
  _classesForId: string | null;
  // Canvas-reported classes for the selected element
  selectedClasses: string[];
  // Incremented each time receiveClasses fires; lets the stale-classes guard
  // distinguish a fresh report from silence after a selection change.
  classesTick: number;
  // Navigator row the pointer is hovering over (drives canvas hover-highlight)
  hoverNodeId: string | null;
  // Bumped when selection originates from the canvas; tells the navigator tree
  // to scroll the row into view (same-element re-click still scrolls).
  revealTick: number;
  // Bumped by ⌘Enter; asks the Style panel selector add input to take focus.
  selectorFocus: number;
  // Bumped when something asks the Settings class field to take focus.
  classFocus: number;
  // Bumped on canvas double-click of inline-text; asks content field to focus.
  contentFocus: number;

  // Actions
  setSelectedId: (id: string | null | ((prev: string | null) => string | null)) => void;
  setPseudoScope: (scope: PseudoElementScope) => void;
  setSelectedClasses: (classes: string[]) => void;
  setHoverNodeId: (id: string | null) => void;
  setRevealTick: (fn: (n: number) => number) => void;
  setSelectorFocus: (fn: (n: number) => number) => void;
  setClassFocus: (fn: (n: number) => number) => void;
  setContentFocus: (fn: (n: number) => number) => void;
  // Canvas callback: stamps _classesForId, updates selectedClasses, bumps classesTick.
  receiveClasses: (list: string[]) => void;
}

export const useSelectionStore = create<SelectionStore>()((set) => ({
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

  setSelectedId(id) {
    // A new page-node selection is the element, until a pseudo layer sets the scope.
    if (typeof id === 'function') {
      set((s) => ({ selectedId: id(s.selectedId), pseudoScope: null }));
    } else {
      set({ selectedId: id, pseudoScope: null });
    }
  },
  setPseudoScope(pseudoScope) {
    set({ pseudoScope });
  },
  setSelectedClasses(selectedClasses) {
    set({ selectedClasses });
  },
  setHoverNodeId(hoverNodeId) {
    set({ hoverNodeId });
  },
  setRevealTick(fn) {
    set((s) => ({ revealTick: fn(s.revealTick) }));
  },
  setSelectorFocus(fn) {
    set((s) => ({ selectorFocus: fn(s.selectorFocus) }));
  },
  setClassFocus(fn) {
    set((s) => ({ classFocus: fn(s.classFocus) }));
  },
  setContentFocus(fn) {
    set((s) => ({ contentFocus: fn(s.contentFocus) }));
  },
  receiveClasses(list) {
    set((s) => ({
      _classesForId: s.selectedId,
      selectedClasses: list,
      classesTick: s.classesTick + 1,
    }));
  },
}));

// Compositor render selectors (#692). Each returns a primitive or the store's
// own reference so Zustand's default === does not false-fire.
export const selectSelectedId = (s: SelectionStore) => s.selectedId;
export const selectPseudoScope = (s: SelectionStore) => s.pseudoScope;
export const selectClassesForId = (s: SelectionStore) => s._classesForId;
export const selectSelectedClasses = (s: SelectionStore) => s.selectedClasses;
export const selectClassesTick = (s: SelectionStore) => s.classesTick;
export const selectHoverNodeId = (s: SelectionStore) => s.hoverNodeId;
export const selectRevealTick = (s: SelectionStore) => s.revealTick;
export const selectSelectorFocus = (s: SelectionStore) => s.selectorFocus;
export const selectClassFocus = (s: SelectionStore) => s.classFocus;
export const selectContentFocus = (s: SelectionStore) => s.contentFocus;
