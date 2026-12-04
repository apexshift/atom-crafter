import fs from 'node:fs';
import path from 'node:path';
import type { Digest } from '../../shared/domain/paths.ts';

export type OwnWrite =
  | { kind: 'bytes'; digest: Digest }
  | { kind: 'gone' }
  | { kind: 'directory' };

const records = new Map<string, OwnWrite>();
let listener: () => void = () => {};

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function ownKey(absolute: string): string {
  const resolved = path.resolve(absolute);
  try {
    return fs.realpathSync(resolved);
  } catch (error) {
    if (!isEnoent(error)) return resolved;
    try {
      return path.join(fs.realpathSync(path.dirname(resolved)), path.basename(resolved));
    } catch {
      return resolved;
    }
  }
}

export function recordBytes(absolute: string, digest: Digest): void {
  records.set(ownKey(absolute), { kind: 'bytes', digest });
}

export function recordGone(absolute: string): void {
  records.set(ownKey(absolute), { kind: 'gone' });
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

export function forgetOwnWrite(absolute: string): void {
  records.delete(ownKey(absolute));
}

function agrees(record: OwnWrite, current: Digest | null, isDirectory: boolean): boolean {
  if (record.kind === 'bytes') return !isDirectory && current === record.digest;
  if (record.kind === 'gone') return !isDirectory && current === null;
  return isDirectory && current === null;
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
