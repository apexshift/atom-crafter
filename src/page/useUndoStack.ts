// consumer: usePageModel — the editor's one undo stack, split out of the page hook (#762).
//
// Holds UndoCommands in a ref so handlers read it without a re-render, and
// mirrors their labels into state for the title bar's buttons and Undo history
// list. Page edits (applyMutation / setSource) are tagged so a page switch can
// drop them while style-file and other external commands survive.
import { useCallback, useRef, useState } from 'react';
import { cleanError } from '../shell/cleanError.js';
import type { HistorySteps, UndoCommand } from './history.ts';

const HISTORY_CAP = 100;
const COALESCE_MS = 800;
const EMPTY_STEPS: HistorySteps = { past: [], future: [] };

const sameLabels = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((l, i) => l === b[i]);

export type UndoStackDeps = {
  /** Runs before every undo/redo — usePageModel bumps historyTick so the style panel re-reads. */
  onStep: () => void;
  showToast: (msg: string, kind: 'error') => void;
};

export function useUndoStack({ onStep, showToast }: UndoStackDeps) {
  const depsRef = useRef({ onStep, showToast });
  depsRef.current = { onStep, showToast };

  const historyRef = useRef<{
    past: UndoCommand[];
    future: UndoCommand[];
    lastPush: number;
    lastKey: string | null;
  }>({ past: [], future: [], lastPush: 0, lastKey: null });
  // Commands recorded as page edits. dropPage removes these on page switch.
  const pageCommandsRef = useRef(new WeakSet<UndoCommand>());

  // Labels, not lengths: a coalesced step can relabel in place.
  const [steps, setSteps] = useState<HistorySteps>(EMPTY_STEPS);
  const sync = useCallback(() => {
    const past = historyRef.current.past.map((e) => e.label);
    const future = historyRef.current.future.map((e) => e.label).reverse();
    setSteps((s) => (sameLabels(s.past, past) && sameLabels(s.future, future) ? s : { past, future }));
  }, []);

  const move = useCallback(
    async (dir: 'undo' | 'redo') => {
      depsRef.current.onStep();
      const h = historyRef.current;
      const from = dir === 'undo' ? h.past : h.future;
      const to = dir === 'undo' ? h.future : h.past;
      const entry = from.pop();
      if (!entry) return;
      h.lastKey = null;
      h.lastPush = 0;
      to.push(entry);
      sync();
      try {
        await entry[dir]();
      } catch (err: unknown) {
        depsRef.current.showToast(`Couldn’t ${dir} “${entry.label}”: ${cleanError(err)}`, 'error');
      }
    },
    [sync]
  );
  const undo = useCallback(() => move('undo'), [move]);
  const redo = useCallback(() => move('redo'), [move]);

  // The Undo history list's jump: one step at a time, so every command runs
  // its own undo/redo in order — no step is skipped over. Stops if a step
  // doesn't move the stack (it can't loop on an empty side).
  const goTo = useCallback(
    async (index: number) => {
      const h = historyRef.current;
      const target = Math.max(0, Math.min(index, h.past.length + h.future.length));
      while (h.past.length !== target) {
        const before = h.past.length;
        await (h.past.length > target ? undo() : redo());
        if (h.past.length === before) break;
      }
    },
    [undo, redo]
  );

  // Records an already-performed change. `undo` and `redo` do the work
  // themselves (rewrite the file, restore the entry, rename back). Consecutive
  // commands sharing a coalesceKey inside the same burst collapse into one
  // step — the first one's `undo` (the oldest state) is kept and the newest
  // `redo` and label replace the previous. `page` marks a page edit; page edits
  // only ever coalesce with page edits so a shared key can't mix the two scopes.
  const record = useCallback(
    (cmd: UndoCommand, page = false) => {
      const h = historyRef.current;
      const now = Date.now();
      const prev = h.past[h.past.length - 1];
      const coalesce =
        cmd.coalesceKey != null &&
        cmd.coalesceKey === h.lastKey &&
        now - h.lastPush < COALESCE_MS &&
        prev !== undefined &&
        prev.coalesceKey === cmd.coalesceKey &&
        pageCommandsRef.current.has(prev) === page;
      if (coalesce) {
        prev.redo = cmd.redo;
        prev.label = cmd.label;
      } else {
        // A copy: dropPage identifies page edits by the stored object's identity.
        const entry = { ...cmd };
        h.past.push(entry);
        if (page) pageCommandsRef.current.add(entry);
        if (h.past.length > HISTORY_CAP) h.past.shift();
      }
      h.future = [];
      h.lastKey = cmd.coalesceKey ?? null;
      h.lastPush = now;
      sync();
    },
    [sync]
  );

  const push = useCallback((cmd: UndoCommand) => record(cmd), [record]);

  const dropPage = useCallback(() => {
    const h = historyRef.current;
    const page = pageCommandsRef.current;
    h.past = h.past.filter((e) => !page.has(e));
    h.future = h.future.filter((e) => !page.has(e));
    h.lastKey = null;
    h.lastPush = 0;
    sync();
  }, [sync]);

  const canUndo = useCallback(() => historyRef.current.past.length > 0, []);
  const canRedo = useCallback(() => historyRef.current.future.length > 0, []);

  return { steps, undo, redo, goTo, record, push, dropPage, canUndo, canRedo };
}
