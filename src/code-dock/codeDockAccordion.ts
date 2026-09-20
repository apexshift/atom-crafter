// Horizontal accordion layout state for the code dock (#101 / #105).
// Pure open-set + injectable persistence. Enter / dock-open nudges via nudgePane.

import type { PaneId } from './codeDockBinding';

export type DockPaneId = PaneId;

export const ALL_PANES: readonly DockPaneId[] = ['frontmatter', 'html', 'css', 'js'];

const STORAGE_KEY = 'atomcrafter.codeDock.openPanes';

export type AccordionState = {
  /** Expanded panes, always ordered left → right as in ALL_PANES. */
  open: DockPaneId[];
};

export type AccordionStore = {
  read: () => string | null;
  write: (value: string) => void;
};

function ordered(open: Iterable<DockPaneId>): DockPaneId[] {
  const set = new Set(open);
  return ALL_PANES.filter((p) => set.has(p));
}

function isPaneId(value: unknown): value is DockPaneId {
  return typeof value === 'string' && (ALL_PANES as readonly string[]).includes(value);
}

/** First-ever open: all four expanded, not solo. */
export function initialAccordion(): AccordionState {
  return { open: [...ALL_PANES] };
}

/** Parse a stored open set. Corrupt / empty / unknown ids → null (caller uses first-open). */
export function parseAccordion(raw: string | null): AccordionState | null {
  if (raw == null || raw === '') return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    if (!parsed.every(isPaneId)) return null;
    return { open: ordered(parsed) };
  } catch {
    return null;
  }
}

export function readAccordion(store: AccordionStore): AccordionState {
  return parseAccordion(store.read()) ?? initialAccordion();
}

export function writeAccordion(store: AccordionStore, state: AccordionState): void {
  // Empty open sets are not persisted as `[]` — parse treats empty as
  // first-open (all four). Skip the write so a prior meaningful set remains.
  const open = ordered(state.open);
  if (open.length === 0) return;
  store.write(JSON.stringify(open));
}

/** localStorage-backed store; swallows private-mode / quota failures. */
export function localAccordionStore(): AccordionStore {
  return {
    read: () => {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    },
    write: (value) => {
      try {
        localStorage.setItem(STORAGE_KEY, value);
      } catch {
        /* private mode / quota — open set just won't persist */
      }
    },
  };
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

/**
 * Context nudge (#105): ensure `pane` is visible.
 * Multi-open → expand into the set; solo on another pane → switch solo target.
 */
export function nudgePane(state: AccordionState, pane: DockPaneId): AccordionState {
  if (isOpen(state, pane)) return state;
  if (isSolo(state)) return soloPane(state, pane);
  return expandPane(state, pane);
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
