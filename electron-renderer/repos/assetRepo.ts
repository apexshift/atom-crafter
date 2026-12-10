// consumer: IPC boundary for asset operations — used by AssetsPanel, AssetField, PropsPanel, TerminalPane, embed-sources.
import { ipc } from '../platform/ipc';

type AssetsSlice = typeof ipc.assets;

export function makeAssetRepo(api: AssetsSlice) {
  return {
    list:        (projectPath?: string) => api.list(projectPath),
    pickUpload:  (payload: Parameters<AssetsSlice['pickUpload']>[0]) => api.pickUpload(payload),
    upload:      (payload: Parameters<AssetsSlice['upload']>[0]) => api.upload(payload),
    move:        (payload: Parameters<AssetsSlice['move']>[0]) => api.move(payload),
    rename:      (payload: Parameters<AssetsSlice['rename']>[0]) => api.rename(payload),
    delete:      (payload: Parameters<AssetsSlice['delete']>[0]) => api.delete(payload),
    mkdir:       (payload: Parameters<AssetsSlice['mkdir']>[0]) => api.mkdir(payload),
    readText:    (payload: Parameters<AssetsSlice['readText']>[0]) => api.readText(payload),
    writeText:   (payload: Parameters<AssetsSlice['writeText']>[0]) => api.writeText(payload),
    dimensions:  (payload: Parameters<AssetsSlice['dimensions']>[0]) => api.dimensions(payload),
    getFilePath: (file: File) => api.getFilePath(file),
    onChanged:   (cb: () => void) => api.onChanged(cb),
  };
}

export type AssetRepo = ReturnType<typeof makeAssetRepo>;

export const assetRepo: AssetRepo = makeAssetRepo(ipc.assets);
