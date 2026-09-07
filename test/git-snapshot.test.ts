// @vitest-environment node
// Saving a version, and going back to one.
//
// The two halves of one promise: "try it, you can get back" is only true if
// both work. Both are tested against real repositories because both fail in
// the same quiet way — by leaving the working tree in a state that looks
// plausible and is wrong.
//
// The two that matter most here:
//
//   - Saving only some files has to leave the others ALONE. A picker that
//     quietly commits everything is worse than no picker, because the user
//     believes something that isn't true about what they just published.
//   - Going back to an old version has to produce THAT version. A checkout by
//     pathspec leaves behind any file added since — it is tracked, so `clean`
//     will not take it either — and the result is the old project plus the new
//     files: a state that never existed, labelled "how it was".
// Ported from test/git-snapshot.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';

const require = createRequire(import.meta.url);
const snap = require('../electron/gitSnapshot.js') as any;

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const git = (cwd: string, args: string[]) =>
  new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile('git', args, { cwd }, (err, stdout, stderr) => {
      if (err) {
        (err as any).stdout = stdout;
        (err as any).stderr = stderr;
        reject(err);
      } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });

const sh = async (dir: string, ...args: string[]) => (await git(dir, args)).stdout.trim();

async function repo(name: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `stacki-snap-${name}-`));
  dirs.push(dir);
  await sh(dir, 'init', '-q', '-b', 'main', '.');
  await sh(dir, 'config', 'user.email', 'tim@example.com');
  await sh(dir, 'config', 'user.name', 'Tim Ricks');
  return dir;
}

const write = (dir: string, rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), body);
};
const read = (dir: string, rel: string) => {
  try {
    return fs.readFileSync(path.join(dir, rel), 'utf8');
  } catch {
    return null;
  }
};
const exists = (dir: string, rel: string) => fs.existsSync(path.join(dir, rel));

const caught = async (fn: () => Promise<unknown>) => {
  try {
    return { value: await fn(), error: null as string | null };
  } catch (err: any) {
    return { value: null, error: String(err.message || err) };
  }
};

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('git-snapshot — saving a version, and going back to one', { timeout: 60000 }, () => {
  test('saving everything (the default, unchanged)', async () => {
    const dir = await repo('all');
    write(dir, 'a.txt', 'one\n');
    write(dir, 'b.txt', 'two\n');
    const r = await snap.commit(git, { projectPath: dir, message: 'everything' });
    check('saving with no picks saves all of it', r.files === null, JSON.stringify(r));
    check('and the tree is clean after', (await sh(dir, 'status', '--porcelain')) === '');
    check('with the message given', (await sh(dir, 'log', '-1', '--format=%s')) === 'everything');
  });

  test('saving only some', async () => {
    const dir = await repo('some');
    write(dir, 'a.txt', 'v1\n');
    write(dir, 'b.txt', 'v1\n');
    write(dir, 'gone.txt', 'v1\n');
    await snap.commit(git, { projectPath: dir, message: 'base' });

    write(dir, 'a.txt', 'v2\n');
    write(dir, 'b.txt', 'v2\n');
    fs.rmSync(path.join(dir, 'gone.txt'));
    write(dir, 'new.txt', 'brand new\n');

    // a.txt (edited) and gone.txt (deleted) — a delete is one of the commonest
    // edits an editor makes, and `git add` on a missing path is an error
    // rather than the obvious thing.
    const r = await snap.commit(git, {
      projectPath: dir,
      message: 'just these two',
      paths: ['a.txt', 'gone.txt'],
    });
    check('it reports how many were saved', r.files === 2, JSON.stringify(r));

    const saved = await sh(dir, 'show', '--name-status', '--format=', 'HEAD');
    check('the edit is in the commit', /M\s+a\.txt/.test(saved), saved);
    check('the deletion is in the commit', /D\s+gone\.txt/.test(saved), saved);
    check('the file that was not picked is not', !/b\.txt/.test(saved), saved);
    check('nor is the new one', !/new\.txt/.test(saved), saved);

    // The half that makes the picker trustworthy: everything unpicked is still
    // sitting there, changed, exactly as it was.
    const left = await sh(dir, 'status', '--porcelain');
    check('the unpicked edit is still uncommitted', /b\.txt/.test(left), left);
    check('and still says what it said', read(dir, 'b.txt') === 'v2\n', read(dir, 'b.txt') || undefined);
    check('the unpicked new file is still there', /new\.txt/.test(left), left);
  });

  test('something else already staged', async () => {
    const dir = await repo('staged');
    write(dir, 'a.txt', 'v1\n');
    write(dir, 'b.txt', 'v1\n');
    await snap.commit(git, { projectPath: dir, message: 'base' });

    write(dir, 'a.txt', 'v2\n');
    write(dir, 'b.txt', 'v2\n');
    // Staged by something else — another tool, an earlier action. "Only these"
    // has to mean only these, or a file rides along that nobody chose.
    await sh(dir, 'add', 'b.txt');
    await snap.commit(git, { projectPath: dir, message: 'only a', paths: ['a.txt'] });

    const saved = await sh(dir, 'show', '--name-status', '--format=', 'HEAD');
    check('an already-staged file does not ride along', !/b\.txt/.test(saved), saved);
  });

  test('picking nothing', async () => {
    const dir = await repo('none');
    write(dir, 'a.txt', 'x\n');
    await snap.commit(git, { projectPath: dir, message: 'base' });
    write(dir, 'a.txt', 'y\n');
    const { error } = await caught(() =>
      snap.commit(git, { projectPath: dir, message: 'nothing', paths: [] })
    );
    // An empty list is a mistake, not "commit everything" — the difference
    // between the two is the whole feature.
    check('picking nothing is refused', !!error, error || undefined);
    check('and says so plainly', /pick|choose/i.test(error || ''), error || undefined);
    check('and nothing was committed', (await sh(dir, 'log', '-1', '--format=%s')) === 'base');
  });

  test('putting one file back', async () => {
    const dir = await repo('restorefile');
    write(dir, 'src/pages/index.astro', 'the old words\n');
    write(dir, 'other.txt', 'untouched\n');
    await snap.commit(git, { projectPath: dir, message: 'first' });
    const first = await sh(dir, 'rev-parse', 'HEAD');
    write(dir, 'src/pages/index.astro', 'the new words\n');
    await snap.commit(git, { projectPath: dir, message: 'second' });

    const r = await snap.restoreFile(git, {
      projectPath: dir,
      ref: first,
      path: 'src/pages/index.astro',
    });
    check('a file goes back', r.ok === true, JSON.stringify(r));
    check('to what it said then', read(dir, 'src/pages/index.astro') === 'the old words\n');
    // Left as an ordinary uncommitted change, so undoing it is the same as
    // undoing any other edit — no history moved.
    check('as an uncommitted change', (await sh(dir, 'status', '--porcelain')) !== '');
    check('with history untouched', (await sh(dir, 'log', '-1', '--format=%s')) === 'second');
    check('and other files left alone', read(dir, 'other.txt') === 'untouched\n');

    // A file that did not exist then cannot be restored to anything, and
    // writing an empty file would be worse than saying so.
    const missing = await snap.restoreFile(git, {
      projectPath: dir,
      ref: first,
      path: 'src/pages/later.astro',
    });
    check('a file that did not exist yet is refused', missing.ok === false, JSON.stringify(missing));
    check('and explained', /added later/i.test(missing.message || ''), missing.message);
    check('without creating it', !exists(dir, 'src/pages/later.astro'));
  });

  test('putting the whole project back', async () => {
    const dir = await repo('restoreall');
    write(dir, 'keep.txt', 'v1\n');
    await snap.commit(git, { projectPath: dir, message: 'one' });
    const first = await sh(dir, 'rev-parse', 'HEAD');
    write(dir, 'keep.txt', 'v2\n');
    write(dir, 'added-later.txt', 'this came after\n');
    await snap.commit(git, { projectPath: dir, message: 'two' });

    const r = await snap.restoreProject(git, { projectPath: dir, ref: first });
    check('the project goes back', r.ok === true, JSON.stringify(r));
    check('files go back to what they said', read(dir, 'keep.txt') === 'v1\n', read(dir, 'keep.txt') || undefined);
    // THE case. A checkout by pathspec leaves this file behind, and `clean`
    // will not remove it because it is tracked — so "how it was" would be the
    // old project plus a file that did not exist then.
    check(
      'a file added afterwards is gone',
      !exists(dir, 'added-later.txt'),
      'added-later.txt is still on disk — this is the old tree plus a newer file'
    );
    // The branch does not move: going back is itself something to come back
    // from, and moving the branch would silently drop every commit since.
    check('history is not rewritten', (await sh(dir, 'log', '-1', '--format=%s')) === 'two');
    check('and the difference is visible as changes', (await sh(dir, 'status', '--porcelain')) !== '');
  });

  test('going back over unsaved work', async () => {
    const dir = await repo('restoredirty');
    write(dir, 'a.txt', 'v1\n');
    await snap.commit(git, { projectPath: dir, message: 'one' });
    const first = await sh(dir, 'rev-parse', 'HEAD');
    write(dir, 'a.txt', 'v2\n');
    await snap.commit(git, { projectPath: dir, message: 'two' });
    write(dir, 'a.txt', 'work in progress\n');

    // With no way to park it, this must refuse rather than write over work
    // that exists nowhere else.
    const { error } = await caught(() => snap.restoreProject(git, { projectPath: dir, ref: first }));
    check('unsaved work with nowhere to go stops it', !!error, error || undefined);
    check('and the work is untouched', read(dir, 'a.txt') === 'work in progress\n');

    // Given somewhere to put it, it goes ahead — and says that it parked.
    let parkedCalled = false;
    const r = await snap.restoreProject(git, {
      projectPath: dir,
      ref: first,
      park: async () => {
        parkedCalled = true;
        await sh(dir, 'stash', 'push', '--include-untracked', '-m', 'test-park');
        return true;
      },
    });
    check('with somewhere to park it, it goes ahead', r.ok === true, JSON.stringify(r));
    check('the work was parked first', parkedCalled === true);
    check('and it says so', r.parked === true, JSON.stringify(r));
    check('the project is back', read(dir, 'a.txt') === 'v1\n', read(dir, 'a.txt') || undefined);
    // Parked, not destroyed — recoverable is the whole point.
    check('the work is recoverable', (await sh(dir, 'stash', 'list')).includes('test-park'));
  });
});
