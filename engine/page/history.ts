// consumer: page-model undo/redo stack and every caller that records a reversible edit
// (style panel, content/variables/CMS panels, breakpoints, code window, canvas).
// The one UndoCommand type (#688 D1). Renderer-only — Electron never sees it.

/** A reversible edit on the shared undo stack. Not a shortcut-registry Command. */
export type UndoCommand = {
  /** The row in the undo history list (#762), e.g. "Paste h2". Required so no row is blank. */
  label: string;
  /** Edits sharing a key inside one burst collapse into a single step. */
  coalesceKey?: string | null;
  undo: () => void | Promise<void>;
  redo: () => void | Promise<void>;
};

/** Edits sharing a coalesceKey this close together collapse into one step. */
export const COALESCE_MS = 800;

const coalesceTails = new Map<string, () => void | Promise<void>>();

export function setCoalesceTail(key: string, tail: () => void | Promise<void>): void {
  coalesceTails.set(key, tail);
}

export function takeCoalesceTail(key: string | null | undefined): (() => void | Promise<void>) | undefined {
  if (key == null) return undefined;
  const tail = coalesceTails.get(key);
  coalesceTails.delete(key);
  return tail;
}

const coalesceRedoTails = new Map<string, { at: number; tail: () => void | Promise<void> }>();

export function setCoalesceRedoTail(key: string, tail: () => void | Promise<void>): void {
  coalesceRedoTails.set(key, { at: Date.now(), tail });
}

export function peekCoalesceRedoTail(key: string | null | undefined): (() => void | Promise<void>) | undefined {
  if (key == null) return undefined;
  const entry = coalesceRedoTails.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.at > COALESCE_MS) {
    coalesceRedoTails.delete(key);
    return undefined;
  }
  return entry.tail;
}

/** Wraps a page edit so its one history step covers more (convert's file, #724). */
export type UndoExtender = (edit: UndoCommand) => UndoCommand;

/**
 * The labels on each side of the undo stack, both in the order they happened:
 * `past` ends with the step undo would take back, `future` starts with the one
 * redo would replay. `[...past, ...future]` is the whole timeline and
 * `past.length` is where you stand in it (#761, #762).
 */
export type HistorySteps = { past: readonly string[]; future: readonly string[] };

/** What a pointer surface needs to drive the undo stack: the steps to list and grey out by, and the moves. */
export type HistoryControls = {
  steps: HistorySteps;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  /** Undo or redo one step at a time until `past.length === index`. */
  goTo: (index: number) => Promise<void>;
};
