import fs from 'node:fs';
import { parseDigest, type Digest } from '../../shared/domain/paths.ts';
import type { WriteConflict } from '../../shared/ipcContracts.ts';
import { digestOf, type WriteError } from './projectFs.ts';
import type { Result } from '../../shared/result.ts';

export function requireBaseDigest(payload: object): Digest | null {
  if (!Object.hasOwn(payload, 'baseDigest')) throw new Error('baseDigest is required');
  const value: unknown = Reflect.get(payload, 'baseDigest');
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('baseDigest is required');
  const parsed = parseDigest(value);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

export function settledWrite(
  absolute: string,
  written: Result<{ digest: Digest }, WriteError>,
  localText: string,
): { ok: true; digest: Digest } | WriteConflict {
  if (!written.ok) {
    if (written.error.code !== 'conflict') throw new Error(written.error.message);
    return conflictOnDisk(absolute, written.error.message, localText);
  }
  return { ok: true, digest: written.value.digest };
}

function conflictOnDisk(absolute: string, message: string, localText: string): WriteConflict {
  const bytes = fs.readFileSync(absolute);
  return {
    ok: false,
    code: 'conflict',
    message,
    diskDigest: digestOf(bytes),
    diskText: bytes.toString('utf8'),
    localText,
  };
}
