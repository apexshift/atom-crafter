// consumer: canvas Zustand store — active breakpoint, project breakpoints, canvas reports, and breakpoint engine actions.

import { create } from 'zustand';
import { useEffect } from 'react';
import { ipc } from '../ipc/ipc';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import type { Breakpoint } from '../breakpoints/breakpointEditing.ts';
import {
  deleteBreakpoint,
  pauseBreakpoint,
  setBaseBreakpoint,
} from '../breakpoints/breakpointEditing.ts';
import { confirmDialog } from '../ui/ConfirmDialog.tsx';
import { cleanError } from '../shell/cleanError.js';
import {
  measureDeleteImpact,
  runDeleteBreakpoint,
  runPauseToggle,
  runSetBase,
} from '../breakpoints/runBreakpointAction.ts';
import { installIframeDismissBridge } from '../ui/iframeDismissBridge.js';
import type { UndoCommand } from '../page/history.ts';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AppSpacingHover = {
  kind: 'padding' | 'margin' | 'gap';
  sides?: readonly string[] | null;
  labels?: Record<string, string>;
};

export type NodeStatesMap = {
  hidden?: Iterable<string>;
  inert?: Iterable<string>;
  [key: string]: unknown;
} | null;

export type NodeClassesMap = Record<string, string[] | undefined> | null;
export type RenderedPathsSet = ReadonlySet<string> | string[] | null;

export type CanvasStoreDeps = {
  pushCommand: (cmd: UndoCommand) => void;
  showToast: (msg: string, kind?: string) => void;
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export interface CanvasStore {
  /** Which breakpoint the canvas shows: a project breakpoint id, or one of the
   *  breakpoint view-modes — "canvas" (All: every breakpoint at once) or
   *  "custom" (a dragged/typed width). View-modes are canvas state only; they
   *  are never project breakpoints and never written to disk. */
  activeBreakpoint: string;
  breakpoints: Breakpoint[];
  renderedPaths: RenderedPathsSet;
  nodeStates: NodeStatesMap;
  nodeClasses: NodeClassesMap;
  spacingHover: AppSpacingHover | null;
  refreshKey: number;
  canvasSeq: number;

  _deps: CanvasStoreDeps | null;

  wire: (deps: CanvasStoreDeps) => void;
  setActiveBreakpoint: (id: string) => void;
  setBreakpoints: (bp: Breakpoint[]) => void;
  updateBreakpoints: (next: Breakpoint[]) => void;
  setRenderedPaths: (paths: RenderedPathsSet) => void;
  setNodeStates: (states: NodeStatesMap) => void;
  setNodeClasses: (classes: NodeClassesMap) => void;
  clearReports: () => void;
  setSpacingHover: (hover: AppSpacingHover | null) => void;
  setRefreshKey: (fn: (k: number) => number) => void;
  bumpCanvasSeq: () => void;

  setBaseBreakpointAction: (id: string) => Promise<void>;
  pauseBreakpointAction: (id: string, paused: boolean) => Promise<void>;
  deleteBreakpointAction: (id: string) => Promise<void>;
}

export const useCanvasStore = create<CanvasStore>()((set, get) => ({
  activeBreakpoint: 'desktop',
  breakpoints: DEFAULT_BREAKPOINTS,
  renderedPaths: null,
  nodeStates: null,
  nodeClasses: null,
  spacingHover: null,
  refreshKey: 0,
  canvasSeq: 0,
  _deps: null,

  wire(deps) { set({ _deps: deps }); },
  setActiveBreakpoint(activeBreakpoint) { set({ activeBreakpoint }); },
  setBreakpoints(breakpoints) { set({ breakpoints }); },
  updateBreakpoints(next) {
    const { breakpoints: before, _deps } = get();
    set({ breakpoints: next });
    ipc.breakpoints.write({ breakpoints: next });
    if (_deps && before !== next) {
      _deps.pushCommand({
        label: 'update breakpoints',
        coalesceKey: 'breakpoints',
        undo: async () => {
          useCanvasStore.setState({ breakpoints: before });
          await ipc.breakpoints.write({ breakpoints: before });
        },
        redo: async () => {
          useCanvasStore.setState({ breakpoints: next });
          await ipc.breakpoints.write({ breakpoints: next });
        },
      });
    }
  },
  setRenderedPaths(renderedPaths) { set({ renderedPaths }); },
  setNodeStates(nodeStates) { set({ nodeStates }); },
  setNodeClasses(nodeClasses) { set({ nodeClasses }); },
  clearReports() { set({ renderedPaths: null, nodeStates: null, nodeClasses: null }); },
  setSpacingHover(spacingHover) { set({ spacingHover }); },
  setRefreshKey(fn) { set((s) => ({ refreshKey: fn(s.refreshKey) })); },
  bumpCanvasSeq() { set((s) => ({ canvasSeq: s.canvasSeq + 1 })); },

  async setBaseBreakpointAction(id) {
    const { breakpoints, _deps } = get();
    if (!_deps) return;
    const next = setBaseBreakpoint(breakpoints, id);
    if (next === breakpoints) return;
    const label = next.find((bp) => bp.id === id)?.label ?? id;
    try {
      const result = await runSetBase(breakpoints, next, label);
      set({ breakpoints: result.breakpoints });
      if (result.command) _deps.pushCommand(result.command);
      if (result.toast) _deps.showToast(result.toast.msg, result.toast.kind);
    } catch (err) {
      _deps.showToast(cleanError(err), 'error');
    }
  },

  async pauseBreakpointAction(id, paused) {
    const { breakpoints, _deps } = get();
    if (!_deps) return;
    const next = pauseBreakpoint(breakpoints, id, paused);
    if (next === breakpoints) return;
    try {
      const result = await runPauseToggle(breakpoints, next);
      set({ breakpoints: result.breakpoints });
      if (result.command) _deps.pushCommand(result.command);
    } catch (err) {
      _deps.showToast(cleanError(err), 'error');
    }
  },

  async deleteBreakpointAction(id) {
    const { breakpoints, activeBreakpoint, _deps } = get();
    if (!_deps) return;
    const target = breakpoints.find((bp) => bp.id === id);
    if (!target || target.base) return;
    const next = deleteBreakpoint(breakpoints, id);
    if (next === breakpoints) return;
    try {
      const impact = await measureDeleteImpact(id);
      const scope =
        impact.files === 0
          ? 'No compiled styles reference this breakpoint.'
          : `Affects ${impact.rules} rule${impact.rules === 1 ? '' : 's'} across ${impact.files} file${impact.files === 1 ? '' : 's'}.`;
      if (
        !(await confirmDialog({
          title: `Delete ${target.label}?`,
          body: `${scope} This cannot be merged into another breakpoint — one Undo restores every touched file.`,
          confirmLabel: 'Delete',
          danger: true,
        }))
      ) {
        return;
      }
      const result = await runDeleteBreakpoint(breakpoints, next, id);
      set({ breakpoints: result.breakpoints });
      if (result.command) _deps.pushCommand(result.command);
      if (activeBreakpoint === id) {
        const base =
          result.breakpoints.find((bp) => bp.base) ?? result.breakpoints[0];
        if (base) set({ activeBreakpoint: base.id });
      }
    } catch (err) {
      _deps.showToast(cleanError(err), 'error');
    }
  },
}));

// Compositor render selectors (#692). Each returns a primitive or the store's
// own reference so Zustand's default === does not false-fire.
export const selectActiveBreakpoint = (s: CanvasStore) => s.activeBreakpoint;
export const selectBreakpoints = (s: CanvasStore) => s.breakpoints;
export const selectRenderedPaths = (s: CanvasStore) => s.renderedPaths;
export const selectNodeStates = (s: CanvasStore) => s.nodeStates;
export const selectNodeClasses = (s: CanvasStore) => s.nodeClasses;
export const selectSpacingHover = (s: CanvasStore) => s.spacingHover;
export const selectRefreshKey = (s: CanvasStore) => s.refreshKey;
export const selectCanvasSeq = (s: CanvasStore) => s.canvasSeq;

// ---------------------------------------------------------------------------
// Companion effects hook
// ---------------------------------------------------------------------------

export function useCanvasStoreEffects({ projectPath }: { projectPath: string | undefined }) {
  // Load breakpoints from disk on project open and correct the active breakpoint to the base.
  useEffect(() => {
    if (!projectPath) return undefined;
    let live = true;
    ipc.breakpoints.read().then((r) => {
      if (!live || !r.ok || !Array.isArray(r.value) || !r.value.length) return;
      const bps = r.value as Breakpoint[];
      const base = bps.find((bp) => bp.base) ?? bps[0];
      useCanvasStore.setState({ breakpoints: bps, activeBreakpoint: base.id });
    });
    return () => { live = false; };
  }, [projectPath]);

  // Bridge: clicks inside the canvas iframe dismiss open popovers.
  useEffect(() => installIframeDismissBridge(), []);
}
