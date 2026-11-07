// React seam over pageModel: owns page state, snapshot undo/redo, and save
// scheduling. persistPage is injected so tests and production share the hook.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  setProp as setPropModel,
  setProps as setPropsModel,
  renameProp as renamePropModel,
  setNodeText as setNodeTextModel,
  setComment as setCommentModel,
  setFrontmatter as setFrontmatterModel,
  setExtraFrontmatter as setExtraFrontmatterModel,
  moveNode as moveNodeModel,
  removeNode as removeNodeModel,
  duplicateNode as duplicateNodeModel,
  changeElementTag as changeElementTagModel,
  changeNodeKind as changeNodeKindModel,
  toggleElseBranch as toggleElseBranchModel,
  setNodeContent as setNodeContentModel,
  setNodeInline as setNodeInlineModel,
  changeLayout as changeLayoutModel,
  type PageModel,
  type Node,
  type PropValue,
  type Toast,
  type Insertable,
  type MoveTarget,
  type LayoutChoice,
} from './pageModel';
import { cleanError } from '../shell/cleanError.js';

export type PersistPage = (path: string, model: PageModel) => Promise<void>;
export type PersistSource = (path: string, source: string) => Promise<void>;
export type ShowToast = (msg: string, kind: Toast['kind']) => void;

export type EditorPageState = {
  editable: boolean;
  model?: PageModel;
  source?: string;
  reason?: string;
  dirty?: boolean;
  path?: string;
} | null;

export type UsePageModelArgs = {
  insertables: Insertable[];
  showToast: ShowToast;
  persistPage: PersistPage;
  persistSource?: PersistSource;
  setSelectedId?: (id: string | null | ((prev: string | null) => string | null)) => void;
};

export type UndoCommand = {
  label?: string;
  coalesceKey?: string | null;
  undo: () => void | Promise<void>;
  redo: () => void | Promise<void>;
};

// Discrete edits save immediately; typing batches 300 ms so the preview
// doesn't rebuild per character. 'live' is a style-panel scrub, already
// debounced at the field — it still coalesces, just over the gap between
// two ticks rather than two words. Timeout 0 lets React commit first.
const SAVE_DELAY = { true: 0, live: 120, false: 300 } as const;
const HISTORY_CAP = 100;
const COALESCE_MS = 800;

type ModelSnapshot = { kind: 'model'; model: PageModel };
type SourceSnapshot = { kind: 'source'; source: string };
type CommandEntry = { kind: 'cmd' } & UndoCommand;
type HistoryEntry = ModelSnapshot | SourceSnapshot | CommandEntry;

export type MutationResult = {
  model: PageModel;
  toast?: Toast;
  suggestedNextId?: string;
};

function snapshotOf(state: NonNullable<EditorPageState>): HistoryEntry {
  if (state.editable && state.model) {
    // Immutable model roots — stack by reference; no deep clone on history.
    return { kind: 'model', model: state.model };
  }
  return { kind: 'source', source: state.source ?? '' };
}

function findNode(nodes: Node[] | undefined, id: string): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (Array.isArray(node.children)) {
      const found = findNode(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function usePageModel({ insertables, showToast, persistPage, persistSource, setSelectedId: setSelectedIdArg }: UsePageModelArgs) {
  const [pageState, setPageStateInner] = useState<EditorPageState>(null);
  const [historyTick, setHistoryTick] = useState(0);

  // Stable ref so applySnapshot / applyMutation / changeLayout can call the
  // injected setter without it appearing in their useCallback dep arrays.
  const setSelectedIdRef = useRef(setSelectedIdArg);
  setSelectedIdRef.current = setSelectedIdArg;

  function setSelectedId(id: string | null | ((prev: string | null) => string | null)) {
    setSelectedIdRef.current?.(id);
  }

  const pageStateRef = useRef(pageState);
  pageStateRef.current = pageState;

  const setPageState = useCallback(
    (update: EditorPageState | ((s: EditorPageState) => EditorPageState)) => {
      setPageStateInner((s) => {
        const next = typeof update === 'function' ? update(s) : update;
        pageStateRef.current = next;
        return next;
      });
    },
    []
  );

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const persistPageRef = useRef(persistPage);
  persistPageRef.current = persistPage;
  const persistSourceRef = useRef(persistSource);
  persistSourceRef.current = persistSource;
  const insertablesRef = useRef(insertables);
  insertablesRef.current = insertables;

  const historyRef = useRef<{
    past: HistoryEntry[];
    future: HistoryEntry[];
    lastPush: number;
    lastKey: string | null;
  }>({ past: [], future: [], lastPush: 0, lastKey: null });

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textSlotRef = useRef<Record<string, number>>({});

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    []
  );

  const flushSave = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const state = pageStateRef.current;
    if (!state || !state.dirty) return;
    if (state.editable && state.model && state.path) {
      await persistPageRef.current(state.path, state.model);
      setPageState((s: EditorPageState) => (s ? { ...s, dirty: false } : s));
    } else if (!state.editable && state.path && state.source != null) {
      if (!persistSourceRef.current) return;
      await persistSourceRef.current(state.path, state.source);
      setPageState((s: EditorPageState) => (s ? { ...s, dirty: false } : s));
    }
  }, [setPageState]);

  const scheduleSave = useCallback(
    (immediate: boolean | 'live' = false) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      // eslint-disable-next-line local/no-unvalidated-assertion
      const delay = SAVE_DELAY[immediate as keyof typeof SAVE_DELAY] ?? 300;
      saveTimer.current = setTimeout(() => {
        flushSave().catch((err: unknown) =>
          showToastRef.current(`Save failed: ${cleanError(err)}`, 'error')
        );
      }, delay);
    },
    [flushSave]
  );

  // Records the state *before* a mutation. Consecutive edits with the same
  // coalesceKey within 800 ms collapse into one undo step (typing bursts,
  // dropdown hover-scrubs); structural edits (no key) always get their own.
  const pushHistory = useCallback((coalesceKey: string | null = null) => {
    const state = pageStateRef.current;
    if (!state) return;
    const h = historyRef.current;
    const now = Date.now();
    const coalesce =
      coalesceKey !== null && coalesceKey === h.lastKey && now - h.lastPush < COALESCE_MS && h.past.length > 0;
    if (!coalesce) {
      h.past.push(snapshotOf(state));
      if (h.past.length > HISTORY_CAP) h.past.shift();
    }
    h.future = [];
    h.lastKey = coalesceKey;
    h.lastPush = now;
  }, []);

  const applySnapshot = useCallback(
    (entry: Exclude<HistoryEntry, CommandEntry>) => {
      const state = pageStateRef.current;
      if (!state) return;
      const next: NonNullable<EditorPageState> =
        entry.kind === 'model'
          ? { ...state, editable: true, model: entry.model, dirty: true }
          : { ...state, source: entry.source, dirty: true };
      pageStateRef.current = next;
      setPageState(next);
      if (entry.kind === 'model') {
        const nodes = entry.model.nodes || [];
        setSelectedId((id: string | null) =>
          id && id !== 'layout' && !findNode(nodes, id) ? null : id
        );
      }
      scheduleSave(true);
    },
    [scheduleSave]
  );

  // Force the styles panel to re-read its PostCSS cache. Undo/redo always bump
  // this; code-dock CSS writes must too — otherwise the panel can clobber a
  // fresh <style> edit from a stale AST (#102 / research #94).
  const bumpHistoryTick = useCallback(() => {
    setHistoryTick((n: number) => n + 1);
  }, []);

  // Undo and redo rewrite files and the page model under whatever is reading
  // them; bumping historyTick tells the style panel to re-read rather than
  // wait for its own polling to notice.
  const undo = useCallback(async () => {
    bumpHistoryTick();
    const h = historyRef.current;
    if (!h.past.length) return;
    h.lastKey = null;
    h.lastPush = 0;
    const entry = h.past.pop()!;
    if (entry.kind === 'cmd') {
      h.future.push(entry);
      try {
        await entry.undo();
      } catch (err: unknown) {
        showToastRef.current(
          `Couldn’t undo${entry.label ? ` ${entry.label}` : ''}: ${cleanError(err)}`,
          'error'
        );
      }
      return;
    }
    const state = pageStateRef.current;
    if (!state) return;
    h.future.push(snapshotOf(state));
    applySnapshot(entry);
  }, [applySnapshot, bumpHistoryTick]);

  const redo = useCallback(async () => {
    bumpHistoryTick();
    const h = historyRef.current;
    if (!h.future.length) return;
    h.lastKey = null;
    h.lastPush = 0;
    const entry = h.future.pop()!;
    if (entry.kind === 'cmd') {
      h.past.push(entry);
      try {
        await entry.redo();
      } catch (err: unknown) {
        showToastRef.current(
          `Couldn’t redo${entry.label ? ` ${entry.label}` : ''}: ${cleanError(err)}`,
          'error'
        );
      }
      return;
    }
    const state = pageStateRef.current;
    if (!state) return;
    h.past.push(snapshotOf(state));
    applySnapshot(entry);
  }, [applySnapshot, bumpHistoryTick]);

  // Records an already-performed change from outside the page model. `undo`
  // and `redo` are async and do the work themselves (rewrite the file, restore
  // the entry, rename back). Consecutive commands sharing a coalesceKey inside
  // the same burst collapse into one step — the first one's `undo` (the oldest
  // state) is kept and the newest `redo` replaces the previous.
  const pushCommand = useCallback((cmd: UndoCommand) => {
    const h = historyRef.current;
    const now = Date.now();
    const prev = h.past[h.past.length - 1];
    const coalesce =
      cmd.coalesceKey != null &&
      cmd.coalesceKey === h.lastKey &&
      now - h.lastPush < COALESCE_MS &&
      prev?.kind === 'cmd' &&
      prev.coalesceKey === cmd.coalesceKey;
    if (coalesce && prev?.kind === 'cmd') {
      prev.redo = cmd.redo;
      prev.label = cmd.label ?? prev.label;
    } else {
      h.past.push({ kind: 'cmd', ...cmd });
      if (h.past.length > HISTORY_CAP) h.past.shift();
    }
    h.future = [];
    h.lastKey = cmd.coalesceKey ?? null;
    h.lastPush = now;
  }, []);

  const applyMutation = useCallback(
    (
      run: (model: PageModel) => MutationResult,
      opts: { immediate?: boolean | 'live'; coalesceKey?: string | null; nodeId?: string } = {}
    ) => {
      const state = pageStateRef.current;
      if (!state?.editable || !state.model) return;
      const result = run(state.model);
      if (result.toast?.kind === 'error') {
        showToastRef.current(result.toast.msg, result.toast.kind);
        return;
      }
      pushHistory(opts.coalesceKey ?? null);
      const next = { ...state, model: result.model, dirty: true };
      pageStateRef.current = next;
      setPageState(next);
      if (result.toast) showToastRef.current(result.toast.msg, result.toast.kind);
      if (result.suggestedNextId !== undefined) {
        if (opts.nodeId) {
          setSelectedId((id: string | null) =>
            id === opts.nodeId ? result.suggestedNextId ?? null : id
          );
        } else {
          setSelectedId(result.suggestedNextId ?? null);
        }
      }
      scheduleSave(opts.immediate ?? false);
    },
    [pushHistory, scheduleSave, setPageState]
  );

  const dropPageHistory = useCallback(() => {
    const h = historyRef.current;
    h.past = h.past.filter((e) => e.kind === 'cmd');
    h.future = h.future.filter((e) => e.kind === 'cmd');
    h.lastKey = null;
    h.lastPush = 0;
  }, []);

  const canUndo = useCallback(() => historyRef.current.past.length > 0, []);
  const canRedo = useCallback(() => historyRef.current.future.length > 0, []);

  const setSource = useCallback(
    (source: string) => {
      const state = pageStateRef.current;
      if (!state) return;
      pushHistory('raw-source');
      const next = { ...state, source, dirty: true };
      pageStateRef.current = next;
      setPageState(next);
      scheduleSave();
    },
    [pushHistory, scheduleSave, setPageState]
  );

  const setProp = useCallback(
    (
      nodeId: string,
      propName: string,
      value: PropValue | undefined,
      immediate: boolean | 'live' = false
    ) => {
      applyMutation((model: PageModel) => setPropModel(model, nodeId, propName, value), {
        immediate,
        coalesceKey: `prop:${nodeId}:${propName}`,
      });
    },
    [applyMutation]
  );

  const setProps = useCallback(
    (nodeId: string, patch: Record<string, PropValue | undefined>, immediate: boolean | 'live' = true) => {
      applyMutation((model: PageModel) => setPropsModel(model, nodeId, patch), {
        immediate,
        coalesceKey: `props:${nodeId}:${Object.keys(patch).join(',')}`,
      });
    },
    [applyMutation]
  );

  const renameProp = useCallback(
    (nodeId: string, oldName: string, newName: string) => {
      applyMutation((model: PageModel) => renamePropModel(model, nodeId, oldName, newName), { immediate: true });
    },
    [applyMutation]
  );

  const setNodeText = useCallback(
    (
      nodeId: string,
      value: string,
      renames?: { from: string; to: string }[],
      immediate: boolean | 'live' = false
    ) => {
      const renaming = (renames || []).some((r) => r.from && r.to && r.from !== r.to);
      applyMutation((model: PageModel) => setNodeTextModel(model, nodeId, value, renames), {
        immediate: renaming || immediate,
        coalesceKey: renaming ? null : `text:${nodeId}`,
      });
    },
    [applyMutation]
  );

  const setComment = useCallback(
    (nodeId: string, text: string) => {
      applyMutation((model: PageModel) => setCommentModel(model, nodeId, text), {
        coalesceKey: `comment:${nodeId}`,
      });
    },
    [applyMutation]
  );

  const setFrontmatter = useCallback(
    (code: string) => {
      applyMutation((model: PageModel) => setFrontmatterModel(model, code), { coalesceKey: 'frontmatter' });
    },
    [applyMutation]
  );

  const setExtraFrontmatter = useCallback(
    (code: string) => {
      applyMutation((model: PageModel) => setExtraFrontmatterModel(model, code), { coalesceKey: 'frontmatter' });
    },
    [applyMutation]
  );

  const moveNode = useCallback(
    (nodeId: string, target: MoveTarget) => {
      applyMutation((model: PageModel) => moveNodeModel(model, nodeId, target, insertablesRef.current), {
        immediate: true,
      });
    },
    [applyMutation]
  );

  const removeNode = useCallback(
    (nodeId: string) => {
      applyMutation((model: PageModel) => removeNodeModel(model, nodeId), { immediate: true, nodeId });
    },
    [applyMutation]
  );

  const duplicateNode = useCallback(
    (nodeId: string) => {
      applyMutation(
        (model: PageModel) => {
          const result = duplicateNodeModel(model, nodeId);
          return { model: result.model, toast: result.toast, suggestedNextId: result.newNodeId };
        },
        { immediate: true }
      );
    },
    [applyMutation]
  );

  const changeElementTag = useCallback(
    (nodeId: string, newTag: string) => {
      applyMutation((model: PageModel) => changeElementTagModel(model, nodeId, newTag), { immediate: true });
    },
    [applyMutation]
  );

  const changeNodeKind = useCallback(
    (nodeId: string, newTag: string, options?: { importPath?: string }) => {
      applyMutation((model: PageModel) => changeNodeKindModel(model, nodeId, newTag, insertablesRef.current, options), {
        immediate: true,
      });
    },
    [applyMutation]
  );

  const toggleElseBranch = useCallback(
    (nodeId: string, want: boolean) => {
      applyMutation((model: PageModel) => toggleElseBranchModel(model, nodeId, want), { immediate: true });
    },
    [applyMutation]
  );

  const setNodeContent = useCallback(
    (nodeId: string, value: string) => {
      applyMutation(
        (model: PageModel) => {
          const node = findNode(model.nodes, nodeId);
          const at = node && Array.isArray(node.children) ? node.children.findIndex((c) => c.kind === 'text') : -1;
          if (at !== -1 && !value) textSlotRef.current[nodeId] = at;
          return setNodeContentModel(model, nodeId, value, textSlotRef.current[nodeId]);
        },
        { coalesceKey: `content:${nodeId}` }
      );
    },
    [applyMutation]
  );

  const setNodeInline = useCallback(
    (nodeId: string, kids: Node[]) => {
      applyMutation((model: PageModel) => setNodeInlineModel(model, nodeId, kids), {
        coalesceKey: `content:${nodeId}`,
      });
    },
    [applyMutation]
  );

  const changeLayout = useCallback(
    (layout: LayoutChoice) => {
      applyMutation((model: PageModel) => changeLayoutModel(model, layout), { immediate: true });
      if (!layout) {
        setSelectedId((id: string | null) => (id === 'layout' ? null : id));
      }
    },
    [applyMutation]
  );

  return {
    pageState,
    setPageState,
    setProp,
    setProps,
    moveNode,
    removeNode,
    duplicateNode,
    setNodeText,
    renameProp,
    changeNodeKind,
    changeElementTag,
    setComment,
    toggleElseBranch,
    setFrontmatter,
    setExtraFrontmatter,
    setNodeContent,
    setNodeInline,
    changeLayout,
    undo,
    redo,
    historyTick,
    bumpHistoryTick,
    pushCommand,
    flushSave,
    dropPageHistory,
    applyMutation,
    canUndo,
    canRedo,
    setSource,
  };
}
