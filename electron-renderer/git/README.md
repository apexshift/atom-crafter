# electron-renderer/git

Renderer-side git/GitHub logic: the sequences of confirmations, IPC calls, and
error wording behind the branch chip and History panel. It is not the UI —
[`GitChip.tsx`](../panels/GitChip.tsx) and `HistoryPanel` (in `electron-renderer/panels`) own
the rendering, layout, and busy/error display. It is not where git actually
runs, either — every real git/`gh` invocation happens in Electron's main
process (`electron-main/git/*.ts`: `git.ts`, `gitBranches.ts`, `gitHistory.ts`,
`gitSnapshot.ts`) and is reached here only through `ipc.git.*` (see
[`../ipc.ts`](../ipc.ts)). This directory is the layer in between: given the
IPC surface, decide what to ask the user, in what order, and in what words.

## Files

- [`gitActions.ts`](./gitActions.ts) — merge and delete-branch flows, shared
  between the title-bar chip and the History panel so the two present
  identical confirmations. `mergeBranchAction` walks the full merge sequence:
  confirm (with a "delete branch afterwards" checkbox, suppressed when merging
  the trunk), handle a dirty working tree by parking (`ipc.git.park`/`unpark`)
  and retrying, and hand a conflict result off to an `onConflict` callback
  rather than resolving it itself. `deleteBranchAction` asks once, and asks
  again in different words ("this loses work") only if git refuses because the
  branch has unmerged commits. Callers pass in a `run` (busy-state wrapper) and
  `showToast`, which is how the chip and the panel differ in presentation
  without duplicating the logic.
- [`branchSwitch.ts`](./branchSwitch.ts) — the two ways to proceed after a
  branch switch is refused for uncommitted changes: `leaveChangesAndSwitch`
  (park the work against the branch being left, via `checkout({ parkFirst:
  true })`) or `commitThenSwitch` (commit on the current branch, then check
  out clean). Neither ever force-checks-out.
- [`branchName.ts`](./branchName.ts) — client-side validation for the
  "new branch" text field: `sanitizeBranchName` strips/replaces characters as
  they're typed (spaces become `-`, control chars and git's reserved
  characters `~^:?*[\` are dropped, `..`, `//`, and leading `-./` are
  cleaned up); `branchNameError`/`isValidBranchName` catch whole-name problems
  (trailing `/` or `.`, reserved `.lock` segment, case-insensitive collisions —
  macOS/Windows treat `Feature` and `feature` as the same ref). This exists so
  the field can pre-empt git's `checkout -b` refusal instead of surfacing
  git's own error text after the fact.
- [`gitPublishWorkflow.ts`](./gitPublishWorkflow.ts) — orchestration for
  "publish to GitHub" (used by `PublishModal.tsx`, which owns the UI phases
  and auth state). `slugifyRepoName` turns free text into a valid repo name.
  `runGitPublishWorkflow` validates a repo is initialized, auto-commits if the
  tree is dirty or there are no commits yet (with different commit messages
  for "initial" vs "update"), then calls `ipc.git.publish` (which shells out to
  `gh repo create` in the main process).

## Non-obvious things

- **`branches.ts` is not about git branches.** Despite living in this
  directory and being named `branches.ts`, it has nothing to do with version
  control — it's tree logic for `cond` (if/else) nodes in the page model,
  deciding which `then`/`else` branch renders as a row in the structure tree.
  Easy to mis-click into expecting git code; it's unrelated.
- **All actual git/`gh` execution is in Electron's main process.** Everything
  here only decides *when* to call `ipc.git.*` and *what to say* around it —
  no shelling out, no filesystem/`.git` access happens in `electron-renderer/git`.
- **Error handling assumes `Result<T, IpcError>` from every `ipc.git.*` call.**
  The convention throughout is `if (!result.ok) throw new Error(result.error.message)`
  inside a `run()`-wrapped async block, letting the caller's busy/error UI
  catch it. There's no explicit handling here for a missing `gh` CLI — that
  failure surfaces as a plain IPC error string from the main process and is
  displayed as-is.
- **Merge/park/unpark is a multi-step dance, not a single IPC call.** A dirty
  merge target means: park → retry merge → unpark, and the retry's outcome
  (conflict vs. still-dirty vs. clean) determines whether the parked work
  actually comes back before anything is reported to the user. Read the
  comments in `gitActions.ts` before changing this — the ordering (unpark
  happens even on conflict) is deliberate.
- **Confirm dialogs are the "asking," not the "wording of refusals."** Text
  like "not a valid branch name" or unmerged-commit messages originates in
  `electron-main/git/gitBranches.js`/`.ts`; this directory only decides which
  questions to put to the user and when.
