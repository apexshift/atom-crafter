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
| A type assertion needs a guard that the lint rule recognizes. Existing violations are counted in `scripts/check-ratchet.baseline.json` and that count may only fall. | `pnpm lint` runs `scripts/lint-ratchet.mjs` |
| A new `.tsx` file is at most 400 lines. A new `.ts` file is at most 600 lines. A file in `exemptions.json` may turn `max-lines` off. Each entry has a reason, an issue, and an expiry. The count may only fall. `CODEOWNERS` covers `exemptions.json` and `scripts/exemptions-ratchet.baseline.json`. Files already over the cap and not listed are counted in `scripts/check-ratchet.baseline.json` and that count may only fall. | `pnpm lint` runs `scripts/exemptions-ratchet.mjs` and `scripts/lint-ratchet.mjs` |
| `useEffect` is only called from `src/framework/`. The hooks are `useIpcSubscription`, `useDomListener`, and `useCanvasMessage`. | `pnpm lint` runs ESLint `no-restricted-imports` and `no-restricted-syntax` (the message names those hooks) and `scripts/use-effect-ratchet.mjs`. The file count in `scripts/use-effect-ratchet.baseline.json` may only fall. The ESLint counts for those two rules live in `scripts/check-ratchet.baseline.json` and may only fall. |
| Raw `setTimeout`, `requestAnimationFrame`, and `requestIdleCallback` in `src/` are only called from `src/framework/schedule.ts`. The functions are `delay`, `debounce`, `nextFrame`, and `idle`. `electron/` is a host and is outside the scan. | `pnpm lint` runs ESLint `local/no-raw-timer` and `scripts/timer-ratchet.mjs`. The file count in `scripts/timer-ratchet.baseline.json` may only fall. The ESLint count lives in `scripts/check-ratchet.baseline.json` and may only fall. |
| A new plain comment in a diff fails. Allowed: a leading license header (SPDX, Copyright, License, or Licence), `eslint-disable-next-line` with a `--` reason, a described `@ts-expect-error` under `test/`, an ADR pointer `see docs/adr/NNNN`, and `@vitest-environment` `node` or `jsdom`. | `pnpm lint` runs `scripts/no-new-comments.mjs`. |
| Files in `src/` do not import the `electron` package or `electron/`, including a type-only import. | `pnpm deps`, dependency-cruiser rule `src-not-to-electron` |
| Files in `electron/` and `shared/` do not import `src/`. | `pnpm deps`, dependency-cruiser rule `electron-shared-not-to-src` |
| Files in `src/ui` do not import `src/panels`, `src/App.tsx`, or `src/ipc`. | `pnpm deps`, dependency-cruiser rule `ui-not-to-panels-ipc-app` |
| `src/`, `electron/`, and `shared/` have no circular dependency. Known violations live in `scripts/deps-known-violations.json` and that list may only shrink. | `pnpm deps`. A stale baseline entry fails. `depcruise --baseline scripts/deps-known-violations.json` uses shrink-only mode, so that update cannot add a violation. |
| `THIRD_PARTY_NOTICES.md` keeps the Stacki MIT notice, and `LICENSE` points at that notice. | `test/shell/stacki-mit-notice.test.ts` calls `scripts/check-stacki-notice.mjs`. CI job `test` runs that test. |
| `pnpm typecheck` is a hard pass for `tsconfig.shared.json`, `tsconfig.main.json`, `tsconfig.preload.json`, and `tsconfig.morphClient.json`. `tsconfig.tests.json` extends `tsconfig.base.json`. Its diagnostic counts live in `scripts/check-ratchet.baseline.json` and may only fall. The `tsconfig.renderer.json` diagnostic total lives in `scripts/renderer-tsc-ratchet.baseline.json` and may only fall. | `scripts/typecheck.mjs` runs `scripts/renderer-tsc-ratchet.mjs` for the renderer total. |
| The test suite passes on `main` and on a pull request. | CI job `test` in `.github/workflows/test.yml` |
| `pnpm typecheck` runs on `main` and on a pull request. | CI job `typecheck` in `.github/workflows/test.yml` |

CI job `lint` in `.github/workflows/test.yml` runs `pnpm lint` on every pull request and on every push to `main`. CI job `deps` in `.github/workflows/test.yml` runs `pnpm deps` on every pull request and on every push to `main`. Jobs `test` and `typecheck` do not run when every changed file is a `.md` or sits under `docs/`. `pnpm check` runs `pnpm typecheck`, then `pnpm lint`, then `pnpm deps`, then `pnpm test`. `pnpm lint` runs `scripts/exemptions-ratchet.mjs`, then ESLint, then `scripts/ts-nocheck-ratchet.mjs`, then `scripts/use-effect-ratchet.mjs`, then `scripts/timer-ratchet.mjs`, then `scripts/no-new-comments.mjs`. ESLint errors are counted by rule in `scripts/check-ratchet.baseline.json`. A rule with no entry is capped at 0. A count may fall. A count that rises fails the command. The renderer total is one number in `scripts/renderer-tsc-ratchet.baseline.json`. A rise fails `pnpm typecheck`. A fall passes and names the new number.
