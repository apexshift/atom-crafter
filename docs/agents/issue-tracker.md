# Issue tracker: GitHub

Issues and PRDs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --comments`, filtering comments by `jq` and also fetching labels.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `pnpm close-ticket <issue> <pull-request>` — only after the pull request that carries the change has merged to `main`. A push to the shared feature branch is not enough, and neither is a local commit. Reopen if you closed early.
  - **MUST NOT** use GitHub auto-close keywords (`Fixes #N`, `Closes #N`, `Resolves #N`, etc.) in commit messages or PR bodies/titles. Auto-close makes closing a side effect of the push/merge landing rather than a deliberate, verified step — it can close a ticket on a rejected push, a force-push that drops the commit, or a later rebase, with no explicit check that the fix is actually on remote.
  - **MUST** instead: merge the pull request to `main` first, then run `pnpm close-ticket <issue> <pull-request>` as its own explicit step. The script fetches `origin/main`, checks that the pull request merged into `main` and that its merge commit is on `origin/main`, and only then runs `gh issue close`. It leaves the ticket open and names the reason otherwise.

Infer the repo from `git remote -v` — `gh` does this automatically when run inside a clone.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh pr list --state open --json number,title,body,labels,author,authorAssociation,comments` then keep only `authorAssociation` of `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, or `NONE` (drop `OWNER`/`MEMBER`/`COLLABORATOR`).
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either — resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Run `gh issue view <number> --comments`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (`gh api` on the sub-issues endpoint). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Research child**: a `wayfinder:research` ticket is answered by a comment on that ticket. The comment holds the full findings and their sources, not a link to a file. Draft it outside the repo and post it with `gh issue comment <n> --body-file <file>`. Do not push a `research/*` branch, and do not commit a `docs/research/` file. A research ticket has no pull request, so close it with `gh issue close <n>` once the findings comment is posted.
- **Spec**: the issue `/to-spec` publishes for a map. It is a sub-issue of that map, linked the same way as a child ticket (`addSubIssue`: parent is the map's node id, child is the spec's node id). Labels: `wayfinder:spec` and `ready-for-agent`.
- **Blocking**: GitHub's **native issue dependencies** — the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only — the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me` — the session's first write.
- **Resolve**: Once the pull request that carries the work has merged to `main`, close explicitly with `pnpm close-ticket <issue> <pull-request>`, which comments the landing pointer. Do **not** rely on an auto-close keyword (`Fixes #n` / `Closes #n`) on the PR. Append a context pointer (gist + link) to the map's Decisions-so-far. Do **not** close on a local-only commit.
