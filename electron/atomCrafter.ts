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

/** Each target keeps its old bytes or receives its new content in full. */
export function writeFilesAtomic(writes: ReadonlyMap<string, string>): void {
  const staged: { target: string; temp: string }[] = [];
  try {
    for (const [target, content] of writes) {
      const dir = path.dirname(target);
      fs.mkdirSync(dir, { recursive: true });
      const temp = path.join(dir, `.${path.basename(target)}.${crypto.randomUUID()}.tmp`);
      fs.writeFileSync(temp, content, 'utf8');
      staged.push({ target, temp });
      try {
        fs.chmodSync(temp, fs.statSync(target).mode);
      } catch (error) {
        if (errorCode(error) !== 'ENOENT') throw error;
      }
    }
    for (const { target, temp } of staged) fs.renameSync(temp, target);
  } finally {
    for (const { temp } of staged) {
      try {
        if (fs.existsSync(temp)) fs.unlinkSync(temp);
      } catch {
        // already gone
      }
    }
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

export function writeAtomCrafterJson<T>(projectRoot: string, name: string, value: T): void {
  const dir = atomCrafterDir(projectRoot);
  fs.mkdirSync(dir, { recursive: true });
  writeFilesAtomic(new Map([[path.join(dir, name), `${JSON.stringify(value, null, 2)}\n`]]));
}
