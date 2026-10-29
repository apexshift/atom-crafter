// consumer: Compositor enter/leave IDE orchestration (#590/#591); injectable I/O.
// IDE mode controller: enter / clean-leave, seed buffer, dirty tracking, Cmd+S.
// Flush, reload, and file I/O are injected so tests use fakes; mode and buffers
// live here so leave can await reload before flipping (ADR 0009 / 0013).

import { cleanError } from '../shell/cleanError.ts';
import { languageForPath } from './languageForPath.ts';

export type EditorMode = 'visual' | 'ide';

export type IdeModeResult =
  | { ok: true }
  | { ok: false; error: string };

export type IdeBufferView = {
  path: string;
  text: string;
  dirty: boolean;
  language: string;
};

export type EnterIdeOptions = {
  /** Absolute path of the canvas page to open as the sole buffer. Missing → empty. */
  seedPath?: string | null;
};

export type IdeModeControllerDeps = {
  /** Flush pending Visual writes (e.g. page-model dirty save). */
  flushVisual: () => Promise<void>;
  /** Reload the page model from disk before returning to Visual. */
  reloadPageModel: () => Promise<void>;
  /** Read a project file's text (absolute path). */
  readFile: (path: string) => Promise<string>;
  /** Write a project file's text (absolute path). Disk save only — not page-model sync. */
  writeFile: (path: string, text: string) => Promise<void>;
};

type BufferState = {
  path: string;
  text: string;
  diskText: string;
};

export type IdeModeController = {
  getMode(): EditorMode;
  subscribe(listener: () => void): () => void;
  enterIde(options?: EnterIdeOptions): Promise<IdeModeResult>;
  leaveClean(): Promise<IdeModeResult>;
  /** Drop to Visual without reload — used when the project closes. */
  resetToVisual(): void;
  getActiveBuffer(): IdeBufferView | null;
  getBuffers(): IdeBufferView[];
  hasDirtyBuffers(): boolean;
  setActiveText(text: string): void;
  saveActive(): Promise<IdeModeResult>;
};

function toView(buf: BufferState): IdeBufferView {
  return {
    path: buf.path,
    text: buf.text,
    dirty: buf.text !== buf.diskText,
    language: languageForPath(buf.path),
  };
}

export function createIdeModeController(
  deps: IdeModeControllerDeps,
): IdeModeController {
  let mode: EditorMode = 'visual';
  let activePath: string | null = null;
  let buffers = new Map<string, BufferState>();
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const setMode = (next: EditorMode) => {
    if (mode === next) return;
    mode = next;
    notify();
  };

  const clearBuffers = () => {
    buffers = new Map();
    activePath = null;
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

    async enterIde(options = {}) {
      if (mode === 'ide') return { ok: true };
      try {
        await deps.flushVisual();
      } catch (err) {
        return { ok: false, error: cleanError(err) };
      }

      clearBuffers();
      const seed = options.seedPath ?? null;
      if (seed) {
        try {
          const text = await deps.readFile(seed);
          buffers.set(seed, { path: seed, text, diskText: text });
          activePath = seed;
        } catch {
          // Missing / unreadable seed → empty editor (spec #591).
        }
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
      clearBuffers();
      setMode('visual');
      return { ok: true };
    },

    resetToVisual() {
      clearBuffers();
      setMode('visual');
    },

    getActiveBuffer() {
      if (!activePath) return null;
      const buf = buffers.get(activePath);
      return buf ? toView(buf) : null;
    },

    getBuffers() {
      return [...buffers.values()].map(toView);
    },

    hasDirtyBuffers() {
      for (const buf of buffers.values()) {
        if (buf.text !== buf.diskText) return true;
      }
      return false;
    },

    setActiveText(text) {
      if (!activePath) return;
      const buf = buffers.get(activePath);
      if (!buf || buf.text === text) return;
      buffers.set(activePath, { ...buf, text });
      notify();
    },

    async saveActive() {
      if (!activePath) return { ok: true };
      const buf = buffers.get(activePath);
      if (!buf) return { ok: true };
      if (buf.text === buf.diskText) return { ok: true };
      try {
        await deps.writeFile(buf.path, buf.text);
      } catch (err) {
        return { ok: false, error: cleanError(err) };
      }
      buffers.set(activePath, { ...buf, diskText: buf.text });
      notify();
      return { ok: true };
    },
  };
}
