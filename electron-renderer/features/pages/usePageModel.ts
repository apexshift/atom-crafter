// React seam over pageModel: owns page state, command undo/redo, and save
// scheduling. persistPage is injected so tests and production share the hook.

import { useCallback, useRef, useState } from 'react';
import { delay, useExternalSync, type Cancel } from '../../framework/index.ts';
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
  removeNodes as removeNodesModel,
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
  type ShowToast,
  type EditorPageState,
  type Insertable,
  type MoveTarget,
  type LayoutChoice,
} from '../../../engine/page/pageModel';
import { cleanError } from '../../app/cleanError.js';
import type { UndoCommand, UndoExtender } from '../../../engine/page/history.ts';
import { useUndoStack } from './useUndoStack.ts';
import { childrenOf, isParent } from '../../../engine/page/node';
import { describeNode, findNodeById } from '../../../engine/page/pageModelQueries.ts';
import { isPreviewing } from '../../../engine/page/previewEdit.ts';
import { anchorId, useSelectionStore } from '../../client/selection/useSelectionStore';
import { selectionAfterDelete } from '../../../engine/drag/treeSelection.js';
import { saveOpenPage, type PageSaveResult, type SourceSaveResult } from './pageSave.ts';
import { withoutClassRules } from '../../../engine/page/elementClasses.ts';
import { afterClassRuleDrop, type DropClassRules } from './use-cases/elementClassSheets.ts';

export type { ShowToast, EditorPageState };
export type PersistPage = (path: string, model: PageModel, baseDigest: string | null) => Promise<PageSaveResult>;
export type PersistSource = (path: string, source: string, baseDigest: string | null) => Promise<SourceSaveResult>;

export type UsePageModelArgs = {
  insertables: Insertable[];
  showToast: ShowToast;
  persistPage: PersistPage;
  persistSource?: PersistSource;
  reloadFromDisk?: () => Promise<void>;
  setSelectedId?: (id: string | null | ((prev: string | null) => string | null)) => void;
  dropClassRules?: DropClassRules;
};

// Discrete edits save immediately; typing batches 300 ms so the preview
// doesn't rebuild per character. 'live' is a style-panel scrub, already
// debounced at the field — it still coalesces, just over the gap between
// two ticks rather than two words. Timeout 0 lets React commit first.
const SAVE_DELAY = { true: 0, live: 120, false: 300 } as const;

// What a page edit's command restores: the tree when editable, else the raw
// source. A closure value only — the stack itself holds UndoCommands.
type PageSnapshot = { model: PageModel } | { source: string };

export type MutationResult = {
  model: PageModel;
  toast?: Toast;
  suggestedNextId?: string;
};

export type MutationOpts = {
  /** The step's row in the undo history list (#762), e.g. "Paste h2". Required so no row is blank. */
  label: string;
  immediate?: boolean | 'live';
  coalesceKey?: string | null;
  nodeId?: string;
  extendUndo?: UndoExtender | undefined;
};

/** The one page-edit entry point every caller types itself against. */
export type ApplyMutation = (run: (model: PageModel) => MutationResult, opts: MutationOpts) => void;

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

export function usePageModel({ insertables, showToast, persistPage, persistSource, reloadFromDisk, setSelectedId: setSelectedIdArg, dropClassRules }: UsePageModelArgs) {
  const [pageState, setPageStateInner] = useState<EditorPageState>(null);
  const [historyTick, setHistoryTick] = useState(0);

  // Stable ref so applySnapshot / applyMutation / changeLayout can call the
  // injected setter without it appearing in their useCallback dep arrays.
  const setSelectedIdRef = useRef(setSelectedIdArg);
  setSelectedIdRef.current = setSelectedIdArg;
  const dropClassRulesRef = useRef(dropClassRules);
  dropClassRulesRef.current = dropClassRules;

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
  const reloadFromDiskRef = useRef(reloadFromDisk);
  reloadFromDiskRef.current = reloadFromDisk;
  const insertablesRef = useRef(insertables);
  insertablesRef.current = insertables;
  // The node an edit is about, named for its Undo history row the way the
  // Structure names it ("Section / hero") — read before the edit runs.
  const noun = (nodeId: string, editing?: readonly string[]) =>
    describeNode(pageStateRef.current?.model, nodeId, editing);

  const cancelSave = useRef<Cancel | null>(null);
  const textSlotRef = useRef<Record<string, number>>({});
  // Where a run of dropdown previews started (`base`), and the model the last
  // one left (`at`). The pick that follows records base → pick as its one
  // step. Any other change to the page moves the model off `at`, which
  // retires the base — so it can never be undone back onto the wrong page.
  const previewRef = useRef<{ base: PageSnapshot; at: PageModel } | null>(null);
  useExternalSync(() => () => cancelSave.current?.(), []);

  const saving = useRef<Promise<void> | null>(null);

  const saveNow = useCallback(async () => {
    const state = pageStateRef.current;
    if (!state?.dirty) return;
    const persistSource = persistSourceRef.current;
    const outcome = await saveOpenPage({
      state,
      persistPage: persistPageRef.current,
      ...(persistSource ? { persistSource } : {}),
      showToast: (message) => showToastRef.current(message, 'error'),
      reloadFromDisk: () => reloadFromDiskRef.current?.() ?? Promise.resolve(),
      currentModel: () => pageStateRef.current?.model,
      showSource: (source) => setPageState((s) => (!s || s.path !== state.path ? s : { ...s, source })),
    });
    const saved =
      outcome.kind === 'page'
        ? (s: EditorPageState): EditorPageState =>
            !s || s.path !== outcome.path ? s : { ...s, source: outcome.source, digest: outcome.digest, dirty: s.model !== outcome.model }
        : outcome.kind === 'source'
          ? (s: EditorPageState): EditorPageState => (!s || s.path !== outcome.path ? s : { ...s, digest: outcome.digest, dirty: false })
          : null;
    if (!saved) return;
    pageStateRef.current = saved(pageStateRef.current);
    setPageState(saved);
  }, [setPageState]);

  const flushSave = useCallback(() => {
    cancelSave.current?.();
    const run = saving.current ? saving.current.then(saveNow) : saveNow();
    const settled = run.then(() => {}, () => {});
    saving.current = settled;
    void settled.then(() => {
      if (saving.current === settled) saving.current = null;
    });
    return run;
  }, [saveNow]);

  // Drops a scheduled save without running it. Code-dock Apply calls this
  // before its raw write so a debounced tree save can't land on top (#723).
  const cancelPendingSave = useCallback(() => {
    cancelSave.current?.();
    cancelSave.current = null;
  }, []);

  const scheduleSave = useCallback(
    (immediate: boolean | 'live' = false) => {
      cancelSave.current?.();
      // eslint-disable-next-line local/no-unvalidated-assertion
      const ms = SAVE_DELAY[immediate as keyof typeof SAVE_DELAY] ?? 300;
      cancelSave.current = delay(() => {
        flushSave().catch((err: unknown) =>
          showToastRef.current(`Save failed: ${cleanError(err)}`, 'error')
        );
      }, ms);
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
  const {
    steps: historySteps,
    undo,
    redo,
    goTo,
    record,
    push: pushCommand,
    dropPage: dropPageHistory,
    canUndo,
    canRedo,
  } = useUndoStack({ onStep: bumpHistoryTick, showToast: (msg, kind) => showToastRef.current(msg, kind) });

  // A page edit (tree or source) as a command: undo restores what was there
  // before, redo what the edit produced. Same coalescing as any command.
  // `extend` wraps the edit so one step can cover more than the page (convert
  // also undoes the file it created, #724); the result is still a page edit.
  const pushPageEdit = useCallback(
    (
      label: string,
      before: PageSnapshot,
      after: PageSnapshot,
      coalesceKey: string | null,
      extend?: UndoExtender
    ) => {
      const edit: UndoCommand = {
        label,
        coalesceKey,
        undo: () => applySnapshot(before),
        redo: () => applySnapshot(after),
      };
      record(extend ? extend(edit) : edit, true);
    },
    [record, applySnapshot]
  );

  const applyMutation = useCallback(
    (
      run: (model: PageModel) => MutationResult,
      opts: MutationOpts
    ) => {
      const state = pageStateRef.current;
      if (!state?.editable || !state.model) return;
      const result = run(state.model);
      if (result.toast?.kind === 'error') {
        showToastRef.current(result.toast.msg, result.toast.kind);
        return;
      }
      // A dropdown preview shows and saves like any edit but records nothing;
      // it only remembers where the previews started (#762).
      if (isPreviewing()) {
        if (result.model === state.model) return;
        const base = previewRef.current?.at === state.model ? previewRef.current.base : snapshotOf(state);
        previewRef.current = { base, at: result.model };
        const shown = { ...state, model: result.model, dirty: true };
        pageStateRef.current = shown;
        setPageState(shown);
        scheduleSave(opts.immediate ?? false);
        return;
      }
      const preview = previewRef.current?.at === state.model ? previewRef.current : null;
      previewRef.current = null;
      // An edit that changed nothing records no undo step and saves nothing
      // (#759) — the model is immutable, so an unchanged edit returns the same
      // root. An extended edit still records: its undo covers more than the page.
      // Picking the option already previewed changes nothing now, but is the
      // edit the previews led up to.
      if (result.model === state.model && !opts.extendUndo && !preview) {
        if (result.toast) showToastRef.current(result.toast.msg, result.toast.kind);
        return;
      }
      const next = { ...state, model: result.model, dirty: true };
      const before = preview ? preview.base : snapshotOf(state);
      pushPageEdit(opts.label, before, snapshotOf(next), opts.coalesceKey ?? null, opts.extendUndo);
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

  const setSource = useCallback(
    (source: string) => {
      const state = pageStateRef.current;
      if (!state) return;
      const next = { ...state, source, dirty: true };
      pushPageEdit('Edit source', snapshotOf(state), snapshotOf(next), 'raw-source');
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
        label: `Edit ${propName} on ${noun(nodeId, [propName])}`,
        immediate,
        coalesceKey: `prop:${nodeId}:${propName}`,
      });
    },
    [applyMutation]
  );

  const setProps = useCallback(
    (nodeId: string, patch: Record<string, PropValue | undefined>, immediate: boolean | 'live' = true) => {
      applyMutation((model: PageModel) => setPropsModel(model, nodeId, patch), {
        label: `Edit ${Object.keys(patch).join(', ')} on ${noun(nodeId, Object.keys(patch))}`,
        immediate,
        coalesceKey: `props:${nodeId}:${Object.keys(patch).join(',')}`,
      });
    },
    [applyMutation]
  );

  const renameProp = useCallback(
    (nodeId: string, oldName: string, newName: string) => {
      applyMutation((model: PageModel) => renamePropModel(model, nodeId, oldName, newName), {
        label: `Rename ${oldName} to ${newName} on ${noun(nodeId, [oldName, newName])}`,
        immediate: true,
      });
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
        // A <style>/<script> body is code, not text: the style panel writes through here.
        label: findNode(pageStateRef.current?.model?.nodes, nodeId)?.kind === 'raw'
          ? `Edit ${noun(nodeId)}`
          : `Edit text ${noun(nodeId)}`,
        immediate: renaming || immediate,
        coalesceKey: renaming ? null : `text:${nodeId}`,
      });
    },
    [applyMutation]
  );

  const setComment = useCallback(
    (nodeId: string, text: string) => {
      applyMutation((model: PageModel) => setCommentModel(model, nodeId, text), {
        label: 'Edit comment',
        coalesceKey: `comment:${nodeId}`,
      });
    },
    [applyMutation]
  );

  const setFrontmatter = useCallback(
    (code: string) => {
      applyMutation((model: PageModel) => setFrontmatterModel(model, code), {
        label: 'Edit frontmatter',
        coalesceKey: 'frontmatter',
      });
    },
    [applyMutation]
  );

  const setExtraFrontmatter = useCallback(
    (code: string) => {
      applyMutation((model: PageModel) => setExtraFrontmatterModel(model, code), {
        label: 'Edit frontmatter',
        coalesceKey: 'frontmatter',
      });
    },
    [applyMutation]
  );

  const moveNode = useCallback(
    (nodeId: string, target: MoveTarget) => {
      applyMutation((model: PageModel) => moveNodeModel(model, nodeId, target, insertablesRef.current), {
        label: `Move ${noun(nodeId)}`,
        immediate: true,
      });
    },
    [applyMutation]
  );

  const removeNode = useCallback(
    (nodeId: string) => {
      afterClassRuleDrop(dropClassRulesRef.current, pageStateRef.current?.model, (model) => removeNodeModel(model, nodeId).model, (drop) => {
        applyMutation((model: PageModel) => {
          const result = removeNodeModel(model, nodeId);
          return drop ? { ...result, model: withoutClassRules(result.model, drop.names) } : result;
        }, {
          label: `Delete ${noun(nodeId)}`,
          immediate: true,
          nodeId,
          extendUndo: drop?.extendUndo,
        });
      });
    },
    [applyMutation]
  );

  const removeNodes = useCallback(
    (nodeIds: readonly string[]) => {
      const ids = nodeIds.filter((id) => id !== '' && id !== 'frontmatter');
      if (ids.length === 0) return;
      afterClassRuleDrop(dropClassRulesRef.current, pageStateRef.current?.model, (model) => removeNodesModel(model, ids).model, (drop) => {
        let nextIds: readonly string[] | null = null;
        applyMutation((model: PageModel) => {
          const result = removeNodesModel(model, ids);
          if (result.toast?.kind === 'error' || result.model === model) return result;
          const selected = useSelectionStore.getState().selectedIds;
          const remaining = selected.filter(
            (id) => id === 'frontmatter' || !!findNodeById(result.model.nodes, id),
          );
          if (remaining.length > 0) nextIds = remaining;
          else {
            const anchor = anchorId(selected);
            const suggested = anchor ? selectionAfterDelete(model, anchor) : null;
            nextIds = suggested && findNodeById(result.model.nodes, suggested) ? [suggested] : [];
          }
          return { model: drop ? withoutClassRules(result.model, drop.names) : result.model, toast: result.toast };
        }, {
          label: ids.length === 1 ? `Delete ${noun(ids[0] ?? '')}` : 'Delete',
          immediate: true,
          extendUndo: drop?.extendUndo,
        });
        if (nextIds) useSelectionStore.getState().setSelectedIds(nextIds);
      });
    },
    [applyMutation],
  );

  const changeElementTag = useCallback(
    (nodeId: string, newTag: string) => {
      applyMutation((model: PageModel) => changeElementTagModel(model, nodeId, newTag), {
        label: `Change ${noun(nodeId)} to ${newTag}`,
        immediate: true,
      });
    },
    [applyMutation]
  );

  const changeNodeKind = useCallback(
    (nodeId: string, newTag: string, options?: { importPath?: string }) => {
      applyMutation((model: PageModel) => changeNodeKindModel(model, nodeId, newTag, insertablesRef.current, options), {
        label: `Change ${noun(nodeId)} to ${newTag}`,
        immediate: true,
      });
    },
    [applyMutation]
  );

  const toggleElseBranch = useCallback(
    (nodeId: string, want: boolean) => {
      applyMutation((model: PageModel) => toggleElseBranchModel(model, nodeId, want), {
        label: want ? 'Add else branch' : 'Remove else branch',
        immediate: true,
      });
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
        { label: `Edit text ${noun(nodeId)}`, coalesceKey: `content:${nodeId}` }
      );
    },
    [applyMutation]
  );

  const setNodeInline = useCallback(
    (nodeId: string, kids: Node[]) => {
      applyMutation((model: PageModel) => setNodeInlineModel(model, nodeId, kids), {
        label: `Edit text ${noun(nodeId)}`,
        coalesceKey: `content:${nodeId}`,
      });
    },
    [applyMutation]
  );

  const changeLayout = useCallback(
    (layout: LayoutChoice) => {
      applyMutation((model: PageModel) => changeLayoutModel(model, layout), {
        label: layout ? 'Change layout' : 'Remove layout',
        immediate: true,
      });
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
    removeNodes,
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
    historySteps,
    goTo,
    setSource,
  };
}
