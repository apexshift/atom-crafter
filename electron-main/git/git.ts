// Git — history, branches, park, GitHub, and preview checkouts.
//
// Preview servers stay off this module: Dev-to-be (the host, until that
// extraction) calls ensurePreviewWorktree / removePreviewWorktree. A leftover
// checkout is force-removed on cleanup even if a process is still in it.

import fs from 'node:fs';
import path from 'node:path';
import { removeProjectTree } from '../documents/projectText.ts';
import { ensureToolPath, run } from '../preview/run.ts';
import { mergeBranch, deleteBranch, switchBranch, resolveMerge } from './gitBranches.ts';
import {
  parseGitBranch,
  parseGitCheckout,
  parseGitCommit,
  parseGitDeleteBranch,
  parseGitLog,
  parseGitProjectPath,
  parseGitPublish,
  parseGitRef,
  parseGitRefPath,
  parseGitResolveMerge,
} from './gitRequests.ts';
import * as gitHistory from './gitHistory.ts';
import * as gitSnapshot from './gitSnapshot.ts';
import * as previewWorktree from '../preview/previewWorktree.ts';
import { handle } from '../ipcHandle.ts';
import { parseOptionalProjectPath } from '../ipcParse.ts';

type ProjectRoot = () => string | null;

let projectRoot: ProjectRoot = () => null;

/** Remembered preview checkout path. At most one. */
let previewCheckout: string | null = null;
/** Repo that checkout belongs to, so remove still works after identity is gone. */
let previewRepo: string | null = null;

interface RunOpts {
  timeout?: number;
}

async function git(cwd: string, args: string[], opts: RunOpts = {}): Promise<{ stdout: string; stderr: string }> {
  ensureToolPath();
  return run('git', args, cwd, { ...opts, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(cwd) } });
}

function requireRoot(): string {
  const root = projectRoot();
  if (root == null) throw new Error('No project is open');
  return root;
}

function forceRemoveCheckout(projectPath: string, dir: string): void {
  try {
    removeProjectTree(projectPath, dir);
  } catch {
    /* already gone, or a process still has it — force already asked */
  }
  try {
    const parent = path.dirname(dir);
    if (fs.existsSync(parent) && fs.readdirSync(parent).length === 0) fs.rmdirSync(parent);
  } catch {
    /* leftover .atomcrafter still has something in it */
  }
}

/**
 * A checkout of `ref`, ready for the host to spawn preview Astro against.
 * Throws if nothing is open. Returns the absolute path.
 */
export async function ensurePreviewWorktree(ref: string): Promise<string> {
  const root = requireRoot();
  const dir = await previewWorktree.ensureWorktree(git, { projectPath: root, ref });
  previewCheckout = dir;
  previewRepo = root;
  return dir;
}

/**
 * Take the preview checkout away. Idempotent. Uses the remembered path when
 * identity is already gone, so a live preview:stop can still remove it.
 */
export async function removePreviewWorktree(): Promise<void> {
  const root = projectRoot();
  const dir = previewCheckout || (root ? previewWorktree.previewPath(root) : null);
  if (!dir) return;
  const repo = previewRepo || root;
  previewCheckout = null;
  previewRepo = null;
  if (repo) {
    try {
      await git(repo, ['worktree', 'remove', '--force', dir]);
    } catch {
      /* already gone, or never registered */
    }
  }
  forceRemoveCheckout(repo || path.dirname(path.dirname(dir)), dir);
  if (repo) {
    try {
      await git(repo, ['worktree', 'prune']);
    } catch {
      /* not a repo any more */
    }
  }
}

interface RegisterGitBag {
  send: (channel: string, payload?: unknown) => void;
  projectRoot: ProjectRoot;
  getWindow: () => unknown;
}

interface RepoInfo {
  isRepo: true;
  branch: string;
  branches: string[];
  remote: string | null;
  dirty: boolean;
  ahead: number;
  parked: string[];
  head?: string | null;
  userEmail?: string | null;
  trunk?: string | null;
  dirtyFiles?: string[];
  hasUpstream?: boolean;
}

/**
 * Called once at app ready. Binds git:* itself. The bag is always the full
 * three fields; Git does not use send or getWindow and never writes identity.
 */
export function registerGit({ send: _send, projectRoot: pr, getWindow: _getWindow }: RegisterGitBag): void {
  projectRoot = pr;

  handle('git:info', parseOptionalProjectPath, async () => {
    const projectPath = projectRoot();
    if (!projectPath) return { isRepo: false as const };
    try {
      await git(projectPath, ['rev-parse', '--is-inside-work-tree']);
    } catch {
      return { isRepo: false as const };
    }
    const info: RepoInfo = {
      isRepo: true,
      branch: '',
      branches: [],
      remote: null,
      dirty: false,
      ahead: 0,
      // Branches holding work that was left behind on the way out, so the
      // switcher can say where it is rather than making it a thing you have to
      // remember.
      parked: [],
    };
    try {
      const { stdout } = await git(projectPath, ['stash', 'list', '--format=%gs']);
      const tag = /atomcrafter:park:(.+)$/;
      info.parked = [
        ...new Set(
          stdout
            .split('\n')
            .map((l) => {
              const m = l.match(tag);
              return m?.[1];
            })
            .filter((b): b is string => Boolean(b))
            .map((b) => b.trim())
        ),
      ];
    } catch {
      /* no stashes, or not a repo yet */
    }
    try {
      info.branch = (await git(projectPath, ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim();
    } catch {
      info.branch = '(no commits yet)';
    }
    try {
      // What HEAD actually points at. The history panel reloads when this moves,
      // which is how a commit made from the chip shows up in the timeline
      // without the panel having to know the chip exists.
      info.head = (await git(projectPath, ['rev-parse', 'HEAD'])).stdout.trim();
    } catch {
      info.head = null; // no commits yet
    }
    try {
      // Whose commits are "yours". Git records an author on every commit, and on
      // your own machine that is nearly always you — "Timothy Ricks changed the
      // hero" reads oddly about yourself.
      info.userEmail = (await git(projectPath, ['config', 'user.email'])).stdout.trim() || null;
    } catch {
      info.userEmail = null;
    }
    try {
      const listed = (await git(projectPath, ['branch', '--format=%(refname:short)'])).stdout
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      // Git lists branches alphabetically, which puts the trunk wherever its
      // name happens to fall. But the trunk is not one branch among many — it
      // is the one you came from and the one you go back to, so it goes first
      // and the rest keep the order git gave them.
      const trunk = ['main', 'master'].find((b) => listed.includes(b));
      info.branches = trunk ? [trunk, ...listed.filter((b) => b !== trunk)] : listed;
      // Named as well as ordered. Git will delete the trunk as readily as any
      // other branch — `git branch -d main` succeeds the moment main is merged
      // into whatever you are standing on — and the branch everything comes back
      // to is not one to lose to a stray click.
      info.trunk = trunk ?? null;
    } catch {
      /* empty repo */
    }
    try {
      info.remote = (await git(projectPath, ['remote', 'get-url', 'origin'])).stdout.trim() || null;
    } catch {
      info.remote = null;
    }
    try {
      const out = (await git(projectPath, ['status', '--porcelain'])).stdout;
      // Porcelain v1 is "XY path" — two status columns, a space, then the path
      // (renames as "old -> new"). Don't trim the line before slicing: the
      // first column is a space for worktree-only changes.
      const lines = out.split('\n').filter((l) => l.trim());
      info.dirty = lines.length > 0;
      info.dirtyFiles = lines.slice(0, 50).map((l) => {
        const p = l.slice(3);
        const arrow = p.lastIndexOf(' -> ');
        return (arrow === -1 ? p : p.slice(arrow + 4)).replace(/^"|"$/g, '');
      });
    } catch {
      /* ignore */
    }
    // Without an upstream there's no count to give — and "0 ahead" would read
    // as "nothing to push" when in fact the branch has never been pushed at
    // all, so the two cases have to stay distinguishable.
    try {
      await git(projectPath, ['rev-parse', '--abbrev-ref', '@{upstream}']);
      info.hasUpstream = true;
    } catch {
      info.hasUpstream = false;
    }
    if (info.hasUpstream) {
      try {
        const counts = (
          await git(projectPath, ['rev-list', '--count', '--left-only', 'HEAD...@{upstream}'])
        ).stdout.trim();
        info.ahead = parseInt(counts, 10) || 0;
      } catch {
        info.ahead = 0;
      }
    }
    return info;
  });

  // Is the GitHub CLI usable? Checked when the publish dialog opens so a
  // missing or logged-out `gh` is stated up front, instead of surfacing as a
  // failure after the user has filled the form in.
  handle('git:ghStatus', parseOptionalProjectPath, async () => {
    const projectPath = requireRoot();
    try {
      await run('gh', ['--version'], projectPath);
    } catch {
      return { installed: false, authed: false };
    }
    try {
      // Writes its report to stderr and exits non-zero when logged out.
      const r = await run('gh', ['auth', 'status'], projectPath);
      const out = `${r.stdout}${r.stderr}`;
      const m = out.match(/(?:account|as)\s+([\w-]+)/i);
      const user = m?.[1];
      return { installed: true, authed: true, user: user ?? null };
    } catch {
      return { installed: true, authed: false };
    }
  });

  handle('git:init', parseOptionalProjectPath, async () => {
    const projectPath = requireRoot();
    await git(projectPath, ['init', '-b', 'main']);
    return { ok: true };
  });

  // Switching branches. The behaviour, and why it tries before it asks, is in
  // gitBranches.js; park/unpark are handed in because they live here.
  handle('git:checkout', parseGitCheckout, async ({ branch, create, parkFirst }) => {
    const projectPath = requireRoot();
    const r = await switchBranch(git, {
      projectPath,
      branch,
      create,
      parkFirst,
      park: async () => park(projectPath, await currentBranch(projectPath)),
      unpark: (from) => unpark(projectPath, from),
    });
    if (!r.ok) return r;
    // Whatever was last left on this branch comes back out, however the switch
    // was made — that half is always wanted.
    const back = await unpark(projectPath, branch);
    return { ...r, parkedFrom: r.parked ? r.from : null, ...back };
  });

  handle('git:log', parseGitLog, async ({ ref, limit, skip, withFiles }) =>
    gitHistory.log(git, { projectPath: requireRoot(), ref, limit, skip, withFiles })
  );

  handle('git:commitFiles', parseGitRef, async ({ ref }) =>
    gitHistory.describeFiles(await gitHistory.commitFiles(git, { projectPath: requireRoot(), ref }))
  );

  // Every file in the project, with what has happened to each — the file
  // browser's list, and the same status the commit picker reads.
  handle('git:allFiles', parseGitProjectPath, async () =>
    gitHistory.describeFiles(await gitHistory.allFiles(git, { projectPath: requireRoot() }))
  );

  handle('git:status', parseGitProjectPath, async () =>
    gitHistory.describeFiles(await gitHistory.status(git, { projectPath: requireRoot() }))
  );

  handle('git:fileAt', parseGitRefPath, async ({ ref, path: filePath }) =>
    gitHistory.fileAt(git, { projectPath: requireRoot(), ref, path: filePath })
  );

  handle('git:worktrees', parseGitProjectPath, async () =>
    gitHistory.worktrees(git, { projectPath: requireRoot() })
  );

  // Setting work aside and picking it back up, on their own. The switch has done
  // this internally for a while; a merge that finds unsaved work in its way needs
  // the same two steps, and the user is the one deciding to take them.
  handle('git:park', parseGitProjectPath, async () => {
    const projectPath = requireRoot();
    const branch = await currentBranch(projectPath);
    const parked = await park(projectPath, branch);
    return { ok: true, parked, branch };
  });

  handle('git:unpark', parseGitProjectPath, async () => {
    const projectPath = requireRoot();
    const branch = await currentBranch(projectPath);
    return unpark(projectPath, branch);
  });

  handle('git:merge', parseGitBranch, async ({ branch }) =>
    mergeBranch(git, { projectPath: requireRoot(), branch })
  );

  // Finishing a merge the user has chosen their way through. The conflicting
  // files come back from git:merge with both versions; this applies the answers.
  handle('git:resolveMerge', parseGitResolveMerge, async ({ branch, choices }) =>
    resolveMerge(git, { projectPath: requireRoot(), branch, choices })
  );

  handle('git:deleteBranch', parseGitDeleteBranch, async ({ branch, force }) =>
    deleteBranch(git, { projectPath: requireRoot(), branch, force })
  );

  handle('git:commit', parseGitCommit, async ({ message, paths }) =>
    gitSnapshot.commit(git, { projectPath: requireRoot(), message, paths })
  );

  handle('git:restoreFile', parseGitRefPath, async ({ ref, path: filePath }) =>
    gitSnapshot.restoreFile(git, { projectPath: requireRoot(), ref, path: filePath })
  );

  // `park` is handed in rather than imported: it lives here, over the stash, and
  // is the reason going back to an old version cannot lose what is on disk now.
  handle('git:restoreProject', parseGitRef, async ({ ref }) => {
    const projectPath = requireRoot();
    const branch = await currentBranch(projectPath);
    return gitSnapshot.restoreProject(git, {
      projectPath,
      ref,
      park: () => park(projectPath, branch),
    });
  });

  handle('git:push', parseGitBranch, async ({ branch }) => {
    const projectPath = requireRoot();
    await git(projectPath, ['push', '-u', 'origin', branch], { timeout: 120000 });
    return { ok: true };
  });

  handle('git:publish', parseGitPublish, async ({ repoName, isPrivate }) => {
    const projectPath = requireRoot();
    try {
      await run('gh', ['--version'], projectPath);
    } catch {
      throw new Error('GitHub CLI (gh) is not installed. Install it from https://cli.github.com and run `gh auth login`.');
    }
    const args = [
      'repo',
      'create',
      repoName,
      isPrivate ? '--private' : '--public',
      '--source',
      '.',
      '--remote',
      'origin',
      '--push',
    ];
    const result = await run('gh', args, projectPath, { timeout: 180000 });
    const output = result.stdout + result.stderr;
    // gh prints the new repo's URL; fall back to the remote it just set.
    const urlMatch = output.match(/https:\/\/github\.com\/[^\s"']+/);
    let url: string | null = urlMatch?.[0] ?? null;
    if (!url) {
      try {
        url = (await git(projectPath, ['remote', 'get-url', 'origin'])).stdout.trim() || null;
      } catch {
        /* no remote — caller just won't get a link */
      }
    }
    if (url) url = url.replace(/[.,)]+$/, '').replace(/\.git$/, '');
    return { ok: true, url, output };
  });
}

/**
 * Host calls on project:close, window closed, and before-quit. Leftover
 * preview checkouts are force-removed; IPC stays bound; preview Astro is
 * not killed.
 */
export function cleanupGit(): void {
  const remembered = previewCheckout;
  const repo = previewRepo;
  const root = projectRoot();
  const fromIdentity = root ? previewWorktree.previewPath(root) : null;
  if (remembered) forceRemoveCheckout(repo || root || path.dirname(path.dirname(remembered)), remembered);
  if (fromIdentity && root && fromIdentity !== remembered) forceRemoveCheckout(root, fromIdentity);
  previewCheckout = null;
  previewRepo = null;
}

// Work in progress, set aside under the branch it belongs to.
//
// Git will not switch branches over changes it would have to overwrite, and
// the usual advice — commit first — asks for a commit that only exists to
// make git cooperate. So the changes are put away against the branch being
// left, and taken back out when that branch is next opened. They are never
// lost and never travel to a branch they were not written on.
//
// The tag is what makes this safe: only a stash AtomCrafter wrote is ever restored,
// so someone's own `git stash` is left alone.
const parkTag = (branch: string | null): string => `atomcrafter:park:${branch}`;

async function isDirty(projectPath: string): Promise<boolean> {
  const { stdout } = await git(projectPath, ['status', '--porcelain']);
  return stdout.trim().length > 0;
}

// The most recent parking for this branch, as a ref that is still valid right
// now — stash indices shift as entries come and go, so this is resolved
// immediately before it is used.
async function parkedRef(projectPath: string, branch: string): Promise<string | null> {
  const { stdout } = await git(projectPath, ['stash', 'list', '--format=%gd%x09%gs']);
  const tag = parkTag(branch);
  for (const line of stdout.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab === -1) continue;
    const ref = line.slice(0, tab);
    const subject = line.slice(tab + 1);
    if (ref && subject && subject.trim().endsWith(tag)) return ref.trim();
  }
  return null;
}

async function park(projectPath: string, branch: string | null): Promise<boolean> {
  if (!(await isDirty(projectPath))) return false;
  await git(projectPath, ['stash', 'push', '--include-untracked', '-m', parkTag(branch)]);
  return true;
}

async function unpark(
  projectPath: string,
  branch: string | null
): Promise<{ restored: boolean; error?: string }> {
  if (branch == null) return { restored: false };
  const ref = await parkedRef(projectPath, branch);
  if (!ref) return { restored: false };
  try {
    await git(projectPath, ['stash', 'pop', ref]);
    return { restored: true };
  } catch {
    // A pop that cannot apply leaves conflict markers in the files. That is a
    // reasonable state for someone at a terminal and a bad one for an editor
    // that will parse those files a moment later — the page would read as
    // broken markup. The tree goes back to the branch as committed, and the
    // work stays parked, which is the state it was already in. Safe because
    // the switch left the tree clean, so there is nothing else here to lose.
    try {
      await git(projectPath, ['reset', '--hard', 'HEAD']);
      await git(projectPath, ['clean', '-fd']);
    } catch {
      /* nothing better to try */
    }
    return {
      restored: false,
      error:
        `Your work on "${branch}" is still parked — it could not be put back automatically because the branch has changed underneath it. ` +
        'It is safe: recover it with `git stash list` and `git stash pop`.',
    };
  }
}

async function currentBranch(projectPath: string): Promise<string | null> {
  try {
    return (await git(projectPath, ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim();
  } catch {
    return null;
  }
}
