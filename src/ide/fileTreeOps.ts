// consumer: IDE File tree path/name helpers for CRUD (#594).
// Pure — no I/O; disk ops stay on the controller deps / IPC adapters.

/** Strip path separators; reject empty / `.` / `..`. */
export function sanitizeEntryName(raw: string): string | null {
  const clean = raw.trim().replace(/[/\\]/g, '');
  if (!clean || clean === '.' || clean === '..') return null;
  return clean;
}

/** Join a parent relative path with a sanitized entry name (posix). */
export function joinRel(parentRel: string, name: string): string {
  const parent = parentRel.replace(/^\/+|\/+$/g, '');
  return parent ? `${parent}/${name}` : name;
}

/** Replace the final segment of a relative path with a new name. */
export function renameRel(fromRel: string, newName: string): string {
  const parts = fromRel.replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length === 0) return newName;
  parts[parts.length - 1] = newName;
  return parts.join('/');
}

/** True when `path` is exactly `root` or a descendant (posix abs/rel). */
export function isPathOrUnder(path: string, root: string): boolean {
  if (path === root) return true;
  const prefix = root.endsWith('/') ? root : `${root}/`;
  return path.startsWith(prefix);
}

/** Map a path under `fromRoot` onto `toRoot` (exact or descendant). */
export function retargetUnder(
  path: string,
  fromRoot: string,
  toRoot: string,
): string | null {
  if (path === fromRoot) return toRoot;
  const prefix = fromRoot.endsWith('/') ? fromRoot : `${fromRoot}/`;
  if (!path.startsWith(prefix)) return null;
  return `${toRoot}/${path.slice(prefix.length)}`;
}
