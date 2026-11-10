// consumer: code-dock Apply (#723) — wired by the compositor into the dock's onApplySource.
//
// On an editable page the dock is the source of truth: write the raw source,
// re-read the page model from what was written, record one undo command,
// bump the history tick and patch the live canvas (#757). It never flush-saves
// the pre-Apply tree — the pending tree save is cancelled and the re-read state
// is clean, so a later save cannot re-serialise the old tree over the edit.
// Pages the dock can't edit visually (non-editable, md/mdx) keep setSource.
//
// Unsaved tree edits at Apply time are discarded (the dock has already
// confirmed the overwrite when the page changed under it), so undo restores the
// source on disk before Apply, not those edits.

import { isEditableInDock } from '../../code-dock/codeDockBinding.ts';
import { ok, err, type Result } from '../../../shared/result.ts';
import type { PageRepo } from '../../repos/pageRepo.ts';
import type { EditorPageState } from '../usePageModel.ts';
import type { UndoCommand } from '../history.ts';
import type { PageModel, Toast } from '../pageModel.ts';

export type ApplyDockSourceDeps = {
  getPageState: () => EditorPageState;
  setPageState: (s: EditorPageState) => void;
  pageRepo: Pick<PageRepo, 'read' | 'writeRaw'>;
  /** Fallback for pages outside the visual model. */
  setSource: (source: string) => void;
  /** Drops a debounced tree save so it can't land after the raw write. */
  cancelPendingSave: () => void;
  pushCommand: (cmd: UndoCommand) => void;
  bumpHistoryTick: () => void;
  /**
   * Re-fetch and morph the live canvas — never remount it. A remount right
   * after a raw write races the dev server (#757): the new frame can render,
   * and morph-baseline, the markup the write replaced, and miss the HMR
   * page-changed event that went to the old frame. Patching in place keeps
   * that socket, so a fetch that lands early is corrected when HMR arrives.
   */
  patchCanvas: () => void;
  showToast: (msg: string, kind: Toast['kind']) => void;
};

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1) || path;
}

// Writes `source`, re-reads, and — if `path` is still the open page — swaps
// in the re-read state. Expected failures come back as an error message.
async function writeAndReload(
  deps: ApplyDockSourceDeps,
  path: string,
  source: string,
): Promise<Result<void, string>> {
  const isOpen = () => deps.getPageState()?.path === path;
  if (isOpen()) deps.cancelPendingSave();
  const w = await deps.pageRepo.writeRaw({ pagePath: path, source });
  if (!w.ok) return err(w.error.message);
  const r = await deps.pageRepo.read(path);
  if (!r.ok) return err(r.error.message);
  if (isOpen()) {
    // A tree edit made while we awaited may have scheduled a save; it would
    // re-serialise a tree we are about to replace.
    deps.cancelPendingSave();
    const { editable, model, source: readSource, reason } = r.value;
    deps.setPageState({
      editable,
      ...(model !== undefined ? { model: model as PageModel } : {}),
      source: readSource ?? source,
      ...(reason !== undefined ? { reason } : {}),
      dirty: false,
      path,
    });
  }
  deps.patchCanvas();
  return ok(undefined);
}

export async function applyDockSource(deps: ApplyDockSourceDeps, source: string): Promise<void> {
  const state = deps.getPageState();
  const path = state?.path;
  if (!state?.editable || !state.model || !path || !isEditableInDock(state.model.format)) {
    deps.setSource(source);
    return;
  }

  // Disk is the truth for "before": the in-memory source lags any tree edit
  // whose save hasn't landed yet. Cancel first so a pending tree save can't
  // move disk under us.
  deps.cancelPendingSave();
  const prev = await deps.pageRepo.read(path);
  const before = prev.ok && typeof prev.value.source === 'string' ? prev.value.source : state.source;

  const applied = await writeAndReload(deps, path, source);
  if (!applied.ok) {
    deps.showToast(`Apply failed: ${applied.error}`, 'error');
    return;
  }

  if (before != null && before !== source) {
    // Undo/redo run inside the history stack, which toasts a throw.
    const step = async (text: string) => {
      const r = await writeAndReload(deps, path, text);
      if (!r.ok) throw new Error(r.error);
    };
    deps.pushCommand({
      label: `Apply code (${fileName(path)})`,
      undo: () => step(before),
      redo: () => step(source),
    });
  }
  deps.bumpHistoryTick();
}
