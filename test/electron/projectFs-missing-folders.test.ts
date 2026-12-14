// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { MAX_EDITABLE_BYTES } from '../../electron-main/documents/inProject.ts';
import { projectFs } from '../../electron-main/documents/projectFs.ts';
import { clearOwnWrites, matchesOwnWrite } from '../../electron-main/documents/ownWrite.ts';
import { parseDigest, parseProjectRoot } from '../../shared/domain/paths.ts';

const tmpDirs: string[] = [];

function makeTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function projectRoot(dir: string) {
  const parsed = parseProjectRoot(fs.realpathSync(dir));
  if (!parsed.ok) throw new Error(parsed.error.code);
  return parsed.value;
}

afterEach(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
});

test('a new file in missing folders creates the folders as the app own write', () => {
  clearOwnWrites();
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);

  const created = projectFs.write(root, 'src/styles/elements.css', bytes('a {}\n'), { baseDigest: null });

  expect(created.ok).toBe(true);
  expect(fs.readFileSync(path.join(rootDir, 'src', 'styles', 'elements.css'), 'utf8')).toBe('a {}\n');
  expect(matchesOwnWrite(path.join(rootDir, 'src'), null, true)).toBe(true);
  expect(matchesOwnWrite(path.join(rootDir, 'src', 'styles'), null, true)).toBe(true);
});

test('a write that cannot proceed creates no missing folder', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const parsed = parseDigest(crypto.createHash('sha256').update('elsewhere').digest('hex'));
  if (!parsed.ok) throw new Error(parsed.error.code);

  const conflict = projectFs.write(root, 'src/styles/a.css', bytes('a {}\n'), { baseDigest: parsed.value });
  const tooLarge = projectFs.write(root, 'big/b.bin', new Uint8Array(MAX_EDITABLE_BYTES + 1), { baseDigest: null });

  expect(conflict.ok).toBe(false);
  if (!conflict.ok) expect(conflict.error.code).toBe('conflict');
  expect(tooLarge.ok).toBe(false);
  expect(fs.readdirSync(rootDir)).toEqual([]);
});

test('missing folders under a symlink that leaves the project are not created', () => {
  const rootDir = makeTmp('project-');
  const outside = makeTmp('project-out-');
  const root = projectRoot(rootDir);
  fs.symlinkSync(path.join(outside, 'gone'), path.join(rootDir, 'dangling'));
  fs.symlinkSync(outside, path.join(rootDir, 'link'));

  const dangling = projectFs.write(root, 'dangling/styles/a.css', bytes('a {}\n'), { baseDigest: null });
  const linked = projectFs.write(root, 'link/styles/a.css', bytes('a {}\n'), { baseDigest: null });

  expect(dangling.ok).toBe(false);
  if (!dangling.ok) expect(['outside-project', 'io']).toContain(dangling.error.code);
  expect(linked.ok).toBe(false);
  if (!linked.ok) expect(linked.error.code).toBe('outside-project');
  expect(fs.readdirSync(outside)).toEqual([]);
});
