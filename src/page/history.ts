// consumer: page-model undo/redo stack and every caller that records a reversible edit
// (style panel, content/variables/CMS panels, breakpoints, code window, canvas).
// The one UndoCommand type (#688 D1). Renderer-only — Electron never sees it.

/** A reversible edit on the shared undo stack. Not a shortcut-registry Command. */
export type UndoCommand = {
  label?: string;
  /** Edits sharing a key inside one burst collapse into a single step. */
  coalesceKey?: string | null;
  undo: () => void | Promise<void>;
  redo: () => void | Promise<void>;
};

/** Wraps a page edit so its one history step covers more (convert's file, #724). */
export type UndoExtender = (edit: UndoCommand) => UndoCommand;

/** How many steps sit on each side of the undo stack — enough to grey out a button (#761). */
export type HistoryDepth = { past: number; future: number };

/** What a pointer surface needs to drive the undo stack: the depth to grey out by, and the two moves. */
export type HistoryControls = {
  depth: HistoryDepth;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
};
