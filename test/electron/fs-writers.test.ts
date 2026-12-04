// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { removeHostFile, writeHostBytes } from '../../electron/fs/hostFs.ts';
import { writeProjectFiles } from '../../electron/fs/projectText.ts';

const tmpDirs: string[] = [];

function makeTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
});

test('a host write reads back and a path outside the host directory is refused', () => {
  const root = makeTmp('host-root-');
  const outside = makeTmp('host-outside-');
  const target = path.join(root, 'shot.png');
  const bytes = Buffer.from([1, 2, 3, 4]);

  writeHostBytes(root, target, bytes);

  expect(fs.readFileSync(target).equals(bytes)).toBe(true);
  expect(() => writeHostBytes(root, path.join(outside, 'shot.png'), bytes)).toThrow(/outside the host directory/);
  expect(fs.existsSync(path.join(outside, 'shot.png'))).toBe(false);
});

test('a host remove deletes the file and a missing file is fine', () => {
  const root = makeTmp('host-remove-');
  const target = path.join(root, 'gone.json');
  fs.writeFileSync(target, '{"ok":true}');

  removeHostFile(root, target);
  removeHostFile(root, target);

  expect(fs.existsSync(target)).toBe(false);
});

test('project files land together and an outside path writes nothing', () => {
  const root = makeTmp('project-files-');
  const outside = makeTmp('project-files-out-');
  const kept = path.join(root, 'kept.txt');
  fs.writeFileSync(kept, 'old');
  fs.mkdirSync(path.join(root, '.atom-crafter'));

  writeProjectFiles(
    root,
    new Map([
      [path.join(root, '.atom-crafter', 'state.json'), '{"n":1}\n'],
      [path.join(root, 'src', 'pages', 'index.astro'), 'new page\n'],
    ]),
  );

  expect(fs.readFileSync(path.join(root, '.atom-crafter', 'state.json'), 'utf8')).toBe('{"n":1}\n');
  expect(fs.readFileSync(path.join(root, 'src', 'pages', 'index.astro'), 'utf8')).toBe('new page\n');

  expect(() =>
    writeProjectFiles(
      root,
      new Map([
        [kept, 'new'],
        [path.join(outside, 'secret.txt'), 'nope'],
      ]),
    ),
  ).toThrow(/outside the project/);
  expect(fs.readFileSync(kept, 'utf8')).toBe('old');
  expect(fs.existsSync(path.join(outside, 'secret.txt'))).toBe(false);
});

test('a batch write through a shortcut does not create the outside directory', () => {
  const root = makeTmp('project-link-');
  const outside = makeTmp('project-link-out-');
  fs.mkdirSync(path.join(root, 'src'));
  fs.symlinkSync(outside, path.join(root, 'src', 'escape'));

  expect(() =>
    writeProjectFiles(root, new Map([[path.join(root, 'src', 'escape', 'nested', 'page.astro'), 'page\n']])),
  ).toThrow(/outside the project/);

  expect(fs.existsSync(path.join(outside, 'nested'))).toBe(false);
  expect(fs.readdirSync(outside)).toEqual([]);
});
