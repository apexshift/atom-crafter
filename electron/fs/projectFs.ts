import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_EDITABLE_BYTES } from '../project/assertInProject.ts';
import { atomicWrite, WriteCrashed } from './atomicWrite.ts';
import { confine } from './confine.ts';
import { parseDigest, type Digest, type ProjectRoot } from '../../shared/domain/paths.ts';
import { err, ok, type Result } from '../../shared/result.ts';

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

function digestOf(bytes: Uint8Array): Digest {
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
  try {
    atomicWrite(absolute, bytes, undefined, () => {
      assertInside();
      const again = readDigest(absolute);
      if (!again.ok) throw new Error(again.error.message);
      if (!baseMatches(again.value, expected)) throw new WriteConflict();
    }, assertInside);
  } catch (error) {
    if (error instanceof WriteCrashed) throw error;
    if (error instanceof WriteConflict) return err({ code: 'conflict', message: error.message });
    if (error instanceof WriteEscape) return err({ code: 'outside-project', message: error.message });
    return err({ code: 'io', message: messageOf(error) });
  }
  return ok({ digest: next });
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

export const projectFs = { write, sweepStaleTemps };
