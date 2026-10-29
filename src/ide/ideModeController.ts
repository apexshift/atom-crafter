// consumer: Compositor enter/leave IDE orchestration (#590); injectable flush + reload.
// IDE mode controller: enter / clean-leave the Compositor calls. Flush and
// page-model reload are injected so tests use fakes; mode lives here so leave
// can await reload before flipping (ADR 0009 / 0013).

import { cleanError } from '../shell/cleanError.ts';

export type EditorMode = 'visual' | 'ide';

export type IdeModeResult =
  | { ok: true }
  | { ok: false; error: string };

export type IdeModeControllerDeps = {
  /** Flush pending Visual writes (e.g. page-model dirty save). */
  flushVisual: () => Promise<void>;
  /** Reload the page model from disk before returning to Visual. */
  reloadPageModel: () => Promise<void>;
};

export type IdeModeController = {
  getMode(): EditorMode;
  subscribe(listener: () => void): () => void;
  enterIde(): Promise<IdeModeResult>;
  leaveClean(): Promise<IdeModeResult>;
  /** Drop to Visual without reload — used when the project closes. */
  resetToVisual(): void;
};

export function createIdeModeController(
  deps: IdeModeControllerDeps,
): IdeModeController {
  let mode: EditorMode = 'visual';
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const setMode = (next: EditorMode) => {
    if (mode === next) return;
    mode = next;
    notify();
  };

  return {
    getMode() {
      return mode;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async enterIde() {
      if (mode === 'ide') return { ok: true };
      try {
        await deps.flushVisual();
      } catch (err) {
        return { ok: false, error: cleanError(err) };
      }
      setMode('ide');
      return { ok: true };
    },

    async leaveClean() {
      if (mode === 'visual') return { ok: true };
      try {
        await deps.reloadPageModel();
      } catch (err) {
        return { ok: false, error: cleanError(err) };
      }
      setMode('visual');
      return { ok: true };
    },

    resetToVisual() {
      setMode('visual');
    },
  };
}
