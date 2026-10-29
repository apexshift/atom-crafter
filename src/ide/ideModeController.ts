// consumer: Compositor enter/leave IDE orchestration (#590–#592); injectable I/O.
// IDE mode controller: enter / clean-leave, tabs, dirty tracking, Cmd+S, session.
// Flush, reload, file I/O, and session storage are injected so tests use fakes;
// mode and buffers live here so leave can await reload before flipping (ADR 0009 / 0013).

import { cleanError } from '../shell/cleanError.ts';
import { languageForPath } from './languageForPath.ts';

export type EditorMode = 'visual' | 'ide';

export type IdeModeResult =
  | { ok: true }
  | { ok: false; error: string };

export type CloseTabResult =
  | { ok: true }
  | { ok: false; reason: 'dirty' }
  | { ok: false; error: string };

export type IdeBufferView = {
  path: string;
  text: string;
  dirty: boolean;
  language: string;
};

/** Persisted IDE chrome — paths only; never dirty buffer text. */
export type IdeSessionState = {
  tabs: string[];
  active: string | null;
  treeWidth?: number;
};

export type EnterIdeOptions = {
  /** Absolute path of the canvas page to open when no session exists. Missing → empty. */
  seedPath?: string | null;
};

export type CloseTabOptions = {
  /** Required when the buffer is dirty: save writes then closes; discard closes without writing. */
  action?: 'save' | 'discard';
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
  /** Load per-project IDE session chrome (or null on first visit). */
  readSession: () => IdeSessionState | null;
  /** Persist session chrome on every tab / width change. */
  writeSession: (state: IdeSessionState) => void;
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
  openTab(path: string): Promise<IdeModeResult>;
  activateTab(path: string): void;
  closeTab(path: string, options?: CloseTabOptions): Promise<CloseTabResult>;
  getTreeWidth(): number | null;
  setTreeWidth(width: number): void;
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
  let tabOrder: string[] = [];
  let buffers = new Map<string, BufferState>();
  let treeWidth: number | null = null;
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
    tabOrder = [];
    activePath = null;
  };

  const sessionSnapshot = (): IdeSessionState => {
    const state: IdeSessionState = {
      tabs: [...tabOrder],
      active: activePath,
    };
    if (treeWidth != null) state.treeWidth = treeWidth;
    return state;
  };

  const persistSession = () => {
    deps.writeSession(sessionSnapshot());
  };

  const removeTab = (path: string) => {
    const idx = tabOrder.indexOf(path);
    buffers.delete(path);
    if (idx < 0) return;
    tabOrder = tabOrder.filter((p) => p !== path);
    if (activePath !== path) return;
    const next = tabOrder[idx] ?? tabOrder[idx - 1] ?? null;
    activePath = next;
  };

  const loadBuffer = async (path: string): Promise<boolean> => {
    try {
      const text = await deps.readFile(path);
      buffers.set(path, { path, text, diskText: text });
      return true;
    } catch {
      return false;
    }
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
      treeWidth = null;

      const session = deps.readSession();
      if (session) {
        if (typeof session.treeWidth === 'number') {
          treeWidth = session.treeWidth;
        }
        for (const path of session.tabs) {
          if (buffers.has(path)) continue;
          const ok = await loadBuffer(path);
          if (ok) tabOrder.push(path);
        }
        if (session.active && buffers.has(session.active)) {
          activePath = session.active;
        } else {
          activePath = tabOrder[0] ?? null;
        }
      } else {
        const seed = options.seedPath ?? null;
        if (seed) {
          const ok = await loadBuffer(seed);
          if (ok) {
            tabOrder = [seed];
            activePath = seed;
          }
        }
      }

      persistSession();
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
      return tabOrder
        .map((path) => buffers.get(path))
        .filter((buf): buf is BufferState => !!buf)
        .map(toView);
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

    async openTab(path) {
      if (buffers.has(path)) {
        if (activePath !== path) {
          activePath = path;
          persistSession();
          notify();
        }
        return { ok: true };
      }
      const ok = await loadBuffer(path);
      if (!ok) {
        return { ok: false, error: `Couldn't open ${path}` };
      }
      tabOrder = [...tabOrder, path];
      activePath = path;
      persistSession();
      notify();
      return { ok: true };
    },

    activateTab(path) {
      if (!buffers.has(path) || activePath === path) return;
      activePath = path;
      persistSession();
      notify();
    },

    async closeTab(path, options = {}) {
      const buf = buffers.get(path);
      if (!buf) return { ok: true };

      const dirty = buf.text !== buf.diskText;
      if (dirty && options.action !== 'save' && options.action !== 'discard') {
        return { ok: false, reason: 'dirty' };
      }

      if (dirty && options.action === 'save') {
        try {
          await deps.writeFile(buf.path, buf.text);
        } catch (err) {
          return { ok: false, error: cleanError(err) };
        }
      }

      removeTab(path);
      persistSession();
      notify();
      return { ok: true };
    },

    getTreeWidth() {
      return treeWidth;
    },

    setTreeWidth(width) {
      if (treeWidth === width) return;
      treeWidth = width;
      persistSession();
      notify();
    },
  };
}
