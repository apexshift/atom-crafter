// consumer: IPC boundary for all page read/write operations — used by App.tsx and usePageStore.
import { ipc } from '../ipc/ipc';

type PageSlice = typeof ipc.page;

export function makePageRepo(api: PageSlice) {
  return {
    read:          (payload: Parameters<PageSlice['read']>[0]) => api.read(payload),
    write:         (payload: Parameters<PageSlice['write']>[0]) => api.write(payload),
    writeRaw:      (payload: Parameters<PageSlice['writeRaw']>[0]) => api.writeRaw(payload),
    create:        (payload: Parameters<PageSlice['create']>[0]) => api.create(payload),
    delete:        (pagePath: string) => api.delete(pagePath),
    move:          (payload: Parameters<PageSlice['move']>[0]) => api.move(payload),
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
