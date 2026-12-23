// consumer: selection Zustand store — selected ids and per-selection UI signals.
// This store must not import any other store.

import { create } from 'zustand';

export type PseudoElementScope = 'before' | 'after' | null;

/** The anchor is the last selected id. An empty list selects nothing. */
export function anchorId(ids: readonly string[]): string | null {
  return ids.at(-1) ?? null;
}

export interface SelectionStore {
  // Core identity. Empty means nothing selected. The anchor is the last id.
  selectedIds: readonly string[];
  // Generated box of the anchor, or null for the element itself.
  pseudoScope: PseudoElementScope;
  // Which anchor the last receiveClasses call described (replaces classesForRef)
  _classesForId: string | null;
  // Canvas-reported classes for the anchor
  selectedClasses: string[];
  // Incremented each time receiveClasses fires; lets the stale-classes guard
  // distinguish a fresh report from silence after a selection change.
  classesTick: number;
  // Structure row the pointer is hovering over (drives canvas hover-highlight)
  hoverNodeId: string | null;
  // Bumped when selection originates from the canvas; tells the structure tree
  // to scroll the row into view (same-element re-click still scrolls).
  revealTick: number;
  // Bumped by ⌘Enter; asks the Style panel selector add input to take focus.
  selectorFocus: number;
  // Bumped when something asks the Settings class field to take focus.
  classFocus: number;
  // Bumped on canvas double-click of inline-text; asks content field to focus.
  contentFocus: number;
  labelRenameTick: number;
  structureSearchFocus: number;
  rangeAnchorId: string | null;

  // Actions
  setSelectedId: (id: string | null | ((prev: string | null) => string | null)) => void;
  toggleSelectedId: (id: string) => void;
  setSelectedIds: (ids: readonly string[]) => void;
  setRangeSelection: (ids: readonly string[]) => void;
  setPseudoScope: (scope: PseudoElementScope) => void;
  setSelectedClasses: (classes: string[]) => void;
  setHoverNodeId: (id: string | null) => void;
  setRevealTick: (fn: (n: number) => number) => void;
  setSelectorFocus: (fn: (n: number) => number) => void;
  setClassFocus: (fn: (n: number) => number) => void;
  setContentFocus: (fn: (n: number) => number) => void;
  setLabelRenameTick: (fn: (n: number) => number) => void;
  setStructureSearchFocus: (fn: (n: number) => number) => void;
  // Canvas callback: stamps _classesForId, updates selectedClasses, bumps classesTick.
  receiveClasses: (list: string[]) => void;
}

function replaced(id: string | null): Pick<SelectionStore, 'selectedIds' | 'pseudoScope' | 'rangeAnchorId'> {
  return { selectedIds: id == null ? [] : [id], pseudoScope: null, rangeAnchorId: id };
}

export const useSelectionStore = create<SelectionStore>()((set) => ({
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

  setSelectedId(id) {
    // A replaced page-node selection is the element, until a pseudo layer sets the scope.
    if (typeof id === 'function') {
      set((s) => replaced(id(anchorId(s.selectedIds))));
    } else {
      set(replaced(id));
    }
  },
  setSelectedIds(ids) {
    set((s) => {
      const nextAnchor = anchorId(ids);
      if (nextAnchor === anchorId(s.selectedIds)) return { selectedIds: ids };
      return { selectedIds: ids, pseudoScope: null };
    });
  },
  setRangeSelection(ids) {
    set((s) => ({
      selectedIds: ids,
      pseudoScope: null,
      rangeAnchorId: s.rangeAnchorId ?? ids[0] ?? null,
    }));
  },
  toggleSelectedId(id) {
    if (id === '') return;
    set((s) => {
      const ids = s.selectedIds;
      const anchor = anchorId(ids);
      if (ids.includes(id)) {
        if (id !== anchor) return { selectedIds: ids.filter((existing) => existing !== id), rangeAnchorId: id };
        if (ids.length === 1) return { selectedIds: [], pseudoScope: null, rangeAnchorId: null };
        return { selectedIds: ids.slice(0, -1), pseudoScope: null, rangeAnchorId: ids.at(-2) ?? null };
      }
      if (anchor == null) return { selectedIds: [id], pseudoScope: null, rangeAnchorId: id };
      return { selectedIds: [...ids.slice(0, -1), id, anchor], rangeAnchorId: id };
    });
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
  setLabelRenameTick(fn) {
    set((s) => ({ labelRenameTick: fn(s.labelRenameTick) }));
  },
  setStructureSearchFocus(fn) {
    set((s) => ({ structureSearchFocus: fn(s.structureSearchFocus) }));
  },
  receiveClasses(list) {
    set((s) => ({
      _classesForId: anchorId(s.selectedIds),
      selectedClasses: list,
      classesTick: s.classesTick + 1,
    }));
  },
}));

// Compositor render selectors (#692). Each returns a primitive or the store's
// own reference so Zustand's default === does not false-fire.
export const selectSelectedIds = (s: SelectionStore) => s.selectedIds;
export const selectAnchorId = (s: SelectionStore) => anchorId(s.selectedIds);
export const selectPseudoScope = (s: SelectionStore) => s.pseudoScope;
export const selectClassesForId = (s: SelectionStore) => s._classesForId;
export const selectSelectedClasses = (s: SelectionStore) => s.selectedClasses;
export const selectClassesTick = (s: SelectionStore) => s.classesTick;
export const selectHoverNodeId = (s: SelectionStore) => s.hoverNodeId;
export const selectRevealTick = (s: SelectionStore) => s.revealTick;
export const selectSelectorFocus = (s: SelectionStore) => s.selectorFocus;
export const selectClassFocus = (s: SelectionStore) => s.classFocus;
export const selectContentFocus = (s: SelectionStore) => s.contentFocus;
export const selectLabelRenameTick = (s: SelectionStore) => s.labelRenameTick;
export const selectStructureSearchFocus = (s: SelectionStore) => s.structureSearchFocus;
