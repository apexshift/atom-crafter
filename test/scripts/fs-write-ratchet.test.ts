// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FS_WRITE_ALLOW_PREFIX, fsWriteBanMessage } from '../../scripts/fs-write-hosts.mjs';
import { fileHasFsWriteCall, findFsWriteFiles } from '../../scripts/fs-write-ratchet.mjs';
import { projectFs } from '../../electron-main/documents/projectFs';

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
    expect(FS_WRITE_ALLOW_PREFIX).toBe('electron-main/documents/');
    expect(fsWriteBanMessage()).toBe(
      'Direct fs writes are only allowed in electron-main/documents/. Use projectFs.write from electron-main/documents/projectFs.ts.',
    );
  });

  it('counts a call that follows a template literal', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/after-template.ts', 'const id = `${name}`;\nwriteFileSync(id, "");\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual(['electron-main/after-template.ts']);
  });

  it('does not count a comment that only mentions writeFileSync', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/note.ts', '// call writeFileSync when the save settles.\nexport const x = 1;\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual([]);
    expect(fileHasFsWriteCall('note.ts', '// call writeFileSync when the save settles.\n')).toBe(false);
  });

  it('does not count a string that only mentions writeFileSync', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/quoted.ts', 'const text = "writeFileSync(a, b)";\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual([]);
  });

  it('counts a file once when it calls writeFileSync twice', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/twice.ts', 'writeFileSync("a", "");\nwriteFileSync("b", "");\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual(['electron-main/twice.ts']);
  });

  it('skips electron-main/documents/ and still counts electron-main/documents-extra/ and electron-main/not-documents/', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/documents/projectFs.ts', 'writeFileSync("a", "");\n');
    makeFile('electron-main/documents/atomicWrite.ts', 'renameSync("a", "b");\n');
    makeFile('electron-main/documents-extra/x.ts', 'writeFileSync("a", "");\n');
    makeFile('electron-main/not-documents/x.ts', 'writeFileSync("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual(['electron-main/documents-extra/x.ts', 'electron-main/not-documents/x.ts']);
  });

  it('counts fs.writeFileSync and fs.promises.writeFile', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/member.ts', 'fs.writeFileSync("a", "");\n');
    makeFile('electron-main/promises.ts', 'await fs.promises.writeFile("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual(['electron-main/member.ts', 'electron-main/promises.ts']);
  });

  it('counts rename, unlink, and rm in both forms', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/rename.ts', 'await rename("a", "b");\n');
    makeFile('electron-main/renameSync.ts', 'renameSync("a", "b");\n');
    makeFile('electron-main/unlink.ts', 'await unlink("a");\n');
    makeFile('electron-main/unlinkSync.ts', 'unlinkSync("a");\n');
    makeFile('electron-main/rm.ts', 'await rm("a");\n');
    makeFile('electron-main/rmSync.ts', 'rmSync("a");\n');
    makeFile('electron-main/writeFile.ts', 'await writeFile("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual([
      'electron-main/rename.ts',
      'electron-main/renameSync.ts',
      'electron-main/rm.ts',
      'electron-main/rmSync.ts',
      'electron-main/unlink.ts',
      'electron-main/unlinkSync.ts',
      'electron-main/writeFile.ts',
    ]);
  });

  it('does not count appendFileSync', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/append.ts', 'appendFileSync("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual([]);
  });

  it('ignores an identifier that is never called', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile(
      'electron-main/alias.ts',
      'const writeFileSync = 1;\nconst rmSync = writeFileSync;\nexport const x = rmSync;\n',
    );

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual([]);
  });

  it('only scans the given directories, and only script files', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));
    makeFile('electron-main/a.ts', 'writeFileSync("a", "");\n');
    makeFile('electron-main/b.md', 'writeFileSync("a", "");\n');
    makeFile('test/c.ts', 'writeFileSync("a", "");\n');
    makeFile('src/d.ts', 'writeFileSync("a", "");\n');

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual(['electron-main/a.ts']);
  });

  it('tolerates a scan directory that does not exist', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-write-ratchet-'));

    expect(findFsWriteFiles(dir, ['electron-main'])).toEqual([]);
  });
});
