// @vitest-environment node
// Reading history.
//
// Against real repositories, because every trap in this code is a shape of
// git's output rather than a behaviour, and each one fails by producing a
// plausible wrong answer instead of an error:
//
//   - `git show --name-status` on a merge commit prints nothing at all. A
//     history panel reading it straight draws every merge as a commit that
//     changed no files, and nothing anywhere reports a problem. That is the
//     single most important case in this file.
//   - A repository with no commits makes `git log` exit 128. A new project is
//     an empty history, not a broken one.
//   - A rename is two paths in a commit and one in the working tree, and the
//     record for it has a field the others do not.
//
// Subjects are deliberately awkward here — tabs, newlines, quotes — because
// the log format is delimited, and a delimiter a commit message can contain
// is a parser that breaks on somebody's commit message a year from now.
// Ported from test/git-history.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { afterEach, describe, expect, test } from 'vitest';
import { log, commitFiles, status, fileAt, worktrees, describeFile, describeFiles, allFiles } from '../../electron-main/git/gitHistory.ts';
import type { GitRunner, StatusFile } from '../../electron-main/git/gitHistory.ts';
const git: GitRunner = (cwd, args) =>
  new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile('git', args, { cwd, maxBuffer: 1 << 24 }, (err, stdout, stderr) => {
      if (err) {
        reject(Object.assign(err, { stdout, stderr }));
      } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });

const sh = async (dir: string, ...args: string[]) => (await git(dir, args)).stdout.trim();

async function repo(name: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `atomcrafter-hist-${name}-`));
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

const commit = async (dir: string, subject: string) => {
  await sh(dir, 'add', '-A');
  await sh(dir, 'commit', '-qm', subject);
  return sh(dir, 'rev-parse', 'HEAD');
};

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('git-history — reading history', { timeout: 60000 }, () => {
  test('a repository with nothing in it yet', async () => {
    const dir = await repo('empty');
    const r = await log(git, { projectPath: dir });
    // git exits 128 here. An editor that surfaced that would greet every new
    // project with an error where its history should be.
    expect(Array.isArray(r.commits), ['a repo with no commits has an empty history', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.commits.length === 0, ['and it is empty rather than failing', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.atEnd === true, 'and it reports the end of the list').toBe(true);

    // Nothing committed, but files on disk — the file picker must still see
    // them, because at this point they are the entire project.
    write(dir, 'src/pages/index.astro', 'hello\n');
    const st = await status(git, { projectPath: dir });
    expect(st.length === 1, ['untracked files show before the first commit', JSON.stringify(st)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(st[0].status === 'A', ['and read as added, not as git’s "??"', JSON.stringify(st[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(st[0].untracked === true, ['and are flagged untracked', JSON.stringify(st[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('an ordinary history', async () => {
    const dir = await repo('log');
    write(dir, 'src/pages/index.astro', 'one\n');
    await commit(dir, 'first page');
    write(dir, 'src/pages/about.astro', 'two\n');
    await commit(dir, 'about page');

    const { commits } = await log(git, { projectPath: dir });
    expect(commits[0].subject === 'about page', ['the log comes back newest first', commits[0]?.subject].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(commits.length === 2, ['with both commits', String(commits.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(commits[0].author === 'Tim Ricks', ['the author is carried', commits[0].author].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!Number.isNaN(Date.parse(commits[0].when)), ['the date parses', commits[0].when].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(commits[0].hash.startsWith(commits[0].shortHash), 'the short hash is a prefix of the full one').toBe(true);
    expect(commits[0].isMerge === false, 'an ordinary commit is not a merge').toBe(true);
    expect(commits[0].refs.join(',').includes('main'), ['the branch it is on is carried as a ref', commits[0].refs.join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(commits[1].parents.length === 0, ['the root commit has no parents', JSON.stringify(commits[1].parents)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const files = await commitFiles(git, { projectPath: dir, ref: commits[0].hash });
    expect(files.length === 1, ['a commit lists what it changed', JSON.stringify(files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(files[0].path === 'src/pages/about.astro', ['with the path', JSON.stringify(files[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(files[0].status === 'A', ['and the letter for a new file', JSON.stringify(files[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // The root commit: no parent to diff against, and git handles it, but only
    // if the flags do not assume there is one.
    const rootFiles = await commitFiles(git, { projectPath: dir, ref: commits[1].hash });
    expect(rootFiles.length === 1, ['the very first commit lists its files too', JSON.stringify(rootFiles)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a subject line that fights the parser', async () => {
    const dir = await repo('nasty');
    write(dir, 'a.txt', 'x\n');
    // Tabs and quotes in a subject. A format delimited by tabs or spaces
    // splits this into the wrong number of fields and shifts every value
    // after it — the author becomes part of the message, silently.
    await commit(dir, 'fix\tthe "quoted" thing | and > that');
    const { commits } = await log(git, { projectPath: dir });
    expect(commits[0].subject === 'fix\tthe "quoted" thing | and > that', ['a subject with tabs and quotes survives intact', JSON.stringify(commits[0].subject)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(commits[0].author === 'Tim Ricks', ['and the fields after it are not shifted', commits[0].author].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('merge commits: the case that fails silently', async () => {
    const dir = await repo('merge');
    write(dir, 'src/pages/index.astro', 'base\n');
    await commit(dir, 'first');
    await sh(dir, 'checkout', '-qb', 'feature');
    write(dir, 'src/pages/feature.astro', 'from the feature\n');
    await commit(dir, 'feature page');
    await sh(dir, 'checkout', '-q', 'main');
    write(dir, 'src/pages/main.astro', 'from main\n');
    await commit(dir, 'main page');
    await sh(dir, 'merge', '--no-edit', '-q', 'feature');

    const { commits } = await log(git, { projectPath: dir });
    const merge = commits.find((c) => c.isMerge);
    expect(!!merge, ['a merge commit is in the log', commits.map((c) => c.subject).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(merge && merge.parents.length === 2, ['and is marked as a merge', JSON.stringify(merge?.parents)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // The whole point of this file. Bare `git show --name-status` returns an
    // empty string here, and every merge in the panel would read as a commit
    // that touched nothing.
    // The work done ON the branch has to still be in the history. Asking git
    // for a merge's diff against its first parent and asking it to FOLLOW only
    // the first parent are one letter apart in the flags and look identical on
    // a repository with no merges — but `--first-parent` on `git log` stops
    // following the second parent, so every commit made on a branch vanishes
    // from the timeline the moment that branch is merged. The merge stays,
    // sitting there as though nothing came with it.
    expect(commits.some((c) => c.subject === 'feature page'), ['commits made on the merged branch are still listed', commits.map((c) => c.subject).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(commits.some((c) => c.subject === 'main page'), ['along with the ones made on this branch', commits.map((c) => c.subject).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(commits.length === 4, ['so the whole history is there', String(commits.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const files = await commitFiles(git, { projectPath: dir, ref: merge!.hash });
    expect(files.length > 0, ['a merge reports the files it brought in', JSON.stringify(files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(files.some((f) => f.path === 'src/pages/feature.astro'), ['namely the branch’s work', JSON.stringify(files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('renames', async () => {
    const dir = await repo('rename');
    write(dir, 'src/pages/about.astro', 'a page with enough text in it to match on\n'.repeat(4));
    await commit(dir, 'about');
    await sh(dir, 'mv', 'src/pages/about.astro', 'src/pages/contact.astro');
    const ref = await commit(dir, 'renamed');

    const files = await commitFiles(git, { projectPath: dir, ref });
    expect(files.length === 1, ['a rename is one entry, not a delete and an add', JSON.stringify(files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(files[0].status === 'R', ['marked as a rename', JSON.stringify(files[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(files[0].path === 'src/pages/contact.astro', ['with the new path', JSON.stringify(files[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(files[0].from === 'src/pages/about.astro', ['and where it came from', JSON.stringify(files[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('every file lists an untracked folder by its files, never as a bare directory', async () => {
    // Porcelain status reports a wholly untracked folder as one `docs/` entry;
    // ls-files --others already lists the files inside it. Passing the
    // directory through gave trees a file named `docs` beside the folder.
    const dir = await repo('allfiles');
    write(dir, 'src/index.astro', 'x\n');
    await commit(dir, 'base');
    write(dir, 'docs/guide.md', 'g\n');
    write(dir, 'docs/deep/more.md', 'm\n');

    const paths = (await allFiles(git, { projectPath: dir })).map((f) => f.path);
    expect(paths).toEqual(['docs/deep/more.md', 'docs/guide.md', 'src/index.astro']);
  });

  test('every file lists a folder that is not a git repository from disk', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-hist-norepo-'));
    dirs.push(dir);
    write(dir, 'src/pages/index.astro', 'x\n');
    write(dir, 'public/favicon.svg', 'x\n');
    write(dir, 'package.json', '{}\n');
    write(dir, 'node_modules/astro/index.js', 'x\n');
    write(dir, 'dist/index.html', 'x\n');
    write(dir, '.astro/types.d.ts', 'x\n');

    expect(await allFiles(git, { projectPath: dir })).toEqual([
      { path: 'package.json', status: null, staged: false },
      { path: 'public/favicon.svg', status: null, staged: false },
      { path: 'src/pages/index.astro', status: null, staged: false },
    ]);
  });

  test('every file lists a project folder that a parent repository ignores', async () => {
    const parent = await repo('parent');
    write(parent, '.gitignore', 'sites/\n');
    await commit(parent, 'base');
    const dir = path.join(parent, 'sites', 'blog');
    write(dir, 'src/pages/index.astro', 'x\n');

    const paths = (await allFiles(git, { projectPath: dir })).map((f) => f.path);
    expect(paths).toEqual(['src/pages/index.astro']);
  });

  test('the working tree right now', async () => {
    const dir = await repo('status');
    write(dir, 'keep.txt', 'kept\n');
    write(dir, 'gone.txt', 'going\n');
    write(dir, 'edit.txt', 'before\n');
    await commit(dir, 'base');

    write(dir, 'edit.txt', 'after\n');
    fs.rmSync(path.join(dir, 'gone.txt'));
    write(dir, 'new.txt', 'brand new\n');

    const st = await status(git, { projectPath: dir });
    const by = Object.fromEntries(st.map((f) => [f.path, f] as const));
    expect(!!by['edit.txt'], ['an edited file is listed', JSON.stringify(st)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(by['gone.txt']?.status === 'D', ['a deleted file is listed', JSON.stringify(by['gone.txt'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(by['new.txt']?.status === 'A', ['a new file is listed', JSON.stringify(by['new.txt'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!by['keep.txt'], ['an untouched file is not listed', JSON.stringify(st)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Worktree-only changes have a leading space in the porcelain code. If the
    // line were trimmed before slicing, the path would lose its first
    // character and every unstaged file would come back misnamed.
    expect(by['edit.txt']?.path === 'edit.txt', ['the path of an unstaged edit is intact', JSON.stringify(by['edit.txt'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(by['edit.txt']?.staged === false, ['and it is not marked staged', JSON.stringify(by['edit.txt'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a file as it was', async () => {
    const dir = await repo('fileat');
    write(dir, 'src/pages/index.astro', 'the old words\n');
    const first = await commit(dir, 'first');
    write(dir, 'src/pages/index.astro', 'the new words\n');
    await commit(dir, 'second');

    const then = await fileAt(git, { projectPath: dir, ref: first, path: 'src/pages/index.astro' });
    expect(then?.trim() === 'the old words', ['a file can be read as it was', JSON.stringify(then)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // "It did not exist yet" is a real answer to the question, and the panel
    // wants to say so rather than show a failure.
    const missing = await fileAt(git, { projectPath: dir, ref: first, path: 'src/pages/later.astro' });
    expect(missing === null, ['a file that did not exist yet reads as null', JSON.stringify(missing)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('paging', async () => {
    const dir = await repo('paging');
    for (let i = 0; i < 7; i++) {
      write(dir, `f${i}.txt`, `${i}\n`);
      await commit(dir, `commit ${i}`);
    }
    const first = await log(git, { projectPath: dir, limit: 3 });
    expect(first.commits.length === 3, ['a page holds the limit', String(first.commits.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(first.atEnd === false, 'and knows it is not the end').toBe(true);
    expect(first.commits[0].subject === 'commit 6', ['newest first', first.commits[0].subject].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const second = await log(git, { projectPath: dir, limit: 3, skip: 3 });
    expect(second.commits[0].subject === 'commit 3', ['the next page continues', second.commits[0].subject].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!second.commits.some((c) => first.commits.some((f) => f.hash === c.hash)), ['and does not repeat the first page', second.commits.map((c) => c.subject).join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const last = await log(git, { projectPath: dir, limit: 3, skip: 6 });
    expect(last.atEnd === true, ['the final short page is the end', JSON.stringify(last.commits.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('worktrees', async () => {
    const dir = await repo('worktrees');
    write(dir, 'a.txt', 'x\n');
    await commit(dir, 'first');

    const one = await worktrees(git, { projectPath: dir });
    expect(one.length === 1, ['the main checkout is a worktree', JSON.stringify(one)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(one[0].branch === 'main', ['on its branch', JSON.stringify(one[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(one[0].detached === false, ['and not detached', JSON.stringify(one[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const extra = path.join(dir, '..', `${path.basename(dir)}-wt`);
    await sh(dir, 'worktree', 'add', '-q', '--detach', extra, 'HEAD');
    dirs.push(extra);
    const two = await worktrees(git, { projectPath: dir });
    expect(two.length === 2, ['an added worktree shows up', JSON.stringify(two)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const det = two.find((w) => w.path !== one[0].path);
    // A detached worktree is exactly what commit preview creates, so this is
    // the shape the panel will actually be rendering.
    expect(det?.detached === true, ['a detached one is marked detached', JSON.stringify(det)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(det?.branch === null, ['and has no branch', JSON.stringify(det)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await sh(dir, 'worktree', 'remove', '--force', extra);
    expect((await worktrees(git, { projectPath: dir })).length === 1, 'and it is gone once removed').toBe(true);
  });

  test('a page of commits with their files, in one call', async () => {
    const dir = await repo('withfiles');
    write(dir, 'src/pages/index.astro', 'base\n');
    await commit(dir, 'first');
    await sh(dir, 'checkout', '-qb', 'feature');
    write(dir, 'src/pages/feature.astro', 'f\n');
    await commit(dir, 'feature page');
    await sh(dir, 'checkout', '-q', 'main');
    write(dir, 'src/pages/main.astro', 'm\n');
    await commit(dir, 'main page');
    await sh(dir, 'merge', '--no-edit', '-q', 'feature');
    write(dir, 'src/pages/index.astro', 'changed\n');
    write(dir, 'src/pages/two.astro', 'two\n');
    await commit(dir, 'two files at once');

    const { commits } = await log(git, { projectPath: dir, withFiles: true });
    const top = commits[0];
    expect(top.files?.length === 2, ['a commit carries its files', JSON.stringify(top.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(top.files?.map((f) => f.path).sort().join(',') === 'src/pages/index.astro,src/pages/two.astro', ['both of them', JSON.stringify(top.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(top.files?.find((f) => f.path === 'src/pages/index.astro')?.status === 'M', 'an edit reads as modified').toBe(true);

    // The same merge trap, on the path the panel actually uses. A page drawn
    // from this call would show every merge as touching nothing.
    const merge = commits.find((c) => c.isMerge);
    expect((merge?.files?.length ?? 0) > 0, ['a merge in a page carries its files too', JSON.stringify(merge?.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // The same trap on the paged call the panel actually uses.
    expect(commits.some((c) => c.subject === 'feature page'), ['and the merged branch’s own commit is in the page', commits.map((c) => c.subject).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // The record separator leads each record so a file list lands with the
    // commit it belongs to. If it trailed, every file list would attach to the
    // NEXT commit — every row wrong, none of them empty, nothing to notice.
    const first = commits.find((c) => c.subject === 'first');
    expect(first?.files?.length === 1 && first?.files?.[0]?.path === 'src/pages/index.astro', ['files land on the right commit', JSON.stringify(first?.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // Without the flag there is no files key at all, rather than an empty
    // array that would read as "this commit changed nothing".
    const plain = await log(git, { projectPath: dir });
    expect(plain.commits[0].files === undefined, ['files are absent unless asked for', JSON.stringify(plain.commits[0].files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('saying what a file is', () => {
    const d = (p: string) => describeFile(p);
    expect(d('src/pages/index.astro').label === 'Home', ['the index page is Home', d('src/pages/index.astro').label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(d('src/pages/about.astro').label === 'About', ['a page is its route, in words', d('src/pages/about.astro').label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(d('src/pages/about-us.astro').label === 'About us', ['dashes become spaces', d('src/pages/about-us.astro').label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // A folder's index is that folder's page, not a page called "index".
    expect(d('src/pages/blog/index.astro').label === 'Blog', ['a folder index is the folder', d('src/pages/blog/index.astro').label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(d('src/components/Card.astro').label === 'Card', ['a component is its name', d('src/components/Card.astro').label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(d('src/components/Card.astro').kind === 'component', 'and is marked a component').toBe(true);
    expect(d('src/layouts/Base.astro').kind === 'layout', 'a layout is marked a layout').toBe(true);
    expect(d('public/logo.svg').kind === 'asset', 'something in public is an asset').toBe(true);
    expect(d('electron-renderer/app/styles.css').kind === 'style', 'a stylesheet is a style').toBe(true);
    expect(d('package.json').kind === 'config', 'package.json is config').toBe(true);
    // A path this knows nothing about keeps its own name. Guessing a label for
    // it would be worse than saying the path.
    expect(d('scripts/deploy.sh').label === 'scripts/deploy.sh', ['an unknown path keeps its path', d('scripts/deploy.sh').label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(d('scripts/deploy.sh').kind === 'file', 'and no invented kind').toBe(true);
    // Windows separators reach this from a checkout made there.
    expect(d('src\\pages\\index.astro').label === 'Home', ['backslashes are understood', d('src\\pages\\index.astro').label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const described = describeFiles([{ status: 'R', path: 'src/pages/contact.astro', from: 'src/pages/about.astro' }]);
    expect(described[0].status === 'R', ['describing a list keeps the status', JSON.stringify(described[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(described[0].from === 'src/pages/about.astro', ['and keeps where a rename came from', JSON.stringify(described[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(described[0].label === 'Contact', ['and labels it', JSON.stringify(described[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
