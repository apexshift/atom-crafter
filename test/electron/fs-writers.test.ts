// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { removeHostFile, writeHostBytes } from '../../electron-main/documents/hostFs.ts';
import { clearOwnWrites, setOwnWriteListener } from '../../electron-main/documents/ownWrite.ts';
import { replaceProjectText, writeProjectFiles, writeProjectText } from '../../electron-main/documents/projectText.ts';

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

test('writeProjectText leaves an existing file in place', () => {
  const root = makeTmp('text-create-');
  fs.mkdirSync(path.join(root, 'src'));
  const file = path.join(root, 'src', 'page.astro');
  fs.writeFileSync(file, 'external\n');

  expect(() => writeProjectText(root, file, 'version-two\n')).toThrow(/changed/);
  expect(fs.readFileSync(file, 'utf8')).toBe('external\n');
});

test('replaceProjectText writes the new bytes over the current file', () => {
  const root = makeTmp('text-replace-');
  fs.mkdirSync(path.join(root, 'src'));
  const file = path.join(root, 'src', 'page.astro');
  fs.writeFileSync(file, 'external\n');

  replaceProjectText(root, file, 'version-two\n');

  expect(fs.readFileSync(file, 'utf8')).toBe('version-two\n');
});

test('removeHostFile does not tell the project that a page changed', () => {
  clearOwnWrites();
  const root = makeTmp('host-quiet-');
  const file = path.join(root, 'thumb.png');
  fs.writeFileSync(file, 'png');
  let notes = 0;
  setOwnWriteListener(() => {
    notes += 1;
  });
  try {
    removeHostFile(root, file);
    expect(notes).toBe(0);
    expect(fs.existsSync(file)).toBe(false);
  } finally {
    setOwnWriteListener(() => {});
  }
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
