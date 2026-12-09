// @vitest-environment node
// The ratchet (#291) is the enforcement for `@ts-nocheck` that
// eslint.config.js deliberately opts out of — see the comment at the top of
// scripts/ts-nocheck-ratchet.mjs for why. These tests exercise the counting
// logic against real files on disk, since that is what a regression would
// actually touch.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findTsNocheckFiles } from '../../scripts/ts-nocheck-ratchet.mjs';

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function makeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

describe('findTsNocheckFiles', () => {
  it('finds a line-comment @ts-nocheck at the top of a file', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-nocheck-ratchet-'));
    makeFile('src/foo.ts', '// @ts-nocheck — legacy\nexport const x = 1;\n');

    expect(findTsNocheckFiles(dir, ['src'])).toEqual(['src/foo.ts']);
  });

  it('finds a block-comment @ts-nocheck', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-nocheck-ratchet-'));
    makeFile('src/foo.ts', '/* @ts-nocheck */\nexport const x = 1;\n');

    expect(findTsNocheckFiles(dir, ['src'])).toEqual(['src/foo.ts']);
  });

  it('ignores files without the directive', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-nocheck-ratchet-'));
    makeFile('src/foo.ts', 'export const x = 1;\n');

    expect(findTsNocheckFiles(dir, ['src'])).toEqual([]);
  });

  it('ignores a mention of @ts-nocheck that is not a directive comment', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-nocheck-ratchet-'));
    makeFile('src/foo.ts', "export const note = 'do not use @ts-nocheck here';\n");

    expect(findTsNocheckFiles(dir, ['src'])).toEqual([]);
  });

  it('only scans the given directories, and only .ts/.tsx files', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-nocheck-ratchet-'));
    makeFile('src/foo.ts', '// @ts-nocheck\n');
    makeFile('src/foo.js', '// @ts-nocheck\n');
    makeFile('test/bar.ts', '// @ts-nocheck\n');

    expect(findTsNocheckFiles(dir, ['src'])).toEqual(['src/foo.ts']);
  });

  it('tolerates a scan directory that does not exist', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-nocheck-ratchet-'));

    expect(findTsNocheckFiles(dir, ['electron-renderer', 'shared', 'electron-main'])).toEqual([]);
  });

  it('finds nested files across multiple scan directories', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-nocheck-ratchet-'));
    makeFile('electron-renderer/panels/a.tsx', '// @ts-nocheck\n');
    makeFile('electron-main/deep/nested/b.ts', '// @ts-nocheck\n');

    expect(findTsNocheckFiles(dir, ['electron-renderer', 'shared', 'electron-main']).sort()).toEqual(
      ['electron-main/deep/nested/b.ts', 'electron-renderer/panels/a.tsx'].sort(),
    );
  });
});
