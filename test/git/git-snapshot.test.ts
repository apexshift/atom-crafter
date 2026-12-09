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
import { afterEach, describe, expect, test } from 'vitest';
import { commit as snapCommit, restoreFile, restoreProject } from '../../electron-main/git/gitSnapshot.ts';
import type { GitRunner } from '../../electron-main/git/gitSnapshot.ts';
const git: GitRunner = (cwd, args) =>
  new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile('git', args, { cwd }, (err, stdout, stderr) => {
      if (err) {
        reject(Object.assign(err, { stdout, stderr }));
      } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });

const sh = async (dir: string, ...args: string[]) => (await git(dir, args)).stdout.trim();

async function repo(name: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `atomcrafter-snap-${name}-`));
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

const caught = async (fn: () => Promise<unknown>): Promise<{ value: unknown; error: string | null }> => {
  try {
    return { value: await fn(), error: null };
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : String(err) };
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
    const r = await snapCommit(git, { projectPath: dir, message: 'everything' });
    expect(r.files === null, ['saving with no picks saves all of it', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'status', '--porcelain')) === '', 'and the tree is clean after').toBe(true);
    expect((await sh(dir, 'log', '-1', '--format=%s')) === 'everything', 'with the message given').toBe(true);
  });

  test('saving only some', async () => {
    const dir = await repo('some');
    write(dir, 'a.txt', 'v1\n');
    write(dir, 'b.txt', 'v1\n');
    write(dir, 'gone.txt', 'v1\n');
    await snapCommit(git, { projectPath: dir, message: 'base' });

    write(dir, 'a.txt', 'v2\n');
    write(dir, 'b.txt', 'v2\n');
    fs.rmSync(path.join(dir, 'gone.txt'));
    write(dir, 'new.txt', 'brand new\n');

    // a.txt (edited) and gone.txt (deleted) — a delete is one of the commonest
    // edits an editor makes, and `git add` on a missing path is an error
    // rather than the obvious thing.
    const r = await snapCommit(git, {
      projectPath: dir,
      message: 'just these two',
      paths: ['a.txt', 'gone.txt'],
    });
    expect(r.files === 2, ['it reports how many were saved', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const saved = await sh(dir, 'show', '--name-status', '--format=', 'HEAD');
    expect(/M\s+a\.txt/.test(saved), ['the edit is in the commit', saved].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/D\s+gone\.txt/.test(saved), ['the deletion is in the commit', saved].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/b\.txt/.test(saved), ['the file that was not picked is not', saved].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/new\.txt/.test(saved), ['nor is the new one', saved].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // The half that makes the picker trustworthy: everything unpicked is still
    // sitting there, changed, exactly as it was.
    const left = await sh(dir, 'status', '--porcelain');
    expect(/b\.txt/.test(left), ['the unpicked edit is still uncommitted', left].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(read(dir, 'b.txt') === 'v2\n', ['and still says what it said', read(dir, 'b.txt') || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/new\.txt/.test(left), ['the unpicked new file is still there', left].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('something else already staged', async () => {
    const dir = await repo('staged');
    write(dir, 'a.txt', 'v1\n');
    write(dir, 'b.txt', 'v1\n');
    await snapCommit(git, { projectPath: dir, message: 'base' });

    write(dir, 'a.txt', 'v2\n');
    write(dir, 'b.txt', 'v2\n');
    // Staged by something else — another tool, an earlier action. "Only these"
    // has to mean only these, or a file rides along that nobody chose.
    await sh(dir, 'add', 'b.txt');
    await snapCommit(git, { projectPath: dir, message: 'only a', paths: ['a.txt'] });

    const saved = await sh(dir, 'show', '--name-status', '--format=', 'HEAD');
    expect(!/b\.txt/.test(saved), ['an already-staged file does not ride along', saved].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('picking nothing', async () => {
    const dir = await repo('none');
    write(dir, 'a.txt', 'x\n');
    await snapCommit(git, { projectPath: dir, message: 'base' });
    write(dir, 'a.txt', 'y\n');
    const { error } = await caught(() =>
      snapCommit(git, { projectPath: dir, message: 'nothing', paths: [] })
    );
    // An empty list is a mistake, not "commit everything" — the difference
    // between the two is the whole feature.
    expect(!!error, ['picking nothing is refused', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/pick|choose/i.test(error || ''), ['and says so plainly', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'log', '-1', '--format=%s')) === 'base', 'and nothing was committed').toBe(true);
  });

  test('putting one file back', async () => {
    const dir = await repo('restorefile');
    write(dir, 'src/pages/index.astro', 'the old words\n');
    write(dir, 'other.txt', 'untouched\n');
    await snapCommit(git, { projectPath: dir, message: 'first' });
    const first = await sh(dir, 'rev-parse', 'HEAD');
    write(dir, 'src/pages/index.astro', 'the new words\n');
    await snapCommit(git, { projectPath: dir, message: 'second' });

    const r = await restoreFile(git, {
      projectPath: dir,
      ref: first,
      path: 'src/pages/index.astro',
    });
    expect(r.ok === true, ['a file goes back', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(read(dir, 'src/pages/index.astro') === 'the old words\n', 'to what it said then').toBe(true);
    // Left as an ordinary uncommitted change, so undoing it is the same as
    // undoing any other edit — no history moved.
    expect((await sh(dir, 'status', '--porcelain')) !== '', 'as an uncommitted change').toBe(true);
    expect((await sh(dir, 'log', '-1', '--format=%s')) === 'second', 'with history untouched').toBe(true);
    expect(read(dir, 'other.txt') === 'untouched\n', 'and other files left alone').toBe(true);

    // A file that did not exist then cannot be restored to anything, and
    // writing an empty file would be worse than saying so.
    const missing = await restoreFile(git, {
      projectPath: dir,
      ref: first,
      path: 'src/pages/later.astro',
    });
    if (missing.ok) throw new Error('expected missing-file error');
    expect(missing.ok === false, ['a file that did not exist yet is refused', JSON.stringify(missing)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/added later/i.test(missing.message), ['and explained', missing.message].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!exists(dir, 'src/pages/later.astro'), 'without creating it').toBe(true);
  });

  test('putting the whole project back', async () => {
    const dir = await repo('restoreall');
    write(dir, 'keep.txt', 'v1\n');
    await snapCommit(git, { projectPath: dir, message: 'one' });
    const first = await sh(dir, 'rev-parse', 'HEAD');
    write(dir, 'keep.txt', 'v2\n');
    write(dir, 'added-later.txt', 'this came after\n');
    await snapCommit(git, { projectPath: dir, message: 'two' });

    const r = await restoreProject(git, { projectPath: dir, ref: first });
    expect(r.ok === true, ['the project goes back', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(read(dir, 'keep.txt') === 'v1\n', ['files go back to what they said', read(dir, 'keep.txt') || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // THE case. A checkout by pathspec leaves this file behind, and `clean`
    // will not remove it because it is tracked — so "how it was" would be the
    // old project plus a file that did not exist then.
    expect(!exists(dir, 'added-later.txt'), ['a file added afterwards is gone', 'added-later.txt is still on disk — this is the old tree plus a newer file'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // The branch does not move: going back is itself something to come back
    // from, and moving the branch would silently drop every commit since.
    expect((await sh(dir, 'log', '-1', '--format=%s')) === 'two', 'history is not rewritten').toBe(true);
    expect((await sh(dir, 'status', '--porcelain')) !== '', 'and the difference is visible as changes').toBe(true);
  });

  test('going back over unsaved work', async () => {
    const dir = await repo('restoredirty');
    write(dir, 'a.txt', 'v1\n');
    await snapCommit(git, { projectPath: dir, message: 'one' });
    const first = await sh(dir, 'rev-parse', 'HEAD');
    write(dir, 'a.txt', 'v2\n');
    await snapCommit(git, { projectPath: dir, message: 'two' });
    write(dir, 'a.txt', 'work in progress\n');

    // With no way to park it, this must refuse rather than write over work
    // that exists nowhere else.
    const { error } = await caught(() => restoreProject(git, { projectPath: dir, ref: first }));
    expect(!!error, ['unsaved work with nowhere to go stops it', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(read(dir, 'a.txt') === 'work in progress\n', 'and the work is untouched').toBe(true);

    // Given somewhere to put it, it goes ahead — and says that it parked.
    let parkedCalled: boolean = false;
    const r = await restoreProject(git, {
      projectPath: dir,
      ref: first,
      park: async () => {
        parkedCalled = true;
        await sh(dir, 'stash', 'push', '--include-untracked', '-m', 'test-park');
        return true;
      },
    });
    expect(r.ok === true, ['with somewhere to park it, it goes ahead', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(parkedCalled, 'the work was parked first').toBe(true);
    expect(r.parked === true, ['and it says so', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(read(dir, 'a.txt') === 'v1\n', ['the project is back', read(dir, 'a.txt') || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Parked, not destroyed — recoverable is the whole point.
    expect((await sh(dir, 'stash', 'list')).includes('test-park'), 'the work is recoverable').toBe(true);
  });
});
