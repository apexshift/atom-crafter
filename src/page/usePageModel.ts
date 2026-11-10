// React seam over pageModel: owns page state, command undo/redo, and save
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
import type { HistoryDepth, UndoCommand, UndoExtender } from './history.ts';
import { childrenOf, isParent } from './node';

/** Resolves to the source it wrote, so pageState.source stays current (#758). */
export type PersistPage = (path: string, model: PageModel) => Promise<string>;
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

// Discrete edits save immediately; typing batches 300 ms so the preview
// doesn't rebuild per character. 'live' is a style-panel scrub, already
// debounced at the field — it still coalesces, just over the gap between
// two ticks rather than two words. Timeout 0 lets React commit first.
const SAVE_DELAY = { true: 0, live: 120, false: 300 } as const;
const HISTORY_CAP = 100;
const COALESCE_MS = 800;
const EMPTY_DEPTH: HistoryDepth = { past: 0, future: 0 };

// What a page edit's command restores: the tree when editable, else the raw
// source. A closure value only — the stack itself holds UndoCommands.
type PageSnapshot = { model: PageModel } | { source: string };

export type MutationResult = {
  model: PageModel;
  toast?: Toast;
  suggestedNextId?: string;
};

function snapshotOf(state: NonNullable<EditorPageState>): PageSnapshot {
  if (state.editable && state.model) {
    // Immutable model roots — held by reference; no deep clone on history.
    return { model: state.model };
  }
  return { source: state.source ?? '' };
}

function findNode(nodes: Node[] | undefined, id: string): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (isParent(node) && Array.isArray(node.children)) {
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
    past: UndoCommand[];
    future: UndoCommand[];
    lastPush: number;
    lastKey: string | null;
  }>({ past: [], future: [], lastPush: 0, lastKey: null });
  // The stack lives in a ref so handlers read it without a re-render; this
  // mirrors its depth into state for whatever greys a button out (#761).
  const [historyDepth, setHistoryDepth] = useState<HistoryDepth>(EMPTY_DEPTH);
  const syncHistoryDepth = useCallback(() => {
    const { past, future } = historyRef.current;
    setHistoryDepth((d) =>
      d.past === past.length && d.future === future.length
        ? d
        : { past: past.length, future: future.length }
    );
  }, []);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textSlotRef = useRef<Record<string, number>>({});
  // Commands recorded by applyMutation / setSource. dropPageHistory removes
  // these on page switch; style-file and other external commands survive.
  const pageCommandsRef = useRef(new WeakSet<UndoCommand>());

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
      const { path, model } = state;
      const written = await persistPageRef.current(path, model);
      // The code dock shows pageState.source; refresh it from what the save
      // wrote so it never shows the page as it was first read (#758). An edit
      // made while the save was in flight keeps the page dirty: its own
      // scheduled save must still run.
      setPageState((s: EditorPageState) => {
        if (!s || s.path !== path) return s;
        return { ...s, source: written, dirty: s.model !== model };
      });
    } else if (!state.editable && state.path && state.source != null) {
      if (!persistSourceRef.current) return;
      await persistSourceRef.current(state.path, state.source);
      setPageState((s: EditorPageState) => (s ? { ...s, dirty: false } : s));
    }
  }, [setPageState]);

  // Drops a scheduled save without running it. Code-dock Apply calls this
  // before its raw write so a debounced tree save can't land on top (#723).
  const cancelPendingSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
  }, []);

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

  const applySnapshot = useCallback(
    (snap: PageSnapshot) => {
      const state = pageStateRef.current;
      if (!state) return;
      const next: NonNullable<EditorPageState> =
        'model' in snap
          ? { ...state, editable: true, model: snap.model, dirty: true }
          : { ...state, source: snap.source, dirty: true };
      pageStateRef.current = next;
      setPageState(next);
      if ('model' in snap) {
        const nodes = snap.model.nodes || [];
        setSelectedId((id: string | null) =>
          id && id !== 'layout' && !findNode(nodes, id) ? null : id
        );
      }
      scheduleSave(true);
    },
    [scheduleSave, setPageState]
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
    h.future.push(entry);
    syncHistoryDepth();
    try {
      await entry.undo();
    } catch (err: unknown) {
      showToastRef.current(
        `Couldn’t undo${entry.label ? ` ${entry.label}` : ''}: ${cleanError(err)}`,
        'error'
      );
    }
  }, [bumpHistoryTick, syncHistoryDepth]);

  const redo = useCallback(async () => {
    bumpHistoryTick();
    const h = historyRef.current;
    if (!h.future.length) return;
    h.lastKey = null;
    h.lastPush = 0;
    const entry = h.future.pop()!;
    h.past.push(entry);
    syncHistoryDepth();
    try {
      await entry.redo();
    } catch (err: unknown) {
      showToastRef.current(
        `Couldn’t redo${entry.label ? ` ${entry.label}` : ''}: ${cleanError(err)}`,
        'error'
      );
    }
  }, [bumpHistoryTick, syncHistoryDepth]);

  // Records an already-performed change from outside the page model. `undo`
  // and `redo` are async and do the work themselves (rewrite the file, restore
  // the entry, rename back). Consecutive commands sharing a coalesceKey inside
  // the same burst collapse into one step — the first one's `undo` (the oldest
  // state) is kept and the newest `redo` replaces the previous.
  // `page` marks an applyMutation / setSource edit; page edits only ever
  // coalesce with page edits so a shared key can't mix the two scopes.
  const recordCommand = useCallback((cmd: UndoCommand, page = false): UndoCommand => {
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
      prev.label = cmd.label ?? prev.label;
    } else {
      h.past.push({ ...cmd });
      if (h.past.length > HISTORY_CAP) h.past.shift();
    }
    h.future = [];
    h.lastKey = cmd.coalesceKey ?? null;
    h.lastPush = now;
    syncHistoryDepth();
    // The stored entry (a copy, or `prev` when coalesced) — not `cmd`.
    // dropPageHistory identifies page edits by this object's identity.
    return h.past[h.past.length - 1];
  }, [syncHistoryDepth]);

  const pushCommand = useCallback(
    (cmd: UndoCommand) => {
      recordCommand(cmd);
    },
    [recordCommand]
  );

  // A page edit (tree or source) as a command: undo restores what was there
  // before, redo what the edit produced. Same coalescing as any command.
  // `extend` wraps the edit so one step can cover more than the page (convert
  // also undoes the file it created, #724); the result is still a page edit.
  const pushPageEdit = useCallback(
    (
      before: PageSnapshot,
      after: PageSnapshot,
      coalesceKey: string | null,
      extend?: UndoExtender
    ) => {
      const edit: UndoCommand = {
        coalesceKey,
        undo: () => applySnapshot(before),
        redo: () => applySnapshot(after),
      };
      const entry = recordCommand(extend ? extend(edit) : edit, true);
      pageCommandsRef.current.add(entry);
    },
    [recordCommand, applySnapshot]
  );

  const applyMutation = useCallback(
    (
      run: (model: PageModel) => MutationResult,
      opts: {
        immediate?: boolean | 'live';
        coalesceKey?: string | null;
        nodeId?: string;
        extendUndo?: UndoExtender;
      } = {}
    ) => {
      const state = pageStateRef.current;
      if (!state?.editable || !state.model) return;
      const result = run(state.model);
      if (result.toast?.kind === 'error') {
        showToastRef.current(result.toast.msg, result.toast.kind);
        return;
      }
      // An edit that changed nothing records no undo step and saves nothing
      // (#759) — the model is immutable, so an unchanged edit returns the same
      // root. An extended edit still records: its undo covers more than the page.
      if (result.model === state.model && !opts.extendUndo) {
        if (result.toast) showToastRef.current(result.toast.msg, result.toast.kind);
        return;
      }
      const next = { ...state, model: result.model, dirty: true };
      pushPageEdit(snapshotOf(state), snapshotOf(next), opts.coalesceKey ?? null, opts.extendUndo);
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
    [pushPageEdit, scheduleSave, setPageState]
  );

  const dropPageHistory = useCallback(() => {
    const h = historyRef.current;
    const page = pageCommandsRef.current;
    h.past = h.past.filter((e) => !page.has(e));
    h.future = h.future.filter((e) => !page.has(e));
    h.lastKey = null;
    h.lastPush = 0;
    syncHistoryDepth();
  }, [syncHistoryDepth]);

  const canUndo = useCallback(() => historyRef.current.past.length > 0, []);
  const canRedo = useCallback(() => historyRef.current.future.length > 0, []);

  const setSource = useCallback(
    (source: string) => {
      const state = pageStateRef.current;
      if (!state) return;
      const next = { ...state, source, dirty: true };
      pushPageEdit(snapshotOf(state), snapshotOf(next), 'raw-source');
      pageStateRef.current = next;
      setPageState(next);
      scheduleSave();
    },
    [pushPageEdit, scheduleSave, setPageState]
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
          const at = node ? (childrenOf(node)?.findIndex((c) => c.kind === 'text') ?? -1) : -1;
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
    cancelPendingSave,
    dropPageHistory,
    applyMutation,
    canUndo,
    canRedo,
    historyDepth,
    setSource,
  };
}
