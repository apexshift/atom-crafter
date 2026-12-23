// consumer: canvas Zustand store — active breakpoint, project breakpoints, canvas reports, and breakpoint engine actions.

import { create } from 'zustand';
import { useExternalSync, useSubscription } from '../../framework';
import { ipc } from '../../platform/ipc';
import { DEFAULT_BREAKPOINTS, baseBreakpoint, isValidBreakpointList } from '../../../shared/breakpoints.ts';
import type { ActiveBreakpoint, ProjectBreakpointId } from '../../app/canvas/activeBreakpoint.ts';
import { isEnteringAll } from '../../app/canvas/generationReport.ts';
import { confirmDialog } from '../../primitives/ui/ConfirmDialog.tsx';
import { cleanError } from '../../app/cleanError.js';
import {
  deleteBreakpoint,
  describeBreakpointChange,
  measureDeleteImpact,
  measureRecompileImpact,
  mediaAttributionChanged,
  pauseBreakpoint,
  runDeleteBreakpoint,
  runMediaAffectingUpdate,
  runPauseToggle,
  runSetBase,
  setBaseBreakpoint,
  type Breakpoint,
} from '../../app/canvasBreakpoints.ts';
import { installIframeDismissBridge } from '../../primitives/ui/iframeDismissBridge.js';
import { COALESCE_MS, type UndoCommand } from '../../../engine/page/history.ts';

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
export type NodeTagsMap = Record<string, string | undefined> | null;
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
   *  breakpoint view-modes (see activeBreakpoint.ts). View-modes are canvas
   *  state only; they are never project breakpoints and never written to disk. */
  activeBreakpoint: ActiveBreakpoint;
  breakpoints: Breakpoint[];
  renderedPaths: RenderedPathsSet;
  nodeStates: NodeStatesMap;
  nodeClasses: NodeClassesMap;
  nodeTags: NodeTagsMap;
  spacingHover: AppSpacingHover | null;
  refreshKey: number;
  canvasSeq: number;
  canvasHiddenIds: ReadonlySet<string>;
  showSiteHidden: boolean;

  _deps: CanvasStoreDeps | null;

  wire: (deps: CanvasStoreDeps) => void;
  setActiveBreakpoint: (id: ActiveBreakpoint) => void;
  /** Show the base breakpoint of the breakpoints the store holds. On project
   *  open that is still the previous list until the project's own loads from
   *  disk, which corrects it again (useCanvasStoreEffects). */
  showBaseBreakpoint: () => void;
  setBreakpoints: (bp: Breakpoint[]) => void;
  updateBreakpoints: (next: Breakpoint[]) => void;
  setRenderedPaths: (paths: RenderedPathsSet) => void;
  setNodeStates: (states: NodeStatesMap) => void;
  setNodeClasses: (classes: NodeClassesMap) => void;
  setNodeTags: (tags: NodeTagsMap) => void;
  clearReports: () => void;
  setSpacingHover: (hover: AppSpacingHover | null) => void;
  setRefreshKey: (fn: (k: number) => number) => void;
  bumpCanvasSeq: () => void;
  hideOnCanvas: (ids: readonly string[]) => void;
  showOnCanvas: (ids: readonly string[]) => void;
  clearCanvasHidden: () => void;
  setShowSiteHidden: (on: boolean) => void;
  toggleShowSiteHidden: () => void;
  resetHideSession: () => void;

  setBaseBreakpointAction: (id: ProjectBreakpointId) => Promise<void>;
  pauseBreakpointAction: (id: ProjectBreakpointId, paused: boolean) => Promise<void>;
  deleteBreakpointAction: (id: ProjectBreakpointId) => Promise<void>;
}

/** The base breakpoint's id, or the first entry's for a list with none flagged
 *  (the store never throws over a hand-edited breakpoints file). */
function baseIdOf(list: Breakpoint[]): ProjectBreakpointId | undefined {
  return (list.find((bp) => bp.base) ?? list[0])?.id;
}

const EMPTY_HIDDEN_IDS: ReadonlySet<string> = new Set();

// The breakpoint edit burst in progress, for its undo history label (#762).
let burst: { from: Breakpoint[]; to: Breakpoint[]; at: number } | null = null;

export const useCanvasStore = create<CanvasStore>()((set, get) => ({
  activeBreakpoint: baseBreakpoint(DEFAULT_BREAKPOINTS).id,
  breakpoints: DEFAULT_BREAKPOINTS,
  renderedPaths: null,
  nodeStates: null,
  nodeClasses: null,
  nodeTags: null,
  spacingHover: null,
  refreshKey: 0,
  canvasSeq: 0,
  canvasHiddenIds: EMPTY_HIDDEN_IDS,
  showSiteHidden: false,
  _deps: null,

  wire(deps) { set({ _deps: deps }); },
  setActiveBreakpoint(activeBreakpoint) {
    const prev = get().activeBreakpoint;
    // The single-frame answer belongs to the width that was open. All reads
    // the base-width frame, which has not reported yet.
    set(isEnteringAll(prev, activeBreakpoint)
      ? { activeBreakpoint, nodeStates: null }
      : { activeBreakpoint });
  },
  showBaseBreakpoint() {
    const baseId = baseIdOf(get().breakpoints);
    if (baseId) set({ activeBreakpoint: baseId });
  },
  setBreakpoints(breakpoints) { set({ breakpoints }); },
  updateBreakpoints(next) {
    const { breakpoints: before, _deps } = get();
    // Refuse invalid lists before touching memory or disk (#792) — duplicate
    // maxWidth / missing base / reserved ids never become the live list.
    if (!isValidBreakpointList(next)) {
      _deps?.showToast(
        'Breakpoint list not saved — each width must be unique, with exactly one base.',
        'error',
      );
      return;
    }
    // Width / reorder / neighbor media changes recompile model CSS (#793).
    if (_deps && mediaAttributionChanged(before, next)) {
      void (async () => {
        try {
          const impact = await measureRecompileImpact();
          if (impact.files > 0) {
            const ok = await confirmDialog({
              title: 'Update compiled styles?',
              body:
                `This change updates @media queries in ${impact.files} compiled Atom Crafter style file${impact.files === 1 ? '' : 's'}. ` +
                'Hand-authored @media is left alone.',
              confirmLabel: 'Update',
            });
            if (!ok) return;
          }
          const result = await runMediaAffectingUpdate(before, next);
          set({ breakpoints: result.breakpoints });
          if (result.command) {
            const cmd = result.command;
            const after = result.breakpoints;
            _deps.pushCommand({
              ...cmd,
              undo: async () => { await cmd.undo(); set({ breakpoints: before }); },
              redo: async () => { await cmd.redo(); set({ breakpoints: after }); },
            });
          }
          if (result.toast) _deps.showToast(result.toast.msg, result.toast.kind);
        } catch (err) {
          _deps.showToast(cleanError(err), 'error');
        }
      })();
      return;
    }
    set({ breakpoints: next });
    void ipc.breakpoints.write({ breakpoints: next }).then((res) => {
      if (!res.ok) {
        useCanvasStore.setState({ breakpoints: before });
        _deps?.showToast(res.error.message || 'Could not save breakpoints.', 'error');
      }
    });
    if (_deps && before !== next) {
      // The stack folds a burst into one row under the newest label, so name
      // the burst from where it started — what that row's undo goes back to.
      const now = Date.now();
      const from = burst && burst.to === before && now - burst.at < COALESCE_MS ? burst.from : before;
      burst = { from, to: next, at: now };
      _deps.pushCommand({
        label: describeBreakpointChange(from, next),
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
  setNodeTags(nodeTags) { set({ nodeTags }); },
  clearReports() { set({ renderedPaths: null, nodeStates: null, nodeClasses: null, nodeTags: null }); },
  setSpacingHover(spacingHover) { set({ spacingHover }); },
  setRefreshKey(fn) { set((s) => ({ refreshKey: fn(s.refreshKey) })); },
  bumpCanvasSeq() { set((s) => ({ canvasSeq: s.canvasSeq + 1 })); },
  hideOnCanvas(ids) {
    const next = new Set(get().canvasHiddenIds);
    let changed = false;
    for (const id of ids) {
      if (!id || next.has(id)) continue;
      next.add(id);
      changed = true;
    }
    if (changed) set({ canvasHiddenIds: next });
  },
  showOnCanvas(ids) {
    const prev = get().canvasHiddenIds;
    if (prev.size === 0) return;
    const next = new Set(prev);
    let changed = false;
    for (const id of ids) {
      if (!next.delete(id)) continue;
      changed = true;
    }
    if (changed) set({ canvasHiddenIds: next.size === 0 ? EMPTY_HIDDEN_IDS : next });
  },
  clearCanvasHidden() {
    if (get().canvasHiddenIds.size === 0) return;
    set({ canvasHiddenIds: EMPTY_HIDDEN_IDS });
  },
  setShowSiteHidden(on) {
    if (get().showSiteHidden === on) return;
    set({ showSiteHidden: on });
  },
  toggleShowSiteHidden() {
    set((s) => ({ showSiteHidden: !s.showSiteHidden }));
  },
  resetHideSession() {
    const s = get();
    if (s.canvasHiddenIds.size === 0 && !s.showSiteHidden) return;
    set({ canvasHiddenIds: EMPTY_HIDDEN_IDS, showSiteHidden: false });
  },

  async setBaseBreakpointAction(id) {
    const { breakpoints, _deps } = get();
    if (!_deps) return;
    const next = setBaseBreakpoint(breakpoints, id);
    if (next === breakpoints) return;
    const label = next.find((bp) => bp.id === id)?.label ?? id;
    try {
      const result = await runSetBase(breakpoints, next, label);
      set({ breakpoints: result.breakpoints });
      if (result.command) {
        const before = breakpoints;
        const after = result.breakpoints;
        const cmd = result.command;
        _deps.pushCommand({
          ...cmd,
          undo: async () => { await cmd.undo(); set({ breakpoints: before }); },
          redo: async () => { await cmd.redo(); set({ breakpoints: after }); },
        });
      }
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
      if (result.command) {
        const before = breakpoints;
        const after = result.breakpoints;
        const cmd = result.command;
        _deps.pushCommand({
          ...cmd,
          undo: async () => { await cmd.undo(); set({ breakpoints: before }); },
          redo: async () => { await cmd.redo(); set({ breakpoints: after }); },
        });
      }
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
          ? 'No compiled Atom Crafter styles reference this breakpoint. Hand-authored @media is left alone.'
          : `Affects ${impact.rules} compiled Atom Crafter style rule${impact.rules === 1 ? '' : 's'} across ${impact.files} file${impact.files === 1 ? '' : 's'}. Hand-authored @media is left alone.`;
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
      if (result.command) {
        const before = breakpoints;
        const after = result.breakpoints;
        const cmd = result.command;
        _deps.pushCommand({
          ...cmd,
          undo: async () => { await cmd.undo(); set({ breakpoints: before }); },
          redo: async () => { await cmd.redo(); set({ breakpoints: after }); },
        });
      }
      if (activeBreakpoint === id) {
        const baseId = baseIdOf(result.breakpoints);
        if (baseId) set({ activeBreakpoint: baseId });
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
export const selectCanvasHiddenIds = (s: CanvasStore) => s.canvasHiddenIds;
export const selectShowSiteHidden = (s: CanvasStore) => s.showSiteHidden;

// ---------------------------------------------------------------------------
// Companion effects hook
// ---------------------------------------------------------------------------

export function useCanvasStoreEffects({ projectPath }: { projectPath: string | undefined }) {
  useExternalSync(() => {
    useCanvasStore.getState().resetHideSession();
  }, [projectPath]);

  // Load breakpoints from disk on project open and correct the active breakpoint to the base.
  useExternalSync(() => {
    if (!projectPath) return undefined;
    let live = true;
    ipc.breakpoints.read().then((r) => {
      if (!live || !r.ok || !Array.isArray(r.value) || !r.value.length) return;
      const bps = r.value;
      useCanvasStore.setState({ breakpoints: bps, activeBreakpoint: baseIdOf(bps) ?? bps[0].id });
    });
    return () => { live = false; };
  }, [projectPath]);

  // Bridge: clicks inside the canvas iframe dismiss open popovers.
  useSubscription(() => installIframeDismissBridge(), []);
}
