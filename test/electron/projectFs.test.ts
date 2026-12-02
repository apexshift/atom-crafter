// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { atomicWrite, retryWindowsRename, WriteCrashed, type CrashPoint } from '../../electron/fs/atomicWrite.ts';

const tmpDirs: string[] = [];

function makeTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function errno(code: string): Error {
  const error = new Error(code);
  Object.assign(error, { code });
  return error;
}

afterEach(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
});

test('replaces a file with the full new bytes and leaves no temp file', () => {
  const dir = makeTmp('atomic-');
  const target = path.join(dir, 'page.txt');
  fs.writeFileSync(target, 'old-bytes');
  fs.chmodSync(target, 0o640);

  atomicWrite(target, bytes('new-bytes'));

  expect(fs.readFileSync(target, 'utf8')).toBe('new-bytes');
  expect(fs.statSync(target).mode & 0o777).toBe(0o640);
  expect(fs.readdirSync(dir).filter((name) => name.includes('acwrite'))).toEqual([]);
});

test('a crash before rename leaves the previous bytes and a temp file', () => {
  const points: CrashPoint[] = ['temp', 'fsync-file'];
  for (const after of points) {
    const dir = makeTmp('atomic-');
    const target = path.join(dir, 'page.txt');
    fs.writeFileSync(target, 'old-bytes');

    expect(() => atomicWrite(target, bytes('new-bytes'), after)).toThrow(WriteCrashed);
    expect(fs.readFileSync(target, 'utf8')).toBe('old-bytes');
    expect(fs.readdirSync(dir).some((name) => /^\.acwrite-[0-9a-f-]+\.tmp$/.test(name))).toBe(true);
  }
});

test('a crash after rename leaves only the new bytes', () => {
  const points: CrashPoint[] = ['rename', 'fsync-dir'];
  for (const after of points) {
    const dir = makeTmp('atomic-');
    const target = path.join(dir, 'page.txt');
    fs.writeFileSync(target, 'old-bytes');

    expect(() => atomicWrite(target, bytes('new-bytes'), after)).toThrow(WriteCrashed);
    expect(fs.readFileSync(target, 'utf8')).toBe('new-bytes');
    expect(fs.readdirSync(dir).some((name) => name.includes('acwrite'))).toBe(false);
  }
});

test('the Windows rename retry repeats after EPERM and EBUSY and stops on ENOENT', () => {
  const waits: number[] = [];
  let eperm = 0;
  retryWindowsRename(
    () => {
      eperm += 1;
      if (eperm === 1) throw errno('EPERM');
    },
    (ms) => {
      waits.push(ms);
    },
    'win32',
  );
  expect(eperm).toBe(2);
  const waited = waits[0];
  if (waited === undefined) throw new Error('The rename retry did not wait.');
  expect(waited).toBeGreaterThan(0);

  let ebusy = 0;
  retryWindowsRename(
    () => {
      ebusy += 1;
      if (ebusy === 1) throw errno('EBUSY');
    },
    () => {},
    'win32',
  );
  expect(ebusy).toBe(2);

  let enoent = 0;
  expect(() =>
    retryWindowsRename(
      () => {
        enoent += 1;
        throw errno('ENOENT');
      },
      () => {
        throw new Error('ENOENT must not wait');
      },
      'win32',
    ),
  ).toThrow('ENOENT');
  expect(enoent).toBe(1);

  let otherPlatform = 0;
  expect(() =>
    retryWindowsRename(
      () => {
        otherPlatform += 1;
        throw errno('EPERM');
      },
      () => {
        throw new Error('a non-Windows rename must not wait');
      },
      'darwin',
    ),
  ).toThrow('EPERM');
  expect(otherPlatform).toBe(1);
});
