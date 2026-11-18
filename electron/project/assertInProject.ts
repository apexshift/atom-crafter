// Host internal: containment for renderer-supplied file paths.
//
// Capabilities require this rather than reimplementing the open-project
// check the asset protocol and style panel already used. Not a Host bag
// field — the caller passes the root it got from `projectRoot()`.

import path from 'node:path';

export function assertInProject(filePath: unknown, root: string | null | undefined): string {
  const abs = path.resolve(String(filePath || ''));
  if (!root || !(abs + path.sep).startsWith(root + path.sep)) {
    throw new Error('Refusing to touch a file outside the open project.');
  }
  return abs;
}

// Shared with Project on disk's src:readSymbol — one cap for "too large to
// edit as text" rather than two constants that can silently drift apart.
export const MAX_EDITABLE_BYTES = 5 * 1024 * 1024;
