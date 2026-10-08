// consumer: selection Zustand store — selectedId and per-selection UI signals.
// This store must not import any other store.

import { create } from 'zustand';

interface SelectionStore {
  // Core identity
  selectedId: string | null;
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
  // Bumped by ⌘Enter; asks the props panel's class field to take focus.
  classFocus: number;
  // Bumped on canvas double-click of inline-text; asks content field to focus.
  contentFocus: number;

  // Actions
  setSelectedId: (id: string | null | ((prev: string | null) => string | null)) => void;
  setSelectedClasses: (classes: string[]) => void;
  setHoverNodeId: (id: string | null) => void;
  setRevealTick: (fn: (n: number) => number) => void;
  setClassFocus: (fn: (n: number) => number) => void;
  setContentFocus: (fn: (n: number) => number) => void;
  // Canvas callback: stamps _classesForId, updates selectedClasses, bumps classesTick.
  receiveClasses: (list: string[]) => void;
}

export const useSelectionStore = create<SelectionStore>()((set) => ({
  selectedId: null,
  _classesForId: null,
  selectedClasses: [],
  classesTick: 0,
  hoverNodeId: null,
  revealTick: 0,
  classFocus: 0,
  contentFocus: 0,

  setSelectedId(id) {
    if (typeof id === 'function') {
      set((s) => ({ selectedId: id(s.selectedId) }));
    } else {
      set({ selectedId: id });
    }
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
