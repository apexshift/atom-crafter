// Horizontal accordion layout state for the code dock (#101).
// Pure — open set only. Persistence lives in #105; Enter routing nudges via expandPane (#104).

import type { PaneId } from './codeDockBinding';

export type DockPaneId = PaneId;

export const ALL_PANES: readonly DockPaneId[] = ['frontmatter', 'html', 'css', 'js'];

export type AccordionState = {
  /** Expanded panes, always ordered left → right as in ALL_PANES. */
  open: DockPaneId[];
};

function ordered(open: Iterable<DockPaneId>): DockPaneId[] {
  const set = new Set(open);
  return ALL_PANES.filter((p) => set.has(p));
}

/** First-ever open: all four expanded, not solo. */
export function initialAccordion(): AccordionState {
  return { open: [...ALL_PANES] };
}

export function isOpen(state: AccordionState, pane: DockPaneId): boolean {
  return state.open.includes(pane);
}

export function isSolo(state: AccordionState): boolean {
  return state.open.length === 1;
}

export function expandPane(state: AccordionState, pane: DockPaneId): AccordionState {
  if (isOpen(state, pane)) return state;
  return { open: ordered([...state.open, pane]) };
}

export function collapsePane(state: AccordionState, pane: DockPaneId): AccordionState {
  if (!isOpen(state, pane)) return state;
  return { open: state.open.filter((p) => p !== pane) };
}

export function soloPane(_state: AccordionState, pane: DockPaneId): AccordionState {
  return { open: [pane] };
}

export function expandAll(_state?: AccordionState): AccordionState {
  return initialAccordion();
}

/**
 * Pane chrome maximize control: solo when multiple (or zero) are open;
 * expand all when already solo on this pane; switch solo target otherwise.
 */
export function toggleMaximize(state: AccordionState, pane: DockPaneId): AccordionState {
  if (isSolo(state) && state.open[0] === pane) return expandAll();
  return soloPane(state, pane);
}
