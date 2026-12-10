// consumer: Compositor enter/leave IDE orchestration (#590–#594); injectable I/O.
// IDE mode controller: enter / leave (clean, Apply, Discard), tabs, dirty tracking, Cmd+S, session, CRUD.
// Flush, reload, file I/O, and session storage are injected so tests use fakes;
// mode and buffers live here so leave can await reload before flipping (ADR 0009 / 0013).

import { cleanError } from '../../app/cleanError.ts';
import { isPathOrUnder, retargetUnder } from './fileTreeOps.ts';
import { languageForPath } from './languageForPath.ts';

export type EditorMode = 'visual' | 'ide';

export type IdeModeResult =
  | { ok: true }
  | { ok: false; error: string };

export type LeaveIdeOptions = {
  /** Required when buffers are dirty: apply writes them all then reloads; discard reloads without writing. */
  action?: 'apply' | 'discard';
};

export type LeaveIdeResult =
  | { ok: true }
  | { ok: false; reason: 'dirty'; dirtyPaths: string[] }
  | { ok: false; reason: 'write' | 'reload'; error: string };

/** Leave-IDE banner: page-model reload failed; `applied` → dirty buffers were written first. */
export type IdeLeaveError = { message: string; applied: boolean };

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
  /** File tree shows every project file, not just src / public / docs. */
  showAllFiles?: boolean;
  panelOpen?: boolean;
  panelHeight?: number;
};

export type EnterIdeOptions = {
  /** Absolute path of the canvas page — always opened and made active. Missing → skipped. */
  seedPath?: string | null;
};

export type CloseTabOptions = {
  /** Required when the buffer is dirty: save writes then closes; discard closes without writing. */
  action?: 'save' | 'discard';
};

export type DeletePathOptions = {
  /** Required when any affected open buffer is dirty — discard those buffers then delete. */
  discardDirty?: boolean;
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
  /** Create a directory (absolute path). */
  mkdir: (path: string) => Promise<void>;
  /** Rename a file or directory (absolute paths). */
  rename: (from: string, to: string) => Promise<void>;
  /** Remove a file or directory tree (absolute path). */
  remove: (path: string) => Promise<void>;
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
  /**
   * Leave IDE (Apply-on-exit, ADR 0013). Clean → reload then Visual. Dirty with no
   * action → `reason: 'dirty'` and nothing changes (Cancel is not calling again).
   * Reload failure stays in IDE and raises the leave error banner.
   */
  leaveIde(options?: LeaveIdeOptions): Promise<LeaveIdeResult>;
  /** Banner after a failed page-model reload on leave; null when none. */
  getLeaveError(): IdeLeaveError | null;
  dismissLeaveError(): void;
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
  /** Create an empty file on disk and open it as the active tab. */
  createFile(path: string): Promise<IdeModeResult>;
  /** Create a directory on disk (no tab). */
  createFolder(path: string): Promise<IdeModeResult>;
  /** Rename on disk and retarget any open tabs for that path (or under it). */
  renamePath(from: string, to: string): Promise<IdeModeResult>;
  /** Delete on disk; dirty open buffers require discardDirty. Closes affected tabs. */
  deletePath(path: string, options?: DeletePathOptions): Promise<CloseTabResult>;
  getShowAllFiles(): boolean;
  setShowAllFiles(showAll: boolean): void;
  getPanelOpen(): boolean;
  setPanelOpen(open: boolean): void;
  getPanelHeight(): number | null;
  setPanelHeight(height: number): void;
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
  let showAllFiles = false;
  let panelOpen = false;
  let panelHeight: number | null = null;
  let leaveError: IdeLeaveError | null = null;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const setMode = (next: EditorMode) => {
    if (mode === next) return;
    mode = next;
    notify();
  };

  const isDirty = (buf: BufferState) => buf.text !== buf.diskText;

  const dirtyPaths = () =>
    tabOrder.filter((path) => {
      const buf = buffers.get(path);
      return buf != null && isDirty(buf);
    });

  const setLeaveError = (next: IdeLeaveError | null) => {
    if (leaveError === next) return;
    leaveError = next;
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
    if (showAllFiles) state.showAllFiles = true;
    if (panelOpen) state.panelOpen = true;
    if (panelHeight !== null) state.panelHeight = panelHeight;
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
      showAllFiles = false;
      panelOpen = false;
      panelHeight = null;

      const session = deps.readSession();
      if (session) {
        showAllFiles = session.showAllFiles === true;
        panelOpen = session.panelOpen === true;
        panelHeight = typeof session.panelHeight === 'number' ? session.panelHeight : null;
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
      }

      // Always land on the canvas page — the file being edited in Visual — as
      // the active tab: kept in place if restored, else appended. A missing
      // page leaves the restored tabs (or the empty editor) as they were.
      const seed = options.seedPath ?? null;
      if (seed && (buffers.has(seed) || (await loadBuffer(seed)))) {
        if (!tabOrder.includes(seed)) tabOrder.push(seed);
        activePath = seed;
      }

      persistSession();
      setMode('ide');
      return { ok: true };
    },

    async leaveIde(options = {}) {
      if (mode === 'visual') return { ok: true };

      const dirty = dirtyPaths();
      if (dirty.length > 0 && !options.action) {
        return { ok: false, reason: 'dirty', dirtyPaths: dirty };
      }

      if (options.action === 'apply') {
        for (const path of dirty) {
          const buf = buffers.get(path);
          if (!buf) continue;
          try {
            await deps.writeFile(path, buf.text);
          } catch (err) {
            // Earlier buffers in this loop are now clean — let tabs drop their dot.
            notify();
            return { ok: false, reason: 'write', error: cleanError(err) };
          }
          buffers.set(path, { ...buf, diskText: buf.text });
        }
      }

      try {
        await deps.reloadPageModel();
      } catch (err) {
        const error = cleanError(err);
        setLeaveError({ message: error, applied: options.action === 'apply' });
        return { ok: false, reason: 'reload', error };
      }
      setLeaveError(null);
      clearBuffers();
      setMode('visual');
      return { ok: true };
    },

    getLeaveError() {
      return leaveError;
    },

    dismissLeaveError() {
      setLeaveError(null);
    },

    resetToVisual() {
      setLeaveError(null);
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
      return dirtyPaths().length > 0;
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
      // Hard single-file limit: auto-save any dirty buffers then close all others.
      for (const [p, buf] of buffers) {
        if (buf.text !== buf.diskText) {
          try {
            await deps.writeFile(buf.path, buf.text);
          } catch (err) {
            return { ok: false, error: cleanError(err) };
          }
        }
        removeTab(p);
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

    async createFile(path) {
      if (buffers.has(path)) {
        return this.openTab(path);
      }
      try {
        await deps.readFile(path);
        return { ok: false, error: 'Something with that name already exists.' };
      } catch {
        /* missing — create */
      }
      try {
        await deps.writeFile(path, '');
      } catch (err) {
        return { ok: false, error: cleanError(err) };
      }
      return this.openTab(path);
    },

    async createFolder(path) {
      try {
        await deps.mkdir(path);
      } catch (err) {
        return { ok: false, error: cleanError(err) };
      }
      return { ok: true };
    },

    async renamePath(from, to) {
      if (from === to) return { ok: true };
      try {
        await deps.rename(from, to);
      } catch (err) {
        return { ok: false, error: cleanError(err) };
      }

      const nextBuffers = new Map<string, BufferState>();
      const nextOrder: string[] = [];
      for (const oldPath of tabOrder) {
        const mapped = retargetUnder(oldPath, from, to) ?? oldPath;
        const buf = buffers.get(oldPath);
        if (!buf) continue;
        nextBuffers.set(mapped, { ...buf, path: mapped });
        nextOrder.push(mapped);
      }
      buffers = nextBuffers;
      tabOrder = nextOrder;
      if (activePath) {
        activePath = retargetUnder(activePath, from, to) ?? activePath;
      }
      persistSession();
      notify();
      return { ok: true };
    },

    async deletePath(path, options = {}) {
      const affected = tabOrder.filter((p) => isPathOrUnder(p, path));
      const dirtyAffected = affected.filter((p) => {
        const buf = buffers.get(p);
        return buf != null && buf.text !== buf.diskText;
      });
      if (dirtyAffected.length > 0 && !options.discardDirty) {
        return { ok: false, reason: 'dirty' };
      }

      try {
        await deps.remove(path);
      } catch (err) {
        return { ok: false, error: cleanError(err) };
      }

      for (const p of [...affected]) {
        removeTab(p);
      }
      persistSession();
      notify();
      return { ok: true };
    },

    getShowAllFiles() {
      return showAllFiles;
    },

    setShowAllFiles(showAll) {
      if (showAllFiles === showAll) return;
      showAllFiles = showAll;
      persistSession();
      notify();
    },

    getPanelOpen() {
      return panelOpen;
    },

    setPanelOpen(open) {
      if (panelOpen === open) return;
      panelOpen = open;
      persistSession();
      notify();
    },

    getPanelHeight() {
      return panelHeight;
    },

    setPanelHeight(height) {
      if (panelHeight === height) return;
      panelHeight = height;
      persistSession();
      notify();
    },
  };
}
