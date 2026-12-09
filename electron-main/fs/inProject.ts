import path from 'node:path';

export const MAX_EDITABLE_BYTES = 5 * 1024 * 1024;

export function assertInProject(filePath: unknown, root: string | null | undefined): string {
  const abs = path.resolve(String(filePath || ''));
  if (!root || !(abs + path.sep).startsWith(root + path.sep)) {
    throw new Error('Refusing to touch a file outside the open project.');
  }
  return abs;
}
