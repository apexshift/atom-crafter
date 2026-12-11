// @vitest-environment node
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, expect, test } from 'vitest';
import { MAX_EDITABLE_BYTES } from '../../electron-main/documents/inProject.ts';
import { atomicWrite, retryWindowsRename, WriteCrashed, type CrashPoint } from '../../electron-main/documents/atomicWrite.ts';
import { projectFs } from '../../electron-main/documents/projectFs.ts';
import { clearOwnWrites, matchesOwnWrite } from '../../electron-main/documents/ownWrite.ts';
import { parseDigest, parseProjectRoot } from '../../shared/domain/paths.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmpDirs: string[] = [];

function makeTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function sha256(data: Uint8Array): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function errno(code: string): Error {
  const error = new Error(code);
  Object.assign(error, { code });
  return error;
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

test('replaces a file with the full new bytes and leaves no temp file', () => {
  const dir = makeTmp('atomic-');
  const target = path.join(dir, 'page.txt');
  fs.writeFileSync(target, 'old-bytes');
  fs.chmodSync(target, 0o640);

  atomicWrite(target, bytes('new-bytes'));

  expect(fs.readFileSync(target, 'utf8')).toBe('new-bytes');
  if (process.platform !== 'win32') expect(fs.statSync(target).mode & 0o777).toBe(0o640);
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
    projectFs.sweepStaleTemps(projectRoot(dir));
    expect(fs.readFileSync(target, 'utf8')).toBe('old-bytes');
    expect(fs.readdirSync(dir).some((name) => name.endsWith('.tmp'))).toBe(false);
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
    projectFs.sweepStaleTemps(projectRoot(dir));
    expect(fs.readFileSync(target, 'utf8')).toBe('new-bytes');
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

  let limited = 0;
  expect(() =>
    retryWindowsRename(
      () => {
        limited += 1;
        throw errno('EPERM');
      },
      () => {},
      'win32',
    ),
  ).toThrow('EPERM');
  expect(limited).toBe(5);
});

test('a failed rename removes the temp file and leaves the target', () => {
  const dir = makeTmp('atomic-');
  const target = path.join(dir, 'page');
  fs.mkdirSync(target);

  expect(() => atomicWrite(target, bytes('new-bytes'))).toThrow();

  expect(fs.readdirSync(dir)).toEqual(['page']);
  expect(fs.statSync(target).isDirectory()).toBe(true);
});

test('an external write between the digest and the save returns conflict', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const payload = bytes('version-one');
  const created = projectFs.write(root, 'page.txt', payload, { baseDigest: null });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  expect(created.value.digest).toBe(sha256(payload));

  const target = path.join(rootDir, 'page.txt');
  fs.writeFileSync(target, 'external');
  const saved = projectFs.write(root, 'page.txt', bytes('version-two'), { baseDigest: created.value.digest });
  expect(saved.ok).toBe(false);
  if (saved.ok) return;
  expect(saved.error.code).toBe('conflict');
  expect(fs.readFileSync(target, 'utf8')).toBe('external');
});

test('an external write that lands while the temp file exists returns conflict', async () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const original = bytes('version-one');
  const created = projectFs.write(root, 'page.txt', original, { baseDigest: null });
  expect(created.ok).toBe(true);
  if (!created.ok) return;

  const childPath = path.join(os.tmpdir(), `ac-race-${crypto.randomUUID()}.ts`);
  const projectFsPath = path.join(here, '..', '..', 'electron-main', 'documents', 'projectFs.ts');
  const pathsPath = path.join(here, '..', '..', 'shared', 'domain', 'paths.ts');
  fs.writeFileSync(
    childPath,
    [
      `import fs from 'node:fs';`,
      `import { projectFs } from ${JSON.stringify(pathToFileURL(projectFsPath).href)};`,
      `import { parseDigest, parseProjectRoot } from ${JSON.stringify(pathToFileURL(pathsPath).href)};`,
      `const parsed = parseProjectRoot(fs.realpathSync(${JSON.stringify(rootDir)}));`,
      `if (!parsed.ok) throw new Error(parsed.error.message);`,
      `const digest = parseDigest(${JSON.stringify(created.value.digest)});`,
      `if (!digest.ok) throw new Error(digest.error.message);`,
      `const payload = new Uint8Array(5 * 1024 * 1024);`,
      `payload.fill(7);`,
      `const result = projectFs.write(parsed.value, 'page.txt', payload, { baseDigest: digest.value });`,
      `process.stdout.write(JSON.stringify(result));`,
    ].join('\n'),
  );

  const child = spawn(process.execPath, ['--experimental-strip-types', childPath], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, AC_WRITE_HOLD_MS: '800' },
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk;
  });
  const target = path.join(rootDir, 'page.txt');
  const started = Date.now();
  let wroteExternal = false;
  while (Date.now() - started < 15000) {
    if (fs.readdirSync(rootDir).some((name) => name.startsWith('.acwrite-') && name.endsWith('.tmp'))) {
      fs.writeFileSync(target, 'external');
      wroteExternal = true;
      break;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
  }
  const code = await new Promise<number | null>((resolve) => {
    child.on('close', resolve);
  });
  fs.rmSync(childPath, { force: true });

  if (!wroteExternal) throw new Error(stderr || 'The temp file was not seen.');
  expect(code).toBe(0);
  expect(JSON.parse(stdout)).toMatchObject({ ok: false, error: { code: 'conflict' } });
  expect(fs.readFileSync(target, 'utf8')).toBe('external');
  expect(fs.readdirSync(rootDir).some((name) => name.includes('acwrite'))).toBe(false);
}, 20_000);

test('a directory swapped for an outside symlink during the write stays outside', () => {
  const rootDir = makeTmp('project-');
  const outside = makeTmp('project-out-');
  const root = projectRoot(rootDir);
  fs.mkdirSync(path.join(rootDir, 'sub'));
  const original = Buffer.from('aaaa-stable');
  fs.writeFileSync(path.join(rootDir, 'sub', 'page.txt'), original);
  const digest = sha256(original);
  const parsed = parseDigest(digest);
  if (!parsed.ok) throw new Error(parsed.error.code);
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
  if (process.platform === 'win32') {
    fs.renameSync(path.join(rootDir, 'sub'), path.join(rootDir, 'sub.real'));
    fs.symlinkSync(outside, path.join(rootDir, 'sub'), 'junction');
    const result = projectFs.write(root, 'sub/page.txt', bytes('pwned-outside'), { baseDigest: parsed.value });
    expect(fs.existsSync(path.join(outside, 'page.txt'))).toBe(false);
    expect(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8')).toBe('secret');
    expect(fs.readFileSync(path.join(rootDir, 'sub.real', 'page.txt')).subarray(0, 4).toString()).toBe('aaaa');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('outside-project');
    return;
  }
  const childPath = path.join(os.tmpdir(), `ac-escape-${crypto.randomUUID()}.mjs`);
  fs.writeFileSync(
    childPath,
    [
      `import fs from 'node:fs';`,
      `import path from 'node:path';`,
      `const root = process.argv[2];`,
      `const outside = process.argv[3];`,
      `fs.writeFileSync(path.join(root, 'armed'), '1');`,
      `const start = Date.now();`,
      `let seen = false;`,
      `while (!seen) {`,
      `  if (Date.now() - start > 10000) process.exit(2);`,
      `  let names = [];`,
      `  try { names = fs.readdirSync(path.join(root, 'sub')); } catch { names = []; }`,
      `  seen = names.some((name) => name.startsWith('.acwrite-') && name.endsWith('.tmp'));`,
      `  if (!seen) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);`,
      `}`,
      `fs.renameSync(path.join(root, 'sub'), path.join(root, 'sub.real'));`,
      `if (process.platform === 'win32') fs.symlinkSync(outside, path.join(root, 'sub'), 'junction');`,
      `else fs.symlinkSync(outside, path.join(root, 'sub'));`,
      `fs.writeFileSync(path.join(root, 'swapped'), '1');`,
    ].join('\n'),
  );
  const child = spawn(process.execPath, [childPath, rootDir, outside], { stdio: 'ignore' });
  const armedAt = Date.now();
  while (!fs.existsSync(path.join(rootDir, 'armed'))) {
    if (Date.now() - armedAt > 10000) throw new Error('The racer did not start.');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
  }
  const previousHold = process.env['AC_WRITE_HOLD_MS'];
  process.env['AC_WRITE_HOLD_MS'] = '1500';
  const result = (() => {
    try {
      return projectFs.write(root, 'sub/page.txt', bytes('pwned-outside'), { baseDigest: parsed.value });
    } finally {
      if (previousHold === undefined) delete process.env['AC_WRITE_HOLD_MS'];
      else process.env['AC_WRITE_HOLD_MS'] = previousHold;
      child.kill('SIGTERM');
      fs.rmSync(childPath, { force: true });
    }
  })();

  expect(fs.existsSync(path.join(rootDir, 'swapped'))).toBe(true);
  expect(fs.existsSync(path.join(outside, 'page.txt'))).toBe(false);
  expect(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8')).toBe('secret');
  expect(fs.readFileSync(path.join(rootDir, 'sub.real', 'page.txt')).subarray(0, 4).toString()).toBe('aaaa');
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe('outside-project');
}, 20_000);

test('a second write of the same bytes leaves mtime unchanged', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const payload = bytes('same-bytes');
  const created = projectFs.write(root, 'page.txt', payload, { baseDigest: null });
  expect(created.ok).toBe(true);
  if (!created.ok) return;

  const target = path.join(rootDir, 'page.txt');
  const old = new Date('2020-01-01T00:00:00.000Z');
  fs.utimesSync(target, old, old);
  const mtime = fs.statSync(target).mtimeMs;
  const again = projectFs.write(root, 'page.txt', payload, { baseDigest: created.value.digest });
  expect(again.ok).toBe(true);
  if (!again.ok) return;
  expect(again.value.digest).toBe(created.value.digest);
  expect(again.value.digest).toBe(sha256(fs.readFileSync(target)));
  expect(fs.statSync(target).mtimeMs).toBe(mtime);
  expect(fs.readFileSync(target, 'utf8')).toBe('same-bytes');
});

test('a missing baseDigest overwrites the bytes on disk', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const created = projectFs.write(root, 'page.txt', bytes('version-one'), { baseDigest: null });
  expect(created.ok).toBe(true);
  const saved = projectFs.write(root, 'page.txt', bytes('version-two'), {});
  expect(saved.ok).toBe(true);
  if (!saved.ok) return;
  expect(fs.readFileSync(path.join(rootDir, 'page.txt'), 'utf8')).toBe('version-two');
});

test('rewriteIdentical of the same bytes moves mtime', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const payload = bytes('same-bytes');
  const created = projectFs.write(root, 'page.txt', payload, { baseDigest: null });
  expect(created.ok).toBe(true);
  if (!created.ok) return;

  const target = path.join(rootDir, 'page.txt');
  const old = new Date('2020-01-01T00:00:00.000Z');
  fs.utimesSync(target, old, old);
  const again = projectFs.write(root, 'page.txt', payload, {
    baseDigest: created.value.digest,
    rewriteIdentical: true,
  });
  expect(again.ok).toBe(true);
  expect(fs.readFileSync(target, 'utf8')).toBe('same-bytes');
  expect(fs.statSync(target).mtimeMs).toBeGreaterThan(old.getTime());
});

test('a matching digest replaces the file with the new bytes', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const first = bytes('version-one');
  const created = projectFs.write(root, 'page.txt', first, { baseDigest: null });
  expect(created.ok).toBe(true);
  if (!created.ok) return;

  const second = bytes('version-two');
  const saved = projectFs.write(root, 'page.txt', second, { baseDigest: created.value.digest });
  expect(saved.ok).toBe(true);
  if (!saved.ok) return;
  expect(saved.value.digest).toBe(sha256(second));
  expect(fs.readFileSync(path.join(rootDir, 'page.txt'), 'utf8')).toBe('version-two');
});

test('baseDigest null creates a missing file and conflicts when the file exists', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const payload = bytes('created');
  const created = projectFs.write(root, 'page.txt', payload, { baseDigest: null });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const target = path.join(rootDir, 'page.txt');
  expect(fs.readFileSync(target, 'utf8')).toBe('created');
  expect(created.value.digest).toBe(sha256(payload));

  const old = new Date('2020-01-01T00:00:00.000Z');
  fs.utimesSync(target, old, old);
  const mtime = fs.statSync(target).mtimeMs;
  const again = projectFs.write(root, 'page.txt', bytes('other'), { baseDigest: null });
  expect(again.ok).toBe(false);
  if (again.ok) return;
  expect(again.error.code).toBe('conflict');
  expect(fs.readFileSync(target, 'utf8')).toBe('created');
  expect(fs.statSync(target).mtimeMs).toBe(mtime);

  fs.unlinkSync(target);
  const missing = projectFs.write(root, 'page.txt', payload, { baseDigest: created.value.digest });
  expect(missing.ok).toBe(false);
  if (missing.ok) return;
  expect(missing.error.code).toBe('conflict');
  expect(fs.existsSync(target)).toBe(false);
});

test('move relocates a file inside the project and leaves an outside path untouched', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  fs.mkdirSync(path.join(rootDir, 'src', 'marketing'), { recursive: true });
  fs.writeFileSync(path.join(rootDir, 'src/Card.astro'), 'card');

  const moved = projectFs.move(root, 'src/Card.astro', 'src/marketing/Card.astro');

  expect(moved.ok).toBe(true);
  expect(fs.readFileSync(path.join(rootDir, 'src/marketing/Card.astro'), 'utf8')).toBe('card');
  expect(fs.existsSync(path.join(rootDir, 'src/Card.astro'))).toBe(false);

  fs.writeFileSync(path.join(rootDir, 'src/Card.astro'), 'again');
  const name = `outside-${path.basename(rootDir)}.txt`;
  const outside = path.join(path.dirname(rootDir), name);
  const escaped = projectFs.move(root, 'src/Card.astro', `../${name}`);

  expect(escaped.ok).toBe(false);
  if (escaped.ok) return;
  expect(escaped.error.code).toBe('outside-project');
  expect(fs.existsSync(outside)).toBe(false);
  expect(fs.readFileSync(path.join(rootDir, 'src/Card.astro'), 'utf8')).toBe('again');
});

test('move leaves both files alone when the destination already exists', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  fs.mkdirSync(path.join(rootDir, 'src', 'marketing'), { recursive: true });
  fs.writeFileSync(path.join(rootDir, 'src/Card.astro'), 'card');
  fs.writeFileSync(path.join(rootDir, 'src/marketing/Card.astro'), 'taken');

  const result = projectFs.move(root, 'src/Card.astro', 'src/marketing/Card.astro');

  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe('conflict');
  expect(fs.readFileSync(path.join(rootDir, 'src/Card.astro'), 'utf8')).toBe('card');
  expect(fs.readFileSync(path.join(rootDir, 'src/marketing/Card.astro'), 'utf8')).toBe('taken');
});

test('a path confine rejects returns outside-project', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const name = `outside-${path.basename(rootDir)}.txt`;
  const outside = path.join(path.dirname(rootDir), name);

  const result = projectFs.write(root, `../${name}`, bytes('no'), { baseDigest: null });

  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe('outside-project');
  expect(fs.existsSync(outside)).toBe(false);
});

test('a file over the edit limit returns too-large and creates nothing', () => {
  const rootDir = makeTmp('project-');
  const root = projectRoot(rootDir);
  const result = projectFs.write(root, 'big.bin', new Uint8Array(MAX_EDITABLE_BYTES + 1), { baseDigest: null });

  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe('too-large');
  expect(fs.existsSync(path.join(rootDir, 'big.bin'))).toBe(false);
  expect(fs.readdirSync(rootDir).some((name) => name.includes('acwrite'))).toBe(false);
});

test('sweepStaleTemps removes only stale temp files and can run again', () => {
  const rootDir = makeTmp('sweep-');
  const outside = makeTmp('sweep-out-');
  const root = projectRoot(rootDir);
  fs.writeFileSync(path.join(rootDir, 'keep.txt'), 'keep');
  fs.writeFileSync(path.join(rootDir, '.acwrite-not-a-temp'), 'ordinary');
  const stale = path.join(rootDir, `.acwrite-${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(stale, 'partial');
  fs.mkdirSync(path.join(rootDir, 'nested'));
  const nested = path.join(rootDir, 'nested', `.acwrite-${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(nested, 'partial');
  const outsideTemp = path.join(outside, `.acwrite-${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(outsideTemp, 'secret');
  fs.symlinkSync(outside, path.join(rootDir, 'link'));
  const linkNamedTemp = path.join(rootDir, `.acwrite-${crypto.randomUUID()}.tmp`);
  fs.symlinkSync(path.join(rootDir, 'keep.txt'), linkNamedTemp);

  projectFs.sweepStaleTemps(root);
  projectFs.sweepStaleTemps(root);

  expect(fs.existsSync(stale)).toBe(false);
  expect(fs.existsSync(nested)).toBe(false);
  expect(fs.readFileSync(path.join(rootDir, 'keep.txt'), 'utf8')).toBe('keep');
  expect(fs.readFileSync(path.join(rootDir, '.acwrite-not-a-temp'), 'utf8')).toBe('ordinary');
  expect(fs.readFileSync(outsideTemp, 'utf8')).toBe('secret');
  expect(fs.lstatSync(linkNamedTemp).isSymbolicLink()).toBe(true);
});

test('move returns the file when the destination folder is swapped for an outside shortcut', () => {
  const rootDir = makeTmp('move-swap-');
  const outside = makeTmp('move-swap-out-');
  const root = projectRoot(rootDir);
  fs.mkdirSync(path.join(rootDir, 'src'));
  fs.mkdirSync(path.join(rootDir, 'dest'));
  fs.writeFileSync(path.join(rootDir, 'src', 'page.astro'), 'page');
  const original = fs.renameSync;
  const swapRename: typeof fs.renameSync = (from, to) => {
    if (String(from).endsWith(`${path.sep}page.astro`) && String(to).includes(`${path.sep}dest${path.sep}`)) {
      original(path.join(rootDir, 'dest'), path.join(rootDir, 'dest.real'));
      fs.symlinkSync(outside, path.join(rootDir, 'dest'));
    }
    original(from, to);
  };
  fs.renameSync = swapRename;
  try {
    const moved = projectFs.move(root, 'src/page.astro', 'dest/page.astro');
    expect(moved.ok).toBe(false);
    if (!moved.ok) expect(moved.error.code).toBe('outside-project');
    expect(fs.existsSync(path.join(outside, 'page.astro'))).toBe(false);
    expect(fs.readFileSync(path.join(rootDir, 'src', 'page.astro'), 'utf8')).toBe('page');
  } finally {
    fs.renameSync = original;
  }
});

test('a same-bytes restore after remove is not the app delete', () => {
  clearOwnWrites();
  const rootDir = makeTmp('gone-restore-');
  const root = projectRoot(rootDir);
  fs.mkdirSync(path.join(rootDir, 'src'));
  const file = path.join(rootDir, 'src', 'page.astro');
  fs.writeFileSync(file, 'same\n');
  const removed = projectFs.remove(root, 'src/page.astro');
  expect(removed.ok).toBe(true);
  fs.writeFileSync(file, 'same\n');
  const parsed = parseDigest(crypto.createHash('sha256').update('same\n').digest('hex'));
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(matchesOwnWrite(file, parsed.value, false)).toBe(false);
});

test('opening a project sweeps stale temp files after migration', () => {
  const main = fs.readFileSync(path.join(here, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
  const open = main.slice(main.indexOf('function setProjectRoot'));
  const body = open.slice(0, open.indexOf('\nfunction '));
  const migrateAt = body.indexOf('migrateDesignSystemFiles(');
  const sweepAt = body.indexOf('sweepStaleTemps(');
  expect(migrateAt).toBeGreaterThan(-1);
  expect(sweepAt).toBeGreaterThan(migrateAt);
});
