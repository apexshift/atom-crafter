// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FS_WRITE_ALLOW_PREFIX, fsWriteBanMessage } from '../../scripts/fs-write-hosts.mjs';
import { fileHasFsWriteCall, findFsWriteFiles } from '../../scripts/fs-write-ratchet.mjs';
import { projectFs } from '../../electron/fs/projectFs';

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function makeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

describe('findFsWriteFiles', () => {
  it('names projectFs.write, which exists', () => {
    expect(typeof projectFs.write).toBe('function');
    expect(FS_WRITE_ALLOW_PREFIX).toBe('electron/fs/');
    expect(fsWriteBanMessage()).toBe(
      'Direct fs writes are only allowed in electron/fs/. Use projectFs.write from electron/fs/projectFs.ts.',
    );
  });

  it('counts a call that follows a template literal', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/after-template.ts', 'const id = `${name}`;\nwriteFileSync(id, "");\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual(['electron/after-template.ts']);
  });

  it('does not count a comment that only mentions writeFileSync', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/note.ts', '// call writeFileSync when the save settles.\nexport const x = 1;\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual([]);
    expect(fileHasFsWriteCall('note.ts', '// call writeFileSync when the save settles.\n')).toBe(false);
  });

  it('does not count a string that only mentions writeFileSync', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/quoted.ts', 'const text = "writeFileSync(a, b)";\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual([]);
  });

  it('counts a file once when it calls writeFileSync twice', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/twice.ts', 'writeFileSync("a", "");\nwriteFileSync("b", "");\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual(['electron/twice.ts']);
  });

  it('skips electron/fs/ and still counts electron/fs-extra/ and electron/not-fs/', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/fs/projectFs.ts', 'writeFileSync("a", "");\n');
    makeFile('electron/fs/atomicWrite.ts', 'renameSync("a", "b");\n');
    makeFile('electron/fs-extra/x.ts', 'writeFileSync("a", "");\n');
    makeFile('electron/not-fs/x.ts', 'writeFileSync("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual(['electron/fs-extra/x.ts', 'electron/not-fs/x.ts']);
  });

  it('counts fs.writeFileSync and fs.promises.writeFile', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/member.ts', 'fs.writeFileSync("a", "");\n');
    makeFile('electron/promises.ts', 'await fs.promises.writeFile("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual(['electron/member.ts', 'electron/promises.ts']);
  });

  it('counts rename, unlink, and rm in both forms', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/rename.ts', 'await rename("a", "b");\n');
    makeFile('electron/renameSync.ts', 'renameSync("a", "b");\n');
    makeFile('electron/unlink.ts', 'await unlink("a");\n');
    makeFile('electron/unlinkSync.ts', 'unlinkSync("a");\n');
    makeFile('electron/rm.ts', 'await rm("a");\n');
    makeFile('electron/rmSync.ts', 'rmSync("a");\n');
    makeFile('electron/writeFile.ts', 'await writeFile("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual([
      'electron/rename.ts',
      'electron/renameSync.ts',
      'electron/rm.ts',
      'electron/rmSync.ts',
      'electron/unlink.ts',
      'electron/unlinkSync.ts',
      'electron/writeFile.ts',
    ]);
  });

  it('does not count appendFileSync', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/append.ts', 'appendFileSync("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual([]);
  });

  it('ignores an identifier that is never called', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile(
      'electron/alias.ts',
      'const writeFileSync = 1;\nconst rmSync = writeFileSync;\nexport const x = rmSync;\n',
    );

    expect(findFsWriteFiles(dir, ['electron'])).toEqual([]);
  });

  it('only scans the given directories, and only script files', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron/a.ts', 'writeFileSync("a", "");\n');
    makeFile('electron/b.md', 'writeFileSync("a", "");\n');
    makeFile('test/c.ts', 'writeFileSync("a", "");\n');
    makeFile('src/d.ts', 'writeFileSync("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron'])).toEqual(['electron/a.ts']);
  });

  it('tolerates a scan directory that does not exist', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));

    expect(findFsWriteFiles(dir, ['electron'])).toEqual([]);
  });
});
