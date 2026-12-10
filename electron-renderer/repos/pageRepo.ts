// consumer: IPC boundary for all page read/write operations — used by App.tsx and usePageStore.
import { ipc, type IpcError, type Result } from '../platform/ipc';
import { err } from '../../shared/result.ts';
import type { PageReadResult } from '../../shared/ipcContracts';
import { decodePageModel, type PageModel } from '../../shared/domain/pageModel.ts';

type PageSlice = typeof ipc.page;

/**
 * A page read with its tree narrowed to the Node union. A page is either an
 * editable model or source only: the wire's `model: unknown` never leaves the repo.
 */
export type PageRead =
  | { editable: true; model: PageModel; source?: string; reason?: string; digest?: string }
  | { editable: false; model?: undefined; source?: string; reason?: string; digest?: string };

/**
 * Narrows the wire read. An editable read whose model the decoder rejects —
 * a node kind the renderer doesn't know, a variant missing its fields — falls
 * back to source only (not editable) with the decoder's reason, the same way a parser bail does.
 */
export function decodePageRead(wire: PageReadResult): PageRead {
  const withSource = typeof wire.source === 'string' ? { source: wire.source } : {};
  const withReason = typeof wire.reason === 'string' ? { reason: wire.reason } : {};
  const withDigest = typeof wire.digest === 'string' ? { digest: wire.digest } : {};
  if (!wire.editable) return { editable: false, ...withSource, ...withReason, ...withDigest };
  const decoded = decodePageModel(wire.model);
  if (decoded.model) return { editable: true, model: decoded.model, ...withSource, ...withReason, ...withDigest };
  return { editable: false, ...withSource, reason: `Shown as source: ${decoded.reason}.`, ...withDigest };
}

async function readPage(api: PageSlice, pagePath: string): Promise<Result<PageRead, IpcError>> {
  const r = await api.read(pagePath);
  return r.ok ? { ok: true, value: decodePageRead(r.value) } : r;
}

export function makePageRepo(api: PageSlice) {
  return {
    read:          (payload: Parameters<PageSlice['read']>[0]) => readPage(api, payload),
    write:         (payload: Parameters<PageSlice['write']>[0]) => api.write(payload),
    writeRaw:      (payload: Parameters<PageSlice['writeRaw']>[0]) => api.writeRaw(payload),
    create:        (payload: Parameters<PageSlice['create']>[0]) => api.create(payload),
    delete:        (pagePath: string) => api.delete(pagePath),
    move:          (payload: Parameters<PageSlice['move']>[0]) => api.move(payload),
    rename:        async (payload: Parameters<PageSlice['rename']>[0]) => {
      try {
        return await api.rename(payload);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return err({ code: 'INVALID' as const, message });
      }
    },
    reorder:       (payload: Parameters<PageSlice['reorder']>[0]) => api.reorder(payload),
    getOrder:      (payload?: Parameters<PageSlice['getOrder']>[0]) => api.getOrder(payload),
    importPathFor: (payload: Parameters<PageSlice['importPathFor']>[0]) => api.importPathFor(payload),
    rebaseImport:  (payload: Parameters<PageSlice['rebaseImport']>[0]) => api.rebaseImport(payload),
    dynamicPaths:  (payload: Parameters<PageSlice['dynamicPaths']>[0]) => api.dynamicPaths(payload),
    createFolder:  (payload: Parameters<PageSlice['createFolder']>[0]) => api.createFolder(payload),
    renameFolder:  (payload: Parameters<PageSlice['renameFolder']>[0]) => api.renameFolder(payload),
    deleteFolder:  (payload: Parameters<PageSlice['deleteFolder']>[0]) => api.deleteFolder(payload),
    onMaybeChanged: (cb: Parameters<PageSlice['onMaybeChanged']>[0]) => api.onMaybeChanged(cb),
  };
}

export type PageRepo = ReturnType<typeof makePageRepo>;

export const pageRepo: PageRepo = makePageRepo(ipc.page);
