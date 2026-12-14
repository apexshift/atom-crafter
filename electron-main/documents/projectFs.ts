import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_EDITABLE_BYTES } from './inProject.ts';
import { atomicWrite, WriteCrashed } from './atomicWrite.ts';
import { confine } from './confine.ts';
import { parseDigest, type Digest, type HostRoot, type ProjectRoot } from '../../shared/domain/paths.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { forgetOwnWrite, mkdirRecorded, noteGoneSeen, noteOwnWrite, recordBytes, recordDirectory, recordGone } from './ownWrite.ts';

export type WriteError = {
  code: 'conflict' | 'outside-project' | 'too-large' | 'io';
  message: string;
};

const TEMP_BASENAME =
  /^\.acwrite-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/;

function isCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return 'The write failed.';
}

export function digestOf(bytes: Uint8Array): Digest {
  const parsed = parseDigest(createHash('sha256').update(bytes).digest('hex'));
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

function readDigest(absolute: string): Result<Digest | null, WriteError> {
  let current: Buffer;
  try {
    current = fs.readFileSync(absolute);
  } catch (error) {
    if (isCode(error, 'ENOENT')) return ok(null);
    return err({ code: 'io', message: messageOf(error) });
  }
  return ok(digestOf(current));
}

class WriteConflict extends Error {
  constructor() {
    super('The file changed since it was read.');
    this.name = 'WriteConflict';
  }
}

class WriteEscape extends Error {
  constructor() {
    super('Path is outside the project.');
    this.name = 'WriteEscape';
  }
}

const renameFile = fs.renameSync;

function insideRoot(rootReal: string, target: string): boolean {
  const rel = path.relative(rootReal, target);
  if (rel === '') return true;
  if (path.isAbsolute(rel)) return false;
  return rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

function parentLeft(rootReal: string, absolute: string): boolean {
  const parent = path.dirname(absolute);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(parent);
  } catch {
    return true;
  }
  if (!stat.isDirectory() && !stat.isSymbolicLink()) return true;
  try {
    return !insideRoot(rootReal, fs.realpathSync(parent));
  } catch {
    return true;
  }
}

function realpathInside(rootReal: string, absolute: string): boolean {
  try {
    return insideRoot(rootReal, fs.realpathSync(absolute));
  } catch {
    return false;
  }
}

function undoRename(landed: string, backTo: string): void {
  let source = landed;
  try {
    source = fs.realpathSync(landed);
  } catch {
    source = landed;
  }
  try {
    renameFile(source, backTo);
  } catch {
    return;
  }
}

function baseMatches(current: Digest | null, baseDigest: Digest | null): boolean {
  if (current === null) return baseDigest === null;
  if (baseDigest === null) return false;
  return current === baseDigest;
}

function write(
  root: ProjectRoot,
  candidate: string,
  bytes: Uint8Array,
  options: { baseDigest?: Digest | null; rewriteIdentical?: boolean },
): Result<{ digest: Digest }, WriteError> {
  const confined = confine(root, candidate);
  if (!confined.ok) return err(confined.error);
  if (bytes.byteLength > MAX_EDITABLE_BYTES) {
    return err({ code: 'too-large', message: 'The file is larger than the edit limit.' });
  }
  let rootReal: string;
  try {
    rootReal = fs.realpathSync(root);
  } catch (error) {
    return err({ code: 'io', message: messageOf(error) });
  }
  const absolute = path.join(rootReal, ...confined.value.split('/'));
  const current = readDigest(absolute);
  if (!current.ok) return current;
  const expected = options.baseDigest === undefined ? current.value : options.baseDigest;
  if (!baseMatches(current.value, expected)) {
    return err({ code: 'conflict', message: 'The file changed since it was read.' });
  }
  const next = digestOf(bytes);
  if (!options.rewriteIdentical && current.value !== null && current.value === next) return ok({ digest: next });
  const parent = path.dirname(absolute);
  const assertInside = (): void => {
    let linked = false;
    try {
      fs.readlinkSync(parent);
      linked = true;
    } catch {
      linked = false;
    }
    if (linked) throw new WriteEscape();
    let again: ReturnType<typeof confine>;
    try {
      again = confine(root, candidate);
    } catch (error) {
      throw new Error(messageOf(error));
    }
    if (!again.ok || again.value !== confined.value) throw new WriteEscape();
  };
  let recorded = false;
  try {
    mkdirRecorded(parent);
    atomicWrite(absolute, bytes, undefined, () => {
      assertInside();
      const again = readDigest(absolute);
      if (!again.ok) throw new Error(again.error.message);
      if (!baseMatches(again.value, expected)) throw new WriteConflict();
      recordBytes(absolute, next);
      recorded = true;
    }, assertInside);
  } catch (error) {
    if (recorded) forgetOwnWrite(absolute);
    if (error instanceof WriteCrashed) throw error;
    if (error instanceof WriteConflict) return err({ code: 'conflict', message: error.message });
    if (error instanceof WriteEscape) return err({ code: 'outside-project', message: error.message });
    return err({ code: 'io', message: messageOf(error) });
  }
  noteOwnWrite();
  return ok({ digest: next });
}

function absoluteIn(rootReal: string, confined: string): string {
  return path.join(rootReal, ...confined.split('/'));
}

function rootRealPath(root: ProjectRoot | HostRoot): Result<string, WriteError> {
  try {
    return ok(fs.realpathSync(root));
  } catch (error) {
    return err({ code: 'io', message: messageOf(error) });
  }
}

function move(root: ProjectRoot, from: string, to: string): Result<true, WriteError> {
  const fromConfined = confine(root, from);
  if (!fromConfined.ok) return err(fromConfined.error);
  const toConfined = confine(root, to);
  if (!toConfined.ok) return err(toConfined.error);
  const rootReal = rootRealPath(root);
  if (!rootReal.ok) return rootReal;
  const fromAbs = absoluteIn(rootReal.value, fromConfined.value);
  const toAbs = absoluteIn(rootReal.value, toConfined.value);
  if (fromAbs === toAbs) return ok(true);
  try {
    fs.lstatSync(toAbs);
    return err({ code: 'conflict', message: 'A file with that name already exists there.' });
  } catch (error) {
    if (!isCode(error, 'ENOENT')) return err({ code: 'io', message: messageOf(error) });
  }
  if (parentLeft(rootReal.value, toAbs)) return err({ code: 'outside-project', message: 'Path is outside the project.' });
  const recorded: string[] = [];
  try {
    recordMove(fromAbs, toAbs, recorded);
    fs.renameSync(fromAbs, toAbs);
    if (parentLeft(rootReal.value, toAbs) || !realpathInside(rootReal.value, toAbs)) {
      undoRename(toAbs, fromAbs);
      throw new WriteEscape();
    }
  } catch (error) {
    for (const abs of recorded) forgetOwnWrite(abs);
    if (error instanceof WriteEscape) return err({ code: 'outside-project', message: error.message });
    return err({ code: 'io', message: messageOf(error) });
  }
  for (const abs of recorded) noteGoneSeen(abs);
  noteOwnWrite();
  return ok(true);
}

function recordMove(fromAbs: string, toAbs: string, recorded: string[]): void {
  const stat = fs.lstatSync(fromAbs);
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    recordDirectory(toAbs);
    recorded.push(toAbs);
    recordGone(fromAbs);
    recorded.push(fromAbs);
    for (const name of fs.readdirSync(fromAbs)) {
      recordMove(path.join(fromAbs, name), path.join(toAbs, name), recorded);
    }
    return;
  }
  if (!stat.isFile()) return;
  recordBytes(toAbs, digestOf(fs.readFileSync(fromAbs)));
  recorded.push(toAbs);
  recordGone(fromAbs);
  recorded.push(fromAbs);
}

function collectGone(absolute: string): string[] {
  const out: string[] = [];
  const visit = (target: string): void => {
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(target);
    } catch (error) {
      if (isCode(error, 'ENOENT')) return;
      throw error;
    }
    if (stat.isDirectory() && !stat.isSymbolicLink()) {
      for (const name of fs.readdirSync(target)) visit(path.join(target, name));
    }
    out.push(target);
  };
  visit(absolute);
  return out;
}

function publishGone(absolute: string): string[] {
  const paths = collectGone(absolute);
  for (const abs of paths) recordGone(abs);
  return paths;
}

function rollback(paths: readonly string[]): void {
  for (const abs of paths) forgetOwnWrite(abs);
}

function remove(root: ProjectRoot | HostRoot, candidate: string, notify = true): Result<true, WriteError> {
  const confined = confine(root, candidate);
  if (!confined.ok) return err(confined.error);
  const rootReal = rootRealPath(root);
  if (!rootReal.ok) return rootReal;
  const absolute = absoluteIn(rootReal.value, confined.value);
  if (parentLeft(rootReal.value, absolute)) return err({ code: 'outside-project', message: 'Path is outside the project.' });
  let recorded: string[] = [];
  try {
    recorded = publishGone(absolute);
    fs.unlinkSync(absolute);
    if (parentLeft(rootReal.value, absolute)) throw new WriteEscape();
  } catch (error) {
    if (isCode(error, 'ENOENT')) {
      for (const abs of recorded) noteGoneSeen(abs);
      if (notify) noteOwnWrite();
      return ok(true);
    }
    rollback(recorded);
    if (error instanceof WriteEscape) return err({ code: 'outside-project', message: error.message });
    return err({ code: 'io', message: messageOf(error) });
  }
  for (const abs of recorded) noteGoneSeen(abs);
  if (notify) noteOwnWrite();
  return ok(true);
}

function removeTree(root: ProjectRoot, candidate: string): Result<true, WriteError> {
  const confined = confine(root, candidate);
  if (!confined.ok) return err(confined.error);
  const rootReal = rootRealPath(root);
  if (!rootReal.ok) return rootReal;
  const absolute = absoluteIn(rootReal.value, confined.value);
  if (parentLeft(rootReal.value, absolute)) return err({ code: 'outside-project', message: 'Path is outside the project.' });
  let recorded: string[] = [];
  try {
    recorded = publishGone(absolute);
    fs.rmSync(absolute, { recursive: true, force: true });
    if (parentLeft(rootReal.value, absolute)) throw new WriteEscape();
  } catch (error) {
    rollback(recorded);
    if (error instanceof WriteEscape) return err({ code: 'outside-project', message: error.message });
    return err({ code: 'io', message: messageOf(error) });
  }
  for (const abs of recorded) noteGoneSeen(abs);
  noteOwnWrite();
  return ok(true);
}

function sweepDir(dir: string): void {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const full = path.join(dir, name);
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(full);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      sweepDir(full);
      continue;
    }
    if (!stat.isFile() || !TEMP_BASENAME.test(name)) continue;
    try {
      fs.unlinkSync(full);
    } catch {
      continue;
    }
  }
}

function sweepStaleTemps(root: ProjectRoot): void {
  try {
    sweepDir(root);
  } catch {
    return;
  }
}

export const projectFs = { write, move, remove, removeTree, sweepStaleTemps };
