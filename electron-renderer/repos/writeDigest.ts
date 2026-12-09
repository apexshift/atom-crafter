import { parseDigest, type Digest } from '../../shared/domain/paths.ts';

export type SaveFailure = { ok: false; code: 'error'; message: string };

export function digestForWrite(value: string | null): { ok: true; digest: Digest | null } | SaveFailure {
  if (value === null) return { ok: true, digest: null };
  const parsed = parseDigest(value);
  if (!parsed.ok) return { ok: false, code: 'error', message: parsed.error.message };
  return { ok: true, digest: parsed.value };
}
