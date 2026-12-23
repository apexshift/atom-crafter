type SyncDoc = (css: string, digest: string | undefined) => void;

const openByPath = new Map<string, SyncDoc>();

export function rememberStyleDoc(path: string, sync: SyncDoc): void {
  openByPath.set(path, sync);
}

export function syncStyleDoc(path: string, css: string, digest?: string): void {
  openByPath.get(path)?.(css, digest);
}
