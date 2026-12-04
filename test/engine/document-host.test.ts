import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import { openDocument } from '../../engine/document/documentHost.ts';
import { parseDigest, type Digest } from '../../shared/domain/paths.ts';
import { err, ok, type Result } from '../../shared/result.ts';

const BASE = 'a'.repeat(64);
const DISK = 'b'.repeat(64);
const WROTE = 'c'.repeat(64);
const BYTES = 'body{color:red}';
const TIMER_MS = 150;

function digest(hex: string): Digest {
  const parsed = parseDigest(hex);
  if (!parsed.ok) throw new Error(parsed.error.code);
  return parsed.value;
}

const base = digest(BASE);
const disk = digest(DISK);
const wrote = digest(WROTE);

type WriteCall = { bytes: string; base: Digest };

function harness(diskDigest: Digest, writeResult: Result<{ digest: Digest }, { code: string; message: string }>) {
  const writes: WriteCall[] = [];
  const scheduled: { ms: number; run: () => void; cancelled: boolean }[] = [];
  const host = openDocument<string>(base, {
    readDigest: () => diskDigest,
    write: (bytes, writeBase) => {
      writes.push({ bytes, base: writeBase });
      return writeResult;
    },
  }, (run, ms) => {
    const entry = { ms, run, cancelled: false };
    scheduled.push(entry);
    return () => {
      entry.cancelled = true;
    };
  });
  host.intent('color: red');
  return { host, writes, scheduled };
}

test('a save whose disk digest matches the base completes and the document is clean with the new digest', () => {
  const { host, writes, scheduled } = harness(base, ok({ digest: wrote }));
  const saved = host.save(BYTES);
  expect(saved).toEqual({ ok: true, digest: wrote });
  expect(writes).toEqual([{ bytes: BYTES, base }]);
  expect(host.document()).toEqual({ status: 'clean', digest: wrote });
  expect(scheduled).toEqual([]);
});

test('a save whose disk digest differs from the base does not write and the document is in conflict', () => {
  const { host, writes } = harness(disk, ok({ digest: wrote }));
  const saved = host.save(BYTES);
  expect(saved).toEqual({ ok: false, status: 'conflict' });
  expect(writes).toEqual([]);
  expect(host.document()).toEqual({
    status: 'conflict',
    base,
    disk,
    mine: ['color: red'],
  });
});

test('a failed write leaves the document failed and does not report success', () => {
  const { host, writes } = harness(base, err({ code: 'io', message: 'disk full' }));
  const saved = host.save(BYTES);
  expect(saved).toEqual({ ok: false, status: 'failed' });
  expect(writes).toEqual([{ bytes: BYTES, base }]);
  expect(host.document()).toEqual({ status: 'failed', base, bytes: BYTES });
});

test('a later save from clean does not write the same bytes again', () => {
  const { host, writes } = harness(base, ok({ digest: wrote }));
  host.save(BYTES);
  const again = host.save(BYTES);
  expect(again).toEqual({ ok: false, status: 'clean' });
  expect(writes).toEqual([{ bytes: BYTES, base }]);
  expect(host.document()).toEqual({ status: 'clean', digest: wrote });
});

test('the host timer runs a follow-up and does not write', () => {
  const { host, writes, scheduled } = harness(base, ok({ digest: wrote }));
  host.save(BYTES);
  let first = false;
  let second = false;
  host.defer(() => {
    first = true;
  });
  host.defer(() => {
    second = true;
  });
  expect(scheduled.map((entry) => entry.ms)).toEqual([TIMER_MS, TIMER_MS]);
  expect(scheduled[0]?.cancelled).toBe(true);
  scheduled[0]?.run();
  scheduled[1]?.run();
  expect(first).toBe(false);
  expect(second).toBe(true);
  expect(writes).toEqual([{ bytes: BYTES, base }]);
});

test('the machine performs no I/O', () => {
  const source = readFileSync(path.join(process.cwd(), 'engine/document/machine.ts'), 'utf8');
  expect(source).not.toContain('node:fs');
  expect(source).not.toContain('projectFs');
  expect(source).not.toContain('setTimeout');
});
