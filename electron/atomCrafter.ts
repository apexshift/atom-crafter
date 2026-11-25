// `.atom-crafter/` JSON files. Read falls back when the file is missing or the
// wrong shape. Write is a same-directory temp file plus rename, so a reader
// never sees a half-written file.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function atomCrafterDir(projectRoot: string): string {
  return path.join(projectRoot, '.atom-crafter');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function matchesShape<T>(value: unknown, sample: T): value is T {
  if (Array.isArray(sample)) return Array.isArray(value);
  if (isRecord(sample)) {
    if (!isRecord(value)) return false;
    return Object.entries(sample).every(([key, inner]) => key in value && matchesShape(value[key], inner));
  }
  return typeof value === typeof sample;
}

/** Missing, unreadable, or the wrong JSON shape returns `fallback`. */
export function readAtomCrafterJson<T>(projectRoot: string, name: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(path.join(atomCrafterDir(projectRoot), name), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return matchesShape(parsed, fallback) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Each target keeps its old bytes or receives `content` in full. Temps are
 * written first, then renamed, matching the component-property batch write.
 */
export function writeFilesAtomic(writes: ReadonlyMap<string, string>): void {
  const staged: { target: string; temp: string }[] = [];
  try {
    for (const [target, content] of writes) {
      const dir = path.dirname(target);
      fs.mkdirSync(dir, { recursive: true });
      const temp = path.join(dir, `.${path.basename(target)}.${crypto.randomUUID()}.tmp`);
      fs.writeFileSync(temp, content, 'utf8');
      try {
        fs.chmodSync(temp, fs.statSync(target).mode);
      } catch {
        // a new file has no mode to copy
      }
      staged.push({ target, temp });
    }
    for (const { target, temp } of staged) fs.renameSync(temp, target);
  } finally {
    for (const { temp } of staged) {
      try {
        if (fs.existsSync(temp)) fs.unlinkSync(temp);
      } catch {
        // best-effort cleanup only
      }
    }
  }
}

export function writeAtomCrafterJson<T>(projectRoot: string, name: string, value: T): void {
  const dir = atomCrafterDir(projectRoot);
  fs.mkdirSync(dir, { recursive: true });
  writeFilesAtomic(new Map([[path.join(dir, name), `${JSON.stringify(value, null, 2)}\n`]]));
}
