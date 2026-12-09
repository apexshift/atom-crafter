// @vitest-environment node
// The checkout an old version is previewed from.
//
// Everything the dev server needs to be true before it starts, checked without
// starting one. Booting Astro is the slow, environment-dependent half; this is
// the half that can go wrong quietly.
//
// The case that matters most is the LAST one: the preview checkout lives
// inside the user's project, so if git can see it, it appears as an untracked
// folder in their own status — in the file picker, in the commit box — and the
// first thing anybody would do is commit the editor's scratch directory into
// their site. It is hidden through .git/info/exclude rather than .gitignore
// because .gitignore is the user's file, tracked, and writing to it would be a
// change they did not make.
//
// (Why inside the project at all, when out of the way seems obviously better:
// a worktree has no node_modules, and symlinking the project's breaks Astro's
// subpath exports — Node resolves the symlink to its real path first, so
// `astro/app` is looked for in the wrong place and the server dies. Inside the
// project there is no symlink and resolution just walks up. Verified against a
// real Astro 7 project before this was written.)
// Ported from test/preview-worktree.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { createRequire } from 'module';
import { afterEach, describe, expect, test } from 'vitest';

const require = createRequire(import.meta.url);
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');
installTsLoader();

type WorktreeModule = {
  previewPath: (projectPath: string) => string;
  ensureWorktree: (git: unknown, opts: { projectPath: string; ref: string }) => Promise<string>;
  removeWorktree: (git: unknown, opts: { projectPath: string }) => Promise<{ ok: boolean }>;
  ensureExcluded: (projectPath: string) => void;
};

function requireWorktree(): WorktreeModule {
  const m = require('../../electron-main/preview/previewWorktree.ts');
  if (typeof m !== 'object') throw new Error('previewWorktree must be an object');
  if (m === null) throw new Error('previewWorktree must be non-null');
  return m as WorktreeModule;
}

const wt = requireWorktree();
restoreTsLoader();
const git = (cwd: string, args: string[]) =>
  new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile('git', args, { cwd }, (err, stdout, stderr) => {
      if (err) {
        const augmented = Object.assign(err, { stdout, stderr });
        reject(augmented);
      } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });

const sh = async (dir: string, ...args: string[]) => (await git(dir, args)).stdout.trim();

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

const dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    try {
      await git(dir, ['worktree', 'remove', '--force', wt.previewPath(dir)]);
    } catch {
      /* already gone */
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

async function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-preview-'));
  dirs.push(dir);
  await sh(dir, 'init', '-q', '-b', 'main', '.');
  await sh(dir, 'config', 'user.email', 'tim@example.com');
  await sh(dir, 'config', 'user.name', 'Tim Ricks');
  write(dir, 'src/pages/index.astro', 'version one\n');
  await sh(dir, 'add', '-A');
  await sh(dir, 'commit', '-qm', 'one');
  const first = await sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/pages/index.astro', 'version two\n');
  write(dir, 'src/pages/added-later.astro', 'new page\n');
  await sh(dir, 'add', '-A');
  await sh(dir, 'commit', '-qm', 'two');
  return { dir, first, second: await sh(dir, 'rev-parse', 'HEAD') };
}

describe('preview-worktree — the checkout an old version is previewed from', { timeout: 60000 }, () => {
  test('making one', async () => {
    const { dir, first } = await project();
    const made = await wt.ensureWorktree(git, { projectPath: dir, ref: first });
    expect(fs.existsSync(made), ['a checkout is made', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(made.startsWith(dir), ['inside the project', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // The whole point: it holds the OLD version while the real tree holds the
    // new one.
    expect(read(made, 'src/pages/index.astro') === 'version one\n', ['holding the old version', read(made, 'src/pages/index.astro') || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!fs.existsSync(path.join(made, 'src/pages/added-later.astro')), 'without the page added since').toBe(true);
    expect(read(dir, 'src/pages/index.astro') === 'version two\n', 'and the real project is untouched').toBe(true);

    // Detached on purpose: a branch cannot be checked out in two places, and
    // previewing the commit a branch happens to sit on is entirely normal.
    const head = await sh(made, 'rev-parse', 'HEAD');
    expect(head === first, ['the checkout is at the right commit', head].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(made, 'rev-parse', '--abbrev-ref', 'HEAD')) === 'HEAD', 'and not on a branch').toBe(true);

    // Node resolution has to walk up to the project's real node_modules. A
    // node_modules of its own — or a symlink — is what breaks Astro.
    expect(!fs.existsSync(path.join(made, 'node_modules')), 'it has no node_modules of its own').toBe(true);
  });

  test('moving it rather than making another', async () => {
    const { dir, first, second } = await project();
    const a = await wt.ensureWorktree(git, { projectPath: dir, ref: first });
    const b = await wt.ensureWorktree(git, { projectPath: dir, ref: second });
    expect(a === b, ['the same checkout is reused', `${a} vs ${b}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(read(b, 'src/pages/index.astro') === 'version two\n', ['moved to the new commit', read(b, 'src/pages/index.astro') || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.existsSync(path.join(b, 'src/pages/added-later.astro')), 'with the newer page now present').toBe(true);
    // One worktree, not one per commit — otherwise browsing history costs a
    // full copy of the project per click.
    const listed = (await sh(dir, 'worktree', 'list', '--porcelain')).split('\n').filter((l) => l.startsWith('worktree ')).length;
    expect(listed === 2, ['there is still only one extra checkout', String(listed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // Going back again has to leave nothing of the newer version behind.
    const c = await wt.ensureWorktree(git, { projectPath: dir, ref: first });
    expect(!fs.existsSync(path.join(c, 'src/pages/added-later.astro')), 'moving back removes what was newer').toBe(true);
  });

  test('stale leftovers', async () => {
    const { dir, first } = await project();
    // A crash can leave the folder without git knowing about it. `worktree
    // add` onto an existing directory fails, so this must clear it first
    // rather than leaving preview permanently broken for that project.
    const dead = wt.previewPath(dir);
    fs.mkdirSync(dead, { recursive: true });
    fs.writeFileSync(path.join(dead, 'junk.txt'), 'left over\n');
    const made = await wt.ensureWorktree(git, { projectPath: dir, ref: first });
    expect(fs.existsSync(made), ['a leftover folder does not block it', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!fs.existsSync(path.join(made, 'junk.txt')), 'and the junk is gone').toBe(true);
    expect(read(made, 'src/pages/index.astro') === 'version one\n', 'with the version actually checked out').toBe(true);
  });

  test('taking it away', async () => {
    const { dir, first } = await project();
    const made = await wt.ensureWorktree(git, { projectPath: dir, ref: first });
    await wt.removeWorktree(git, { projectPath: dir });
    expect(!fs.existsSync(made), ['the checkout is gone', made].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!fs.existsSync(path.join(dir, '.atomcrafter')), 'and its folder with it').toBe(true);
    const listed = (await sh(dir, 'worktree', 'list', '--porcelain')).split('\n').filter((l) => l.startsWith('worktree ')).length;
    expect(listed === 1, ['git no longer lists it', String(listed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Removing one that was never there is what happens on every ordinary
    // project close, so it must be silent rather than an error.
    const again = await wt.removeWorktree(git, { projectPath: dir });
    expect(again.ok === true, 'removing it twice is harmless').toBe(true);
  });

  test('git must not see it', async () => {
    const { dir, first } = await project();
    await wt.ensureWorktree(git, { projectPath: dir, ref: first });

    // The case this file exists for. Without the exclude, the user's own
    // project reports an untracked folder full of the editor's scratch files,
    // and the file picker offers to commit it.
    const status = await sh(dir, 'status', '--porcelain');
    expect(status === '', ['the project stays clean', `git sees:\n${status}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((await sh(dir, 'check-ignore', '.atomcrafter')) === '.atomcrafter', 'and git agrees it is ignored').toBe(true);

    // .gitignore is the user's file. Writing to it would be a change they did
    // not make, and it would follow them into their next commit.
    expect(!fs.existsSync(path.join(dir, '.gitignore')), 'the user’s .gitignore was not touched').toBe(true);
    const exclude = read(dir, '.git/info/exclude');
    expect(/\.atomcrafter\//.test(exclude || ''), ['the local exclude carries it instead', exclude || undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // Called on every preview, so it must not pile up.
    wt.ensureExcluded(dir);
    wt.ensureExcluded(dir);
    const lines = (read(dir, '.git/info/exclude') || '').split('\n').filter((l) => l.trim() === '.atomcrafter/');
    expect(lines.length === 1, ['and is not written twice', String(lines.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
