# electron-main/git/

Everything the app does with git and GitHub: history, branches, merge/park,
publishing, and the worktree checkouts used for history preview. All git
invocations shell out to the real `git` binary (and `gh` for GitHub) via a
`GitRunner` — `(projectPath, args, opts?) => Promise<{stdout, stderr}>` —
injected rather than imported, so modules test against real repositories
(see `test/git-*`) instead of a mock, while `main.ts`/git.ts pass a runner
that goes through `../run.ts`'s PATH repair for the packaged app.

## Files

- [gitRequests.ts](./gitRequests.ts). Parse functions for `git:*` payloads. `git.ts` passes them to `handle()`.
- [git.ts](./git.ts) — registers the `git:*` IPC handles: history, branches,
  GitHub, and preview-checkout bookkeeping (`ensurePreviewWorktree` /
  `removePreviewWorktree`, called by `../dev.ts` — not by Pages). Owns the
  single remembered preview checkout (`previewCheckout`/`previewRepo`) and
  force-removes it on cleanup even if a process is still using it.
- [gitBranches.ts](./gitBranches.ts) — merge and delete-branch. Both are one
  git command with refusals behind them (`not fully merged`, `would be
  overwritten by merge`), and the real work here is turning those porcelain
  refusals — meaningless to someone with no terminal — into either an
  actionable sentence or a yes/no the UI can ask (`{ ok: false, blocked:
  true, files }`).
- [gitHistory.ts](./gitHistory.ts) — read-only: log, what a commit touched,
  current changes, a file as of a commit, worktree list. Nothing here
  writes. Documents git output traps worth knowing if you touch it: `git show
  --name-status` on a merge commit prints nothing (not an error — ambiguous
  diff against multiple parents); a repo with no commits makes `git log`
  exit 128 (that's an empty history, not a failure); renames carry a `from`
  field the others don't. Path→page-title translation (e.g. `src/pages/index.astro`
  → "Home") happens at the IPC edge in main.ts, not here — this module stays
  about git, not routing.
- [gitSnapshot.ts](./gitSnapshot.ts) — the operations that change the working
  tree right now: commit, and restoring a file or the whole project to an
  earlier point. Hard rule the restores follow: **nothing is ever thrown away
  silently** — restoring a file leaves the old contents as an uncommitted
  change (discardable), restoring the whole project parks what was there
  first. Neither rewrites history.

## How it relates to neighbors

- `../dev.ts` calls into git.ts for preview worktrees; git.ts does not call
  back into dev.ts.
- `../conflicts.ts` (one level up) parses/renders the conflicted-file markers
  gitBranches.ts's merge failures can leave behind — the UI reads a
  conflicted file through conflicts.ts, not through this directory.
- `../run.ts` supplies the PATH-repaired `execFile` that becomes the real
  `GitRunner` in production; tests substitute a plain one.
