// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { confine } from '../../electron-main/documents/confine.ts';
import { parseDigest, parseProjectRoot } from '../../shared/domain/paths.ts';

const tmpDirs: string[] = [];

function makeTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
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

test('rejects a symlink whose real path is outside the project', () => {
  const rootDir = makeTmp('confine-root-');
  const outside = makeTmp('confine-outside-');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
  fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(rootDir, 'link'));

  const result = confine(projectRoot(rootDir), 'link');

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe('outside-project');
});

test('rejects a path that contains a .. segment', () => {
  const rootDir = makeTmp('confine-root-');
  fs.mkdirSync(path.join(rootDir, 'nested'));
  fs.writeFileSync(path.join(rootDir, 'inside.txt'), 'inside');

  const result = confine(projectRoot(rootDir), 'nested/../inside.txt');

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe('outside-project');
});

test('rejects an absolute path outside the project', () => {
  const rootDir = makeTmp('confine-root-');
  const outside = makeTmp('confine-outside-');
  const secret = path.join(outside, 'secret.txt');
  fs.writeFileSync(secret, 'secret');

  const result = confine(projectRoot(rootDir), secret);

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe('outside-project');
});

test('rejects a new file under a directory symlink that points outside the project', () => {
  const rootDir = makeTmp('confine-root-');
  const outside = makeTmp('confine-outside-');
  fs.symlinkSync(outside, path.join(rootDir, 'escape'));

  const result = confine(projectRoot(rootDir), 'escape/new.txt');

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe('outside-project');
});

test('accepts an existing file inside the project', () => {
  const rootDir = makeTmp('confine-root-');
  fs.mkdirSync(path.join(rootDir, 'nested'));
  fs.writeFileSync(path.join(rootDir, 'nested', 'file.txt'), 'ok');

  const root = projectRoot(rootDir);
  const result = confine(root, 'nested/file.txt');
  const absolute = confine(root, path.join(root, 'nested', 'file.txt'));

  expect(result.ok).toBe(true);
  if (result.ok) expect(result.value).toBe('nested/file.txt');
  expect(absolute.ok).toBe(true);
  if (absolute.ok) expect(absolute.value).toBe('nested/file.txt');
});

test('accepts a new file whose parent directories are not created yet', () => {
  const rootDir = makeTmp('confine-root-');

  const result = confine(projectRoot(rootDir), 'src/pages/index.astro');

  expect(result.ok).toBe(true);
  if (result.ok) expect(result.value).toBe('src/pages/index.astro');
});

test('rejects a new directory under a symlink that points outside the project', () => {
  const rootDir = makeTmp('confine-root-');
  const outside = makeTmp('confine-outside-');
  fs.mkdirSync(path.join(rootDir, 'src'));
  fs.symlinkSync(outside, path.join(rootDir, 'src', 'escape'));

  const result = confine(projectRoot(rootDir), 'src/escape/made');

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe('outside-project');
});

test('accepts a new file under a real directory inside the project', () => {
  const rootDir = makeTmp('confine-root-');
  fs.mkdirSync(path.join(rootDir, 'nested'));

  const result = confine(projectRoot(rootDir), 'nested/new.txt');

  expect(result.ok).toBe(true);
  if (result.ok) expect(result.value).toBe('nested/new.txt');
});

test('accepts a symlink whose real target stays inside the project', () => {
  const rootDir = makeTmp('confine-root-');
  fs.mkdirSync(path.join(rootDir, 'nested'));
  fs.writeFileSync(path.join(rootDir, 'nested', 'file.txt'), 'ok');
  fs.symlinkSync(path.join(rootDir, 'nested', 'file.txt'), path.join(rootDir, 'alias'));
  fs.symlinkSync(path.join(rootDir, 'nested'), path.join(rootDir, 'dir-alias'));

  const file = confine(projectRoot(rootDir), 'alias');
  const created = confine(projectRoot(rootDir), 'dir-alias/new.txt');

  expect(file.ok).toBe(true);
  if (file.ok) expect(file.value).toBe('nested/file.txt');
  expect(created.ok).toBe(true);
  if (created.ok) expect(created.value).toBe('nested/new.txt');
});

test('rejects a project root with a trailing separator', () => {
  const rootDir = makeTmp('confine-root-');
  const result = parseProjectRoot(`${fs.realpathSync(rootDir)}${path.sep}`);

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe('project-root-invalid');
});

test('rejects every digest that is not 64 lowercase hex characters', () => {
  const hex = 'a'.repeat(64);
  const accepted = parseDigest(hex);
  expect(accepted.ok).toBe(true);
  if (accepted.ok) expect(accepted.value).toBe(hex);

  const rejected = ['', 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), `g${'a'.repeat(63)}`];
  for (const candidate of rejected) {
    const result = parseDigest(candidate);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('digest-invalid');
  }
});
