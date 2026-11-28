# Agent rules

Each row is one rule. The enforcer is the lint rule, script, test, or CI job that fails when you break the rule. A cell that says `judgement` has no such command. Follow the rule anyway.

The skills you may use are listed in `CLAUDE.md`.

| Rule | Enforcer |
| --- | --- |
| Use only the skills listed in `CLAUDE.md`. | judgement |
| While you implement, run one test file. Run `pnpm test` once before you commit. | judgement |
| A spec with sub-tickets lands on one shared branch, not on `main`. Name the branch after the spec, for example `feature/wp-headless-connector`. Every ticket under that spec uses that branch. One pull request merges the feature. A bug fix uses `fix/<short-name>`. A feature or a spec uses `feature/<short-name>`. Do not start a branch name with `cursor/`. | judgement |
| Do not add a `Co-authored-by` trailer. Cursor still appends one unless Commit Attribution is off. That switch is Cursor Settings, Git & PRs, Attribution. A rule in this file does not stop it. | judgement |
| Close a ticket only after the tests are green, the change is committed, and that commit is on the shared remote. Do not put `Fixes`, `Closes`, or `Resolves` in a commit message or a pull request. The steps are in `docs/agents/issue-tracker.md`. | judgement |
| Issues live in GitHub Issues for apexshift/atom-crafter. An external pull request is not a triage surface. See `docs/agents/issue-tracker.md`. | judgement |
| Triage labels are `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`. See `docs/agents/triage-labels.md`. | judgement |
| This repo has one `CONTEXT.md` and one `docs/adr/` directory. See `docs/agents/domain.md`. | judgement |
| Do not write `any`. | `pnpm lint`, ESLint rule `@typescript-eslint/no-explicit-any` |
| Do not write `@ts-ignore`. Do not write `@ts-expect-error` outside `test/`. Inside `test/`, `@ts-expect-error` needs a description. | `pnpm lint`, ESLint rule `@typescript-eslint/ban-ts-comment` |
| Do not add `@ts-nocheck`. | `pnpm lint` runs `scripts/ts-nocheck-ratchet.mjs` |
| A type assertion needs a guard that the lint rule recognizes. | `pnpm lint`, ESLint rule `local/no-unvalidated-assertion`. Counts already on main are in `eslint-suppressions.json`. A higher count fails, and so does a count left behind after the assertion is gone. |
| A new `.tsx` file is at most 400 lines. A new `.ts` file is at most 600 lines. Files listed in `eslint.config.js` are exempt. | `pnpm lint`, ESLint rule `max-lines` |
| Files in `src/ui` do not import `src/panels`, `App.tsx`, or `src/ipc`. | `pnpm lint`, ESLint rule `no-restricted-imports` |
| Files in `electron/` and `shared/` do not import `src/`. | `pnpm lint`, ESLint rule `no-restricted-imports` |
| `THIRD_PARTY_NOTICES.md` keeps the Stacki MIT notice, and `LICENSE` points at that notice. | `test/shell/stacki-mit-notice.test.ts` calls `scripts/check-stacki-notice.mjs`. CI job `test` runs that test. |
| `pnpm typecheck` passes for `tsconfig.shared.json`, `tsconfig.main.json`, `tsconfig.preload.json`, `tsconfig.morphClient.json`, and `tsconfig.tests.json`. It does not check `tsconfig.renderer.json`. | `scripts/typecheck.mjs` |
| The test suite passes on `main` and on a pull request. | CI job `test` in `.github/workflows/test.yml` |
| `tsconfig.main.json`, `tsconfig.preload.json`, and `tsconfig.morphClient.json` typecheck on `main` and on a pull request. | CI job `build-types` in `.github/workflows/test.yml` |

CI job `lint` in `.github/workflows/test.yml` runs `pnpm lint` on every pull request and on every push to `main`. Jobs `test` and `build-types` do not run when every changed file is a `.md` or sits under `docs/`. `pnpm check` runs `pnpm typecheck`, then `pnpm lint`, then `pnpm test`.
