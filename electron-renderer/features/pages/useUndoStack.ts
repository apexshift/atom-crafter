// consumer: usePageModel — the editor's one undo stack, split out of the page hook (#762).
//
// Holds UndoCommands in a ref so handlers read it without a re-render, and
// mirrors their labels into state for the preview toolbar's buttons and Undo history
// list. Page edits (applyMutation / setSource) are tagged so a page switch can
// drop them while style-file and other external commands survive.
import { useCallback, useRef, useState } from 'react';
import { cleanError } from '../../app/cleanError.js';
import { COALESCE_MS, peekCoalesceRedoTail, takeCoalesceTail, type HistorySteps, type UndoCommand } from '../../../engine/page/history.ts';

const HISTORY_CAP = 100;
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

  // One step. Resolves false when there was nothing to move or the step threw
  // (the entry still crosses over, as it always has — a toast says it failed).
  const step = useCallback(
    async (dir: 'undo' | 'redo'): Promise<boolean> => {
      depsRef.current.onStep();
      const h = historyRef.current;
      const from = dir === 'undo' ? h.past : h.future;
      const to = dir === 'undo' ? h.future : h.past;
      const entry = from.pop();
      if (!entry) return false;
      h.lastKey = null;
      h.lastPush = 0;
      to.push(entry);
      sync();
      try {
        await entry[dir]();
        return true;
      } catch (err: unknown) {
        depsRef.current.showToast(`Couldn’t ${dir} “${entry.label}”: ${cleanError(err)}`, 'error');
        return false;
      }
    },
    [sync]
  );

  // Every move goes through one queue, so a ⌘Z pressed while a history jump is
  // still writing files waits its turn instead of running alongside it.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(job, job);
    queueRef.current = run.catch(() => {});
    return run;
  }, []);

  const undo = useCallback(() => enqueue(() => step('undo')).then(() => {}), [enqueue, step]);
  const redo = useCallback(() => enqueue(() => step('redo')).then(() => {}), [enqueue, step]);

  // The Undo history list's jump: one step at a time, so every command runs
  // its own undo/redo in order — no step is skipped over. Stops at a step that
  // fails, so it never lands "on" a row whose change wasn't really reversed.
  const goTo = useCallback(
    (index: number) =>
      enqueue(async () => {
        const h = historyRef.current;
        const target = Math.max(0, Math.min(index, h.past.length + h.future.length));
        while (h.past.length !== target) {
          if (!(await step(h.past.length > target ? 'undo' : 'redo'))) break;
        }
      }),
    [enqueue, step]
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
        const older = prev.undo;
        const tail = takeCoalesceTail(cmd.coalesceKey);
        prev.undo = tail
          ? async () => {
              await older();
              await tail();
            }
          : older;
        const redoTail = peekCoalesceRedoTail(cmd.coalesceKey);
        prev.redo = redoTail
          ? async () => {
              await cmd.redo();
              await redoTail();
            }
          : cmd.redo;
        prev.label = cmd.label;
      } else {
        takeCoalesceTail(cmd.coalesceKey);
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
