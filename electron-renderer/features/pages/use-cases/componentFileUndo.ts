// consumer: convert-to-component (#724) — wraps the convert's markup undo so
// the one history step also covers the component file it created.
//
// Undo restores the original markup, then removes the created file only when
// its contents are still exactly the bytes we wrote AND no other file imports
// it. Otherwise the file stays and a toast says so — undo never deletes edits
// the user made. Redo recreates the file only if it is missing, then puts the
// instance back.

import type { Result } from '../../../../shared/result.ts';
import type { ComponentUsageResult } from '../../../../shared/ipcContracts.ts';
import type { PageRepo } from '../../../platform/pageRepo.ts';
import type { UndoCommand } from '../../../../engine/page/history.ts';
import type { Toast } from '../../../../engine/page/pageModel.ts';

export type CreatedComponentFile = {
  path: string;
  rel: string;
  name: string;
  /** The exact text component:create wrote. */
  text: string;
  /** The page the selection was converted on; its markup is restored by undo. */
  hostPath: string;
};

export type ComponentFileUndoDeps = {
  pageRepo: Pick<PageRepo, 'read' | 'writeRaw' | 'delete'>;
  usage: (req: { name: string; exclude: string }) => Promise<Result<ComponentUsageResult, { message: string }>>;
  showToast: (msg: string, kind: Toast['kind']) => void;
  /** Refresh the project scan so the palette sees the file come and go. */
  rescan: () => Promise<unknown>;
};

function isMissing(message: string): boolean {
  return /ENOENT|no such file/i.test(message);
}

/** What undo does with the created file. */
type FileVerdict = { kind: 'gone' } | { kind: 'delete' } | { kind: 'keep'; reason: string };

const keep = (reason: string): FileVerdict => ({ kind: 'keep', reason });

async function fileVerdict(deps: ComponentFileUndoDeps, file: CreatedComponentFile): Promise<FileVerdict> {
  const r = await deps.pageRepo.read(file.path);
  if (!r.ok) return isMissing(r.error.message) ? { kind: 'gone' } : keep("it couldn't be read");
  if (r.value.source !== file.text) return keep('it was edited after it was created');
  const u = await deps.usage({ name: file.name, exclude: file.path });
  if (!u.ok) return keep("couldn't check where it's used");
  // The host page's markup was just restored in memory; its save may not have
  // reached disk yet, so its stale import doesn't count.
  const others = u.value.files.filter((f) => f.path !== file.hostPath);
  if (others.length) return keep(`${others[0].rel}${others.length > 1 ? ` and ${others.length - 1} more` : ''} still use${others.length > 1 ? '' : 's'} it`);
  return { kind: 'delete' };
}

/** Wraps convert's markup command so one history step covers the created file too. */
export function withComponentFile(
  deps: ComponentFileUndoDeps,
  file: CreatedComponentFile,
  markup: UndoCommand,
): UndoCommand {
  return {
    ...markup,
    undo: async () => {
      await markup.undo();
      const verdict = await fileVerdict(deps, file);
      if (verdict.kind === 'delete') {
        const d = await deps.pageRepo.delete(file.path);
        if (!d.ok) throw new Error(d.error.message);
      } else if (verdict.kind === 'keep') {
        deps.showToast(`Kept ${file.rel} — ${verdict.reason}.`, 'info');
      }
      await deps.rescan();
    },
    redo: async () => {
      // Only a definitely-missing file is recreated; anything else on disk
      // (including a read we couldn't make) is left alone.
      const r = await deps.pageRepo.read(file.path);
      if (!r.ok && isMissing(r.error.message)) {
        const w = await deps.pageRepo.writeRaw({ pagePath: file.path, source: file.text, baseDigest: null });
        if (!w.ok) throw new Error(w.error.message);
        if (!w.value.ok) throw new Error(w.value.message);
        await deps.rescan();
      }
      await markup.redo();
    },
  };
}
