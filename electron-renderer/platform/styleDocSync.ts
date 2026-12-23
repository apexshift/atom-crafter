type SyncDoc = (css: string, digest: string | undefined) => void;
type Synced = { css: string; digest: string | undefined };

const openByPath = new Map<string, SyncDoc>();
const lastByPath = new Map<string, Synced>();

function key(path: string): string {
  return path.replace(/\\/g, '/');
}

export function rememberStyleDoc(path: string, sync: SyncDoc): void {
  openByPath.set(key(path), sync);
}

export function syncStyleDoc(path: string, css: string, digest?: string): void {
  const id = key(path);
  lastByPath.set(id, { css, digest });
  openByPath.get(id)?.(css, digest);
}

export function isOwnStyleWrite(path: string, diskText: string, diskDigest?: string): boolean {
  const latest = lastByPath.get(key(path));
  if (!latest) return false;
  if (latest.css === diskText) return true;
  return diskDigest !== undefined && latest.digest === diskDigest;
}
