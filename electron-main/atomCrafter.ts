import fs from 'node:fs';
import path from 'node:path';
import { writeProjectFiles } from './documents/projectText.ts';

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

export function writeAtomCrafterJson<T>(projectRoot: string, name: string, value: T): void {
  const dir = atomCrafterDir(projectRoot);
  fs.mkdirSync(dir, { recursive: true });
  writeProjectFiles(projectRoot, new Map([[path.join(dir, name), `${JSON.stringify(value, null, 2)}\n`]]));
}
