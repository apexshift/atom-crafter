import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseDigest, type Digest } from '../../shared/domain/paths.ts';

export type OwnWrite =
  | { kind: 'bytes'; digest: Digest }
  | { kind: 'gone'; digest: Digest | null; seen: boolean }
  | { kind: 'directory' };

const records = new Map<string, OwnWrite>();
let listener: () => void = () => {};

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function ownKey(absolute: string): string {
  const resolved = path.resolve(absolute);
  const missing: string[] = [];
  let cursor = resolved;
  while (path.dirname(cursor) !== cursor) {
    const parent = path.dirname(cursor);
    missing.unshift(path.basename(cursor));
    try {
      return path.join(fs.realpathSync(parent), ...missing);
    } catch (error) {
      if (!isEnoent(error)) return resolved;
      cursor = parent;
    }
  }
  return resolved;
}

function digestOfFile(target: string): Digest | null {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(target);
  } catch {
    return null;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) return null;
  const parsed = parseDigest(createHash('sha256').update(fs.readFileSync(target)).digest('hex'));
  if (!parsed.ok) return null;
  return parsed.value;
}

export function recordBytes(absolute: string, digest: Digest): void {
  records.set(ownKey(absolute), { kind: 'bytes', digest });
}

export function recordGone(absolute: string): void {
  records.set(ownKey(absolute), { kind: 'gone', digest: digestOfFile(absolute), seen: false });
}

export function noteGoneSeen(absolute: string): void {
  const key = ownKey(absolute);
  const record = records.get(key);
  if (!record || record.kind !== 'gone') return;
  records.set(key, { kind: 'gone', digest: record.digest, seen: true });
}

export function recordTreeGone(absolute: string): string[] {
  const recorded: string[] = [];
  const visit = (target: string): void => {
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(target);
    } catch (error) {
      if (isEnoent(error)) return;
      throw error;
    }
    if (stat.isDirectory() && !stat.isSymbolicLink()) {
      for (const name of fs.readdirSync(target)) visit(path.join(target, name));
    }
    recordGone(target);
    recorded.push(target);
  };
  visit(absolute);
  return recorded;
}

export function recordDirectory(absolute: string): void {
  records.set(ownKey(absolute), { kind: 'directory' });
}

export function recordMissingParents(dir: string): string[] {
  const missing: string[] = [];
  let cursor = dir;
  while (path.dirname(cursor) !== cursor) {
    try {
      fs.lstatSync(cursor);
      break;
    } catch (error) {
      if (!isEnoent(error)) break;
      missing.push(cursor);
      cursor = path.dirname(cursor);
    }
  }
  const recorded: string[] = [];
  for (const abs of [...missing].reverse()) {
    recordDirectory(abs);
    recorded.push(abs);
  }
  return recorded;
}

export function mkdirRecorded(dir: string): void {
  const recorded = recordMissingParents(dir);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (error) {
    for (const abs of recorded) forgetOwnWrite(abs);
    throw error;
  }
}

export function recordAsStored(absolute: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(absolute);
  } catch {
    return;
  }
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    recordDirectory(absolute);
    for (const name of fs.readdirSync(absolute)) recordAsStored(path.join(absolute, name));
    return;
  }
  const digest = digestOfFile(absolute);
  if (digest !== null) recordBytes(absolute, digest);
}

export function forgetOwnWrite(absolute: string): void {
  records.delete(ownKey(absolute));
}

function agrees(record: OwnWrite, current: Digest | null, isDirectory: boolean): boolean {
  if (record.kind === 'bytes') return !isDirectory && current === record.digest;
  if (record.kind === 'gone') {
    if (!isDirectory && current === null) return true;
    if (!record.seen && !isDirectory && record.digest !== null && current === record.digest) return true;
    return isDirectory && record.digest === null && current === null;
  }
  return isDirectory && current === null;
}

export function hasRecordedDescendant(absolute: string): boolean {
  const key = ownKey(absolute);
  for (const recorded of records.keys()) {
    const rel = path.relative(key, recorded);
    if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    return true;
  }
  return false;
}

export function matchesOwnWrite(absolute: string, current: Digest | null, isDirectory: boolean): boolean {
  const key = ownKey(absolute);
  const record = records.get(key);
  if (!record) return false;
  if (agrees(record, current, isDirectory)) return true;
  records.delete(key);
  return false;
}

export function noteOwnWrite(): void {
  listener();
}

export function setOwnWriteListener(next: () => void): void {
  listener = next;
}

export function clearOwnWrites(): void {
  records.clear();
  listener = () => {};
}
