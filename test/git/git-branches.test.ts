// @vitest-environment node
// Merging a branch and deleting one.
//
// Against real repositories, because the whole of this code is a reading of
// what git says when it refuses, and git says it in places that are easy to
// guess wrong about. The conflict report goes to STDOUT — stderr is empty —
// so a handler reading only stderr sees a merge that failed for no stated
// reason and passes an empty string to the user. That is the bug this file
// exists to catch.
//
// The other half is what happens to the working tree. A conflicted merge
// leaves conflict markers in the files, and this editor parses those files as
// markup a moment later; the page would come back broken with nothing to say
// why. So a merge that cannot complete has to leave the branch exactly as it
// found it, and that is checked here as a property of the tree, not of the
// message.
// Ported from test/git-branches.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { afterEach, describe, expect, test } from 'vitest';
import { mergeBranch, deleteBranch, switchBranch, resolveMerge } from '../../electron-main/git/gitBranches.ts';
import type { GitRunner } from '../../electron-main/git/gitBranches.ts';
import type { ConflictPart, ClashPart } from '../../electron-main/parse/conflicts.ts';

// The runner the module takes, without main.ts's PATH repair — nothing here
// runs from a packaged app.
const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' };
const git: GitRunner = (cwd, args) =>
  new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile('git', args, { cwd, env: gitEnv }, (err, stdout, stderr) => {
      if (err) {
        reject(Object.assign(err, { stdout, stderr }));
      } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });

const sh = async (cwd: string, ...args: string[]) => (await git(cwd, args)).stdout.trim();

// A repository on `main` with one commit, and a `feature` branch off it.
async function repo(name: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `atomcrafter-git-${name}-`));
  dirs.push(dir);
  await sh(dir, 'init', '-q', '-b', 'main', '.');
  await sh(dir, 'config', 'user.email', 'test@example.com');
  await sh(dir, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'base\n');
  await sh(dir, 'add', '-A');
  await sh(dir, 'commit', '-qm', 'first');
  return dir;
}

const commitOn = async (dir: string, branch: string, file: string, body: string) => {
  await sh(dir, 'checkout', '-q', branch);
  fs.writeFileSync(path.join(dir, file), body);
  await sh(dir, 'add', '-A');
  await sh(dir, 'commit', '-qm', `${file} on ${branch}`);
};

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

describe('git-branches — merging a branch and deleting one', { timeout: 60000 }, () => {
  test('a merge that has somewhere to go', async () => {
    const dir = await repo('ff');
    await sh(dir, 'checkout', '-qb', 'feature');
    await commitOn(dir, 'feature', 'b.txt', 'from feature\n');
    await sh(dir, 'checkout', '-q', 'main');

    const r = await mergeBranch(git, { projectPath: dir, branch: 'feature' });
    if (!r.ok) throw new Error('expected ok merge');
    expect(r.changed === true, ['a merge that moves work reports it', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.into === 'main', ['the merge names the branch merged into', r.into].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.existsSync(path.join(dir, 'b.txt')), 'the merged file is on the branch afterwards').toBe(true);

    // Once merged, git's safe delete is willing.
    const d = await deleteBranch(git, { projectPath: dir, branch: 'feature' });
    expect(d.ok === true, ['a merged branch deletes without forcing', JSON.stringify(d)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const left = await sh(dir, 'branch', '--format=%(refname:short)');
    expect(left === 'main', ['and is gone from the list', left].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a merge with nothing to bring', async () => {
    const dir = await repo('noop');
    await sh(dir, 'branch', 'behind');
    const r = await mergeBranch(git, { projectPath: dir, branch: 'behind' });
    if (!r.ok) throw new Error('expected ok merge');
    // "Merged" here would claim work arrived that was already present. The
    // caller says something different on the strength of this flag.
    expect(r.changed === false, ['a merge that moves nothing says so', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a merge that conflicts', async () => {
    const dir = await repo('conflict');
    await sh(dir, 'checkout', '-qb', 'feature');
    await commitOn(dir, 'feature', 'a.txt', 'feature wins\n');
    await commitOn(dir, 'main', 'a.txt', 'main wins\n');

    const head = await sh(dir, 'rev-parse', 'HEAD');
    const r = await mergeBranch(git, { projectPath: dir, branch: 'feature' });
    if (!('conflicted' in r)) throw new Error('expected conflict');

    // A question, not a failure. It used to throw an error naming a terminal
    // command, which in an app built so nobody needs a terminal was a refusal
    // wearing an explanation.
    expect(r.ok === false, ['a clash comes back as something to answer', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.conflicted === true, ['flagged as a clash', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.files?.[0]?.path === 'a.txt', ['naming the file', JSON.stringify(r.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.from === 'main' && r.branch === 'feature', ['and both branches', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Both versions come back, because "yours or theirs" cannot be answered
    // from two labels — the person deciding has to see what is in them.
    expect(r.files[0].ours?.trim() === 'main wins', ['with this branch’s version', r.files[0].ours].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.files[0].theirs?.trim() === 'feature wins', ['and the incoming one', r.files[0].theirs].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // The tree, not the message: this is what keeps the editor from parsing
    // conflict markers as markup while the user is deciding.
    const status = await sh(dir, 'status', '--porcelain');
    expect(status === '', ['nothing is left conflicted in the tree', status].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'rev-parse', 'HEAD')) === head, 'the branch is where it was').toBe(true);
    expect(!fs.readFileSync(path.join(dir, 'a.txt'), 'utf8').includes('<<<<<<<'), 'no conflict markers were left in the file').toBe(true);
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8').trim() === 'main wins', 'and the file still says what the branch said').toBe(true);
  });

  test('answering the clash, in the app', { timeout: 120000 }, async () => {
    const dir = await repo('resolve');
    fs.writeFileSync(path.join(dir, 'b.txt'), 'base\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'two files');
    await sh(dir, 'checkout', '-qb', 'feature');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'feature a\n');
    fs.writeFileSync(path.join(dir, 'b.txt'), 'feature b\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'feature both');
    await sh(dir, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'main a\n');
    fs.writeFileSync(path.join(dir, 'b.txt'), 'main b\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'main both');

    const clash = await mergeBranch(git, { projectPath: dir, branch: 'feature' });
    if (!('conflicted' in clash)) throw new Error('expected conflict');
    expect(clash.files.length === 2, ['both clashing files come back', JSON.stringify(clash.files.map((f) => f.path))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // One decision per file — a merge taking the page from one branch and the
    // stylesheet from the other is completely ordinary.
    const done = await resolveMerge(git, {
      projectPath: dir,
      branch: 'feature',
      choices: { 'a.txt': 'ours', 'b.txt': 'theirs' },
    });
    expect(done.ok === true, ['the merge finishes', JSON.stringify(done)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8').trim() === 'main a', 'keeping mine where I said').toBe(true);
    expect(fs.readFileSync(path.join(dir, 'b.txt'), 'utf8').trim() === 'feature b', 'and theirs where I said').toBe(true);
    // A real merge commit, so the branch counts as merged afterwards and the
    // safe delete will allow itself.
    expect((await sh(dir, 'log', '-1', '--format=%P')).split(' ').length === 2, 'it is a real merge commit').toBe(true);
    expect((await sh(dir, 'status', '--porcelain')) === '', 'the tree is clean').toBe(true);
    expect(!fs.readFileSync(path.join(dir, 'a.txt'), 'utf8').includes('<<<<<<<') &&
        !fs.readFileSync(path.join(dir, 'b.txt'), 'utf8').includes('<<<<<<<'), 'and no markers survived').toBe(true);
    const d = await deleteBranch(git, { projectPath: dir, branch: 'feature' });
    expect(d.ok === true, ['and the branch now deletes as merged', JSON.stringify(d)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  // The whole reason conflicts are shown as separate differences rather than
  // one all-or-nothing switch: a page whose heading came from one branch and
  // whose footer came from the other is completely ordinary.
  test('taking part of a file from each branch', async () => {
    const dir = await repo('hunks');
    const page = (hero: string, footer: string) =>
      [hero, ...Array.from({ length: 6 }, (_, i) => `unchanged ${i}`), footer].join('\n') + '\n';
    fs.writeFileSync(path.join(dir, 'p.astro'), page('HERO', 'FOOTER'));
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'page');
    await sh(dir, 'checkout', '-qb', 'feature');
    fs.writeFileSync(path.join(dir, 'p.astro'), page('HERO FEATURE', 'FOOTER FEATURE'));
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'feature page');
    await sh(dir, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(dir, 'p.astro'), page('HERO MAIN', 'FOOTER MAIN'));
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'main page');

    const clash = await mergeBranch(git, { projectPath: dir, branch: 'feature' });
    if (!('conflicted' in clash)) throw new Error('expected conflict');
    const file = clash.files.find((f) => f.path === 'p.astro');
    const rawParts = file?.parts;
    const clashes = (Array.isArray(rawParts) ? rawParts as ConflictPart[] : []).filter((p): p is ClashPart => p.kind === 'clash');
    // Two edits far enough apart that git reports them separately. If they
    // came back as one, there would be nothing to choose between per-part.
    expect(clashes.length === 2, ['the two edits come back separately', JSON.stringify(clashes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clashes[0].ours.trim() === 'HERO MAIN', ['the heading is one of them', clashes[0].ours].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clashes[1].theirs.trim() === 'FOOTER FEATURE', ['and the footer the other', clashes[1].theirs].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // Heading from the incoming branch, footer from this one.
    const done = await resolveMerge(git, {
      projectPath: dir,
      branch: 'feature',
      choices: { 'p.astro': ['theirs', 'ours'] },
    });
    expect(done.ok === true, ['a mixed merge finishes', JSON.stringify(done)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const out = fs.readFileSync(path.join(dir, 'p.astro'), 'utf8');
    expect(out.includes('HERO FEATURE'), ['the heading came from the other branch', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(out.includes('FOOTER MAIN'), ['the footer stayed on this one', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.includes('HERO MAIN') && !out.includes('FOOTER FEATURE'), ['and the versions not chosen are gone', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // The lines both branches agreed on are not part of the choice and must
    // survive untouched — losing one would be silent and permanent.
    expect(Array.from({ length: 6 }, (_, i) => `unchanged ${i}`).every((l) => out.includes(l)), ['every agreed line survived', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.includes('<<<<<<<') && !out.includes('======='), ['no markers were left behind', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'status', '--porcelain')) === '', 'the tree is clean').toBe(true);
    expect((await sh(dir, 'log', '-1', '--format=%P')).split(' ').length === 2, 'and it is a real merge commit').toBe(true);
  });

  // Make a branch. Change the heading on one side and the paragraph directly
  // under it on the other. Git reports that as a single conflict, because the
  // two edits are adjacent — and every answer to it is wrong: either side
  // loses an edit, and "both" duplicates the heading and the paragraph.
  //
  // Nobody disagrees about anything here. Each branch changed a different
  // thing, and the merge everyone wants is both changes.
  test('the real case: one edit each, right next to each other', async () => {
    const dir = await repo('adjacent');
    const page = (h: string, p2: string) => `<section>\n  <h2>${h}</h2>\n  <p>${p2}</p>\n</section>\n`;
    fs.writeFileSync(path.join(dir, 'index.astro'), page('Heading 2', 'original paragraph'));
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'page');
    await sh(dir, 'checkout', '-qb', 'new-branch');
    // Only the heading here.
    fs.writeFileSync(path.join(dir, 'index.astro'), page('Heading 3', 'original paragraph'));
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'new heading');
    await sh(dir, 'checkout', '-q', 'main');
    // Only the paragraph here.
    fs.writeFileSync(path.join(dir, 'index.astro'), page('Heading 2', 'rewritten paragraph'));
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'new paragraph');

    const clash = await mergeBranch(git, { projectPath: dir, branch: 'new-branch' });
    if (!('conflicted' in clash)) throw new Error('expected conflict');
    const file = clash.files.find((f) => f.path === 'index.astro');
    const rawParts = file?.parts;
    const clashes = (Array.isArray(rawParts) ? rawParts as ConflictPart[] : []).filter((p): p is ClashPart => p.kind === 'clash');
    expect(clashes.length === 2, ['the one conflict is split into two decisions', JSON.stringify(clashes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clashes[0].changedBy === 'theirs', ['the heading credited to the branch that changed it', JSON.stringify(clashes[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clashes[1].changedBy === 'ours', ['the paragraph to the other one', JSON.stringify(clashes[1])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Neither is a real disagreement, so neither needs asking about.
    expect(!clashes.some((c) => c.changedBy === 'both'), ['neither is contested', JSON.stringify(clashes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // What the dialog defaults to: whoever actually made each change.
    const picks = clashes.map((c) => (c.changedBy === 'theirs' ? 'theirs' : 'ours'));
    const done = await resolveMerge(git, {
      projectPath: dir,
      branch: 'new-branch',
      choices: { 'index.astro': picks },
    });
    expect(done.ok === true, ['the merge finishes', JSON.stringify(done)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const out = fs.readFileSync(path.join(dir, 'index.astro'), 'utf8');
    expect(out.includes('Heading 3'), ['the new heading survived', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(out.includes('rewritten paragraph'), ['and the rewritten paragraph', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.includes('Heading 2'), ['the superseded heading is gone', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.includes('original paragraph'), ['the superseded paragraph is gone', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Nothing duplicated — the failure "both" would have produced.
    expect((out.match(/<h2>/g) || []).length === 1, ['the heading appears once', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((out.match(/<p>/g) || []).length === 1, ['the paragraph appears once', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(out.includes('<section>') && out.includes('</section>'), ['the markup around them is intact', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.includes('<<<<<<<') && !out.includes('|||||||'), ['no markers were left', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'status', '--porcelain')) === '', 'the tree is clean').toBe(true);
  });

  // Both branches edited the SAME line, so git reports a genuine clash and any
  // line-level answer throws one of the two edits away. Inside the line they
  // are nowhere near each other, and both can be kept.
  test('a class added here, the words rewritten there', async () => {
    const dir = await repo('inline');
    fs.writeFileSync(path.join(dir, 'index.astro'), '<section>\n  <h2>Heading 2</h2>\n</section>\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'page');
    await sh(dir, 'checkout', '-qb', 'new-branch');
    fs.writeFileSync(path.join(dir, 'index.astro'), '<section>\n  <h2>Heading 3</h2>\n</section>\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'new words');
    await sh(dir, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(dir, 'index.astro'), '<section>\n  <h2 class="title">Heading 2</h2>\n</section>\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'a class');

    const clash = await mergeBranch(git, { projectPath: dir, branch: 'new-branch' });
    if (!('conflicted' in clash)) throw new Error('expected conflict');
    const rawFile0Parts = clash.files[0].parts;
    const c = (Array.isArray(rawFile0Parts) ? rawFile0Parts as ConflictPart[] : []).find((p): p is ClashPart => p.kind === 'clash');
    expect(!!c, ['the same line edited twice is still one clash', JSON.stringify(clash.files[0].parts)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(c?.merged != null, ['but a combined version is offered', JSON.stringify(c)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(c?.merged?.includes('class="title"') && c?.merged?.includes('Heading 3'), ['holding both edits', c?.merged].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const done = await resolveMerge(git, {
      projectPath: dir,
      branch: 'new-branch',
      choices: { 'index.astro': ['merged'] },
    });
    expect(done.ok === true, ['the merge finishes', JSON.stringify(done)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const out = fs.readFileSync(path.join(dir, 'index.astro'), 'utf8');
    expect(out.includes('class="title"'), ['the class survived', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(out.includes('Heading 3'), ['and the new words', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.includes('Heading 2'), ['the old words are gone', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((out.match(/<h2/g) || []).length === 1, ['the heading appears once', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/^  <h2/m.test(out), ['indentation is intact', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(out.includes('<section>') && out.includes('</section>'), ['and the markup around it', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.includes('<<<<<<<') && !out.includes('|||||||'), ['no markers left', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'status', '--porcelain')) === '', 'the tree is clean').toBe(true);
  });

  test('a choice not given', async () => {
    const dir = await repo('resolvedefault');
    await sh(dir, 'checkout', '-qb', 'feature');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'theirs\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'theirs');
    await sh(dir, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'mine\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'mine');

    await mergeBranch(git, { projectPath: dir, branch: 'feature' });
    // No answer for this file. Between silently dropping your own work and
    // silently dropping work you asked to merge in, the first is worse: the
    // incoming version is still on its branch, yours may exist nowhere else.
    const done = await resolveMerge(git, { projectPath: dir, branch: 'feature', choices: {} });
    expect(done.ok === true, ['an unanswered file keeps your own version', JSON.stringify(done)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8').trim() === 'mine', ['rather than the incoming one', fs.readFileSync(path.join(dir, 'a.txt'), 'utf8')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  // This used to be refused. The app checked for any uncommitted change at all
  // and told you to commit first — but a merge only clashes with unsaved work
  // when it needs to write the SAME file, and most of the time it does not.
  // Being made to commit an unrelated page before merging is the same false
  // obstacle that used to sit in front of switching branches.
  test('a merge with unsaved work that is NOT in the way', async () => {
    const dir = await repo('dirtyok');
    await sh(dir, 'checkout', '-qb', 'feature');
    await commitOn(dir, 'feature', 'b.txt', 'from feature\n');
    await sh(dir, 'checkout', '-q', 'main');
    // Unsaved work in a file the merge has no interest in.
    fs.writeFileSync(path.join(dir, 'a.txt'), 'work in progress\n');

    const r = await mergeBranch(git, { projectPath: dir, branch: 'feature' });
    expect(r.ok === true, ['the merge just happens', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.existsSync(path.join(dir, 'b.txt')), 'the branch’s work arrives').toBe(true);
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8') === 'work in progress\n', ['and the unsaved work is untouched', fs.readFileSync(path.join(dir, 'a.txt'), 'utf8')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a merge with unsaved work that IS in the way', async () => {
    const dir = await repo('dirtyblocked');
    await sh(dir, 'checkout', '-qb', 'feature');
    await commitOn(dir, 'feature', 'a.txt', 'from feature\n');
    await sh(dir, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'unsaved edit\n');

    const r = await mergeBranch(git, { projectPath: dir, branch: 'feature' });
    if (!('dirty' in r)) throw new Error('expected dirty');
    // A question — park it or commit it — not an error, and shaped like the
    // same question a blocked branch switch asks.
    expect(r.ok === false, ['a merge that needs that file stops', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.dirty === true, ['and is flagged as work being in the way', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((r.files || []).some((f) => f.includes('a.txt')), ['naming the file', JSON.stringify(r.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8') === 'unsaved edit\n', 'the uncommitted work is untouched').toBe(true);
    expect((await sh(dir, 'log', '-1', '--format=%s')) !== 'a.txt on feature', 'and nothing was merged').toBe(true);
  });

  test('merging the branch you are on', async () => {
    const dir = await repo('self');
    const { error } = await caught(() => mergeBranch(git, { projectPath: dir, branch: 'main' }));
    expect(!!error, ['merging a branch into itself is refused', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('deleting a branch holding commits of its own', async () => {
    const dir = await repo('unmerged');
    await sh(dir, 'checkout', '-qb', 'feature');
    await commitOn(dir, 'feature', 'b.txt', 'only here\n');
    await sh(dir, 'checkout', '-q', 'main');

    const r = await deleteBranch(git, { projectPath: dir, branch: 'feature' });
    if (!('unmerged' in r)) throw new Error('expected unmerged');
    // A question, not an error — it comes back as a value so the caller can
    // ask it rather than showing porcelain about `-D`.
    expect(r.ok === false, ['an unmerged branch is not deleted', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.unmerged === true, ['and it is flagged as the question it is', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/commits/i.test(r.message) && /feature/.test(r.message), ['the message says what is at stake', r.message].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'branch', '--format=%(refname:short)')).includes('feature'), 'the branch is still there').toBe(true);

    const forced = await deleteBranch(git, { projectPath: dir, branch: 'feature', force: true });
    expect(forced.ok === true, ['forcing deletes it', JSON.stringify(forced)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(await sh(dir, 'branch', '--format=%(refname:short)')).includes('feature'), 'and it is gone').toBe(true);
  });

  // Once a branch is folded in it is usually finished, so the app offers to
  // delete it as part of the merge. That only holds up if a just-merged branch
  // deletes by the SAFE route — forcing would be the app deciding, on the
  // user's behalf, that whatever git objected to did not matter.
  test('tidying up after a merge', async () => {
    const dir = await repo('tidy');
    await sh(dir, 'checkout', '-qb', 'feature');
    await commitOn(dir, 'feature', 'b.txt', 'work\n');
    await sh(dir, 'checkout', '-q', 'main');

    const merged = await mergeBranch(git, { projectPath: dir, branch: 'feature' });
    expect(merged.ok === true, ['the merge lands', JSON.stringify(merged)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // No force: git is satisfied because the work is now on main.
    const gone = await deleteBranch(git, { projectPath: dir, branch: 'feature' });
    expect(gone.ok === true, ['the branch deletes without forcing', JSON.stringify(gone)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(await sh(dir, 'branch', '--format=%(refname:short)')).includes('feature'), 'and is gone').toBe(true);
    expect(fs.existsSync(path.join(dir, 'b.txt')), 'while its work stayed').toBe(true);
  });

  test('tidying up a branch that had nothing to give', async () => {
    const dir = await repo('tidynoop');
    await sh(dir, 'branch', 'stale');
    const r = await mergeBranch(git, { projectPath: dir, branch: 'stale' });
    if (!r.ok) throw new Error('expected ok merge');
    expect(r.ok === true, ['a merge with nothing to bring still succeeds', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.changed === false, ['and reports that nothing moved', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Nothing moved, but the branch is still redundant, so deleting is right
    // and git allows it.
    const gone = await deleteBranch(git, { projectPath: dir, branch: 'stale' });
    expect(gone.ok === true, ['the redundant branch still deletes cleanly', JSON.stringify(gone)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  // Git will do this. `git branch -d main` succeeds the moment main is merged
  // into wherever you are standing — which, after any ordinary merge, it is.
  // Nothing warns you, and what is lost is the branch everything comes back
  // to. The button for it is hidden in the UI; this is the other half, so a
  // caller that forgets cannot do it either.
  test('deleting the trunk', async () => {
    const dir = await repo('trunk');
    await sh(dir, 'checkout', '-qb', 'new-branch');
    await commitOn(dir, 'new-branch', 'b.txt', 'work\n');
    // Merged in, so git's own safety check would raise no objection at all.
    await sh(dir, 'checkout', '-q', 'main');
    await sh(dir, 'merge', '--no-edit', '-q', 'new-branch');
    await sh(dir, 'checkout', '-q', 'new-branch');

    const { error } = await caught(() => deleteBranch(git, { projectPath: dir, branch: 'main' }));
    expect(!!error, ['the trunk is not deletable', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/comes back to|main line/i.test(error || ''), ['and the refusal says why', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'branch', '--format=%(refname:short)')).includes('main'), 'main is still there').toBe(true);

    // An ordinary branch in the same repository is unaffected — the guard is
    // about the trunk, not about caution in general.
    await sh(dir, 'branch', 'scratch');
    const ok = await deleteBranch(git, { projectPath: dir, branch: 'scratch' });
    expect(ok.ok === true, ['other branches still delete', JSON.stringify(ok)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // And it can still be done deliberately, for a caller that means it.
    const forced = await deleteBranch(git, { projectPath: dir, branch: 'main', allowTrunk: true });
    expect(forced.ok === true, ['the trunk goes when explicitly allowed', JSON.stringify(forced)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('deleting the branch you are on', async () => {
    const dir = await repo('current');
    const { error } = await caught(() => deleteBranch(git, { projectPath: dir, branch: 'main' }));
    expect(!!error, ['the current branch is not deletable', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/switch/i.test(error || ''), ['and the refusal says to switch first', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('deleting a branch checked out in another worktree', async () => {
    const dir = await repo('worktree');
    await sh(dir, 'branch', 'elsewhere');
    const wt = path.join(dir, '..', path.basename(dir) + '-wt');
    await sh(dir, 'worktree', 'add', '-q', wt, 'elsewhere');
    dirs.push(wt);

    const { error } = await caught(() =>
      deleteBranch(git, { projectPath: dir, branch: 'elsewhere' })
    );
    expect(!!error, ['a branch held by another worktree is refused', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Git leads with a path nobody asked about; this should lead with the name.
    expect(/worktree/i.test(error || ''), ['and the refusal says which worktree', error || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  // What every other editor does, and what this used to get wrong: it asked
  // what to do with uncommitted changes BEFORE trying, so the ordinary case —
  // a file that is the same on both branches — became a dialog about a problem
  // that was never going to happen.
  test('switching with work in progress', async () => {
    const dir = await repo('switch');
    fs.writeFileSync(path.join(dir, 'shared.txt'), 'same on both\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'shared');
    await sh(dir, 'branch', 'feature');

    fs.writeFileSync(path.join(dir, 'shared.txt'), 'work in progress\n');
    const r = await switchBranch(git, { projectPath: dir, branch: 'feature' });
    if (!r.ok) throw new Error('expected ok switch');
    expect(r.ok === true, ['a switch with unsaved work just happens', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'rev-parse', '--abbrev-ref', 'HEAD')) === 'feature', 'landing on the branch').toBe(true);
    expect(fs.readFileSync(path.join(dir, 'shared.txt'), 'utf8') === 'work in progress\n', ['with the work carried across', fs.readFileSync(path.join(dir, 'shared.txt'), 'utf8')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.parked === false, ['nothing was parked', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'log', '-1', '--format=%s')) === 'shared', 'and nothing was committed').toBe(true);
  });

  test('switching when the work genuinely cannot come', async () => {
    const dir = await repo('switchblocked');
    await sh(dir, 'checkout', '-qb', 'feature');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'feature version\n');
    await sh(dir, 'add', '-A');
    await sh(dir, 'commit', '-qm', 'feature edit');
    await sh(dir, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'unsaved work\n');

    const r = await switchBranch(git, { projectPath: dir, branch: 'feature' });
    if (!('blocked' in r)) throw new Error('expected blocked switch');
    // A question, not an error — returned with the files git named so the UI
    // can ask about those rather than about "uncommitted changes" in general.
    expect(r.ok === false, ['a switch that would destroy work is refused', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(r.blocked === true, ['and flagged as the question it is', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((r.files || []).includes('a.txt'), ['naming the file in the way', JSON.stringify(r.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // HEAD must not move: an editor that believes it switched when it did not
    // writes every later edit onto the wrong branch.
    expect((await sh(dir, 'rev-parse', '--abbrev-ref', 'HEAD')) === 'main', 'you are still where you were').toBe(true);
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8') === 'unsaved work\n', 'and the work is untouched').toBe(true);
  });

  test('making a branch takes the work with it', async () => {
    const dir = await repo('switchcreate');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'started something\n');

    const r = await switchBranch(git, { projectPath: dir, branch: 'idea', create: true });
    expect(r.ok === true, ['a new branch is made', JSON.stringify(r)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'rev-parse', '--abbrev-ref', 'HEAD')) === 'idea', 'and checked out').toBe(true);
    // Starting a branch from what is in front of you means taking it with you.
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8') === 'started something\n', 'with the work in progress on it').toBe(true);
  });
});
