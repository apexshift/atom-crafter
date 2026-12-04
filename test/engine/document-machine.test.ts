import { expect, expectTypeOf, test } from 'vitest';
import { parseDigest, type Digest } from '../../shared/domain/paths.ts';
import { clean, startWrite, step, type Document } from '../../engine/document/machine.ts';

const BASE = 'a'.repeat(64);
const DISK = 'b'.repeat(64);
const WROTE = 'c'.repeat(64);

function digest(hex: string): Digest {
  const parsed = parseDigest(hex);
  if (!parsed.ok) throw new Error(parsed.error.code);
  return parsed.value;
}

const base = digest(BASE);
const disk = digest(DISK);
const wrote = digest(WROTE);

function editing(intents: readonly string[]): Document<string> {
  return intents.reduce((document, edit) => step(document, { type: 'Intent', edit }), clean<string>(base));
}

test('an intent from clean moves the document to editing and keeps that digest as the base', () => {
  expect(step(clean(base), { type: 'Intent', edit: 'color: red' })).toEqual({
    status: 'editing',
    base,
    intents: ['color: red'],
  });
});

test('a later intent stays on the same base', () => {
  expect(step(editing(['color: red']), { type: 'Intent', edit: 'padding: 8px' })).toEqual({
    status: 'editing',
    base,
    intents: ['color: red', 'padding: 8px'],
  });
});

test('DiskChanged during editing keeps the document editing when the digest is still the base', () => {
  const open = editing(['color: red']);
  expect(step(open, { type: 'DiskChanged', digest: base })).toEqual(open);
});

test('DiskChanged during editing moves to conflict when the digest differs and keeps the unwritten edit', () => {
  expect(step(editing(['color: red', 'padding: 8px']), { type: 'DiskChanged', digest: disk })).toEqual({
    status: 'conflict',
    base,
    disk,
    mine: ['color: red', 'padding: 8px'],
  });
});

test('startWrite from editing moves to writing and keeps the base', () => {
  expect(startWrite(editing(['color: red']), 'body{color:red}')).toEqual({
    status: 'writing',
    base,
    bytes: 'body{color:red}',
  });
});

test('startWrite from conflict does not enter writing', () => {
  const conflict = step(editing(['color: red']), { type: 'DiskChanged', digest: disk });
  expect(startWrite(conflict, 'body{color:red}')).toEqual(conflict);
});

test('WriteOk from writing moves to clean with the digest of the bytes just written', () => {
  const writing = startWrite(editing(['color: red']), 'body{color:red}');
  expect(step(writing, { type: 'WriteOk', digest: wrote })).toEqual({ status: 'clean', digest: wrote });
});

test('WriteFailed from writing moves to failed and keeps the base and the bytes', () => {
  const writing = startWrite(editing(['color: red']), 'body{color:red}');
  expect(step(writing, { type: 'WriteFailed' })).toEqual({
    status: 'failed',
    base,
    bytes: 'body{color:red}',
  });
});

test('Resolve from conflict ends editing against the disk digest and keeps the unwritten edit', () => {
  const conflict = step(editing(['color: red']), { type: 'DiskChanged', digest: disk });
  expect(step(conflict, { type: 'Resolve' })).toEqual({
    status: 'editing',
    base: disk,
    intents: ['color: red'],
  });
});

test('Resolve from failed ends writing the same bytes', () => {
  const failed = step(startWrite(editing(['color: red']), 'body{color:red}'), { type: 'WriteFailed' });
  expect(step(failed, { type: 'Resolve' })).toEqual({
    status: 'writing',
    base,
    bytes: 'body{color:red}',
  });
});

test('DiskChanged on a clean document adopts the new digest', () => {
  expect(step(clean(base), { type: 'DiskChanged', digest: disk })).toEqual({ status: 'clean', digest: disk });
});

test('an intent during conflict stays in conflict and keeps the new edit', () => {
  const conflict = step(editing(['color: red']), { type: 'DiskChanged', digest: disk });
  expect(step(conflict, { type: 'Intent', edit: 'padding: 8px' })).toEqual({
    status: 'conflict',
    base,
    disk,
    mine: ['color: red', 'padding: 8px'],
  });
});

test('DiskChanged during conflict records the new disk digest and keeps the unwritten edit', () => {
  const conflict = step(editing(['color: red']), { type: 'DiskChanged', digest: disk });
  const later = digest('d'.repeat(64));
  expect(step(conflict, { type: 'DiskChanged', digest: later })).toEqual({
    status: 'conflict',
    base,
    disk: later,
    mine: ['color: red'],
  });
});

test('DiskChanged during writing leaves that write in flight', () => {
  const writing = startWrite(editing(['color: red']), 'body{color:red}');
  expect(step(writing, { type: 'DiskChanged', digest: disk })).toEqual(writing);
});

test('a document value has one status', () => {
  expectTypeOf<Document<string>['status']>().toEqualTypeOf<
    'clean' | 'editing' | 'writing' | 'conflict' | 'failed'
  >();
  type Clean = Extract<Document<string>, { status: 'clean' }>;
  type Writing = Extract<Document<string>, { status: 'writing' }>;
  expectTypeOf<(Clean & Writing)['status']>().toEqualTypeOf<never>();
  const open = editing(['color: red']);
  if (open.status !== 'editing') throw new Error(open.status);
  // @ts-expect-error — an editing document has no clean digest
  void open.digest;
  expect(open.status).toBe('editing');
});
