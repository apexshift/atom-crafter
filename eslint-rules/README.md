# eslint-rules/

Custom ESLint rules for this repo, wired into `eslint.config.js` under the
`local` plugin namespace. Part of the JS-to-TS conversion effort (#291):
`typescript-eslint`'s stock rules cover syntax, but not this codebase's own
conversion-quality bar.

## Files

- [no-unvalidated-assertion.js](./no-unvalidated-assertion.js)
  (`local/no-unvalidated-assertion`, error) — flags a bare type assertion
  (`x as Foo` / `<Foo>x`) written on a value that hasn't just been narrowed in
  scope. It's a heuristic, not a soundness proof: it recognizes the guard
  shapes this codebase actually uses —
  `typeof`/`instanceof`/`Array.isArray`/custom `isFoo()`-or-`*Guard()` calls,
  nullish checks, and their early-return form (`if (!guard) return;` followed
  by an assertion that relies on it) — and lets a cast through when one of
  those covers the same base expression. OR-compound guards are deliberately
  skipped (De Morgan's makes a safe per-clause claim unsound without more
  bookkeeping than the heuristic is worth) and are always flagged. If a cast
  needs cleverer reasoning than that to justify, the fix is a real type or an
  explicit guard, not a smarter rule.

## Why this exists as a separate file from eslint.config.js

`eslint.config.js` deliberately does **not** enable
`@typescript-eslint/ban-ts-comment`'s `ts-nocheck` check — five pre-existing
`@ts-nocheck` suppressions (extracted from `PropsPanel.jsx`'s prop panels)
would fail it outright. `@ts-nocheck` is instead policed by a counting
ratchet, [../scripts/ts-nocheck-ratchet.mjs](../scripts/ts-nocheck-ratchet.mjs),
which fails only on a *regression* against the locked baseline in
`scripts/ts-nocheck-ratchet.baseline.json`. `pnpm lint` runs
`scripts/lint-ratchet.mjs` (ESLint, including this directory's rule, with
errors counted by rule against `scripts/check-ratchet.baseline.json`) and
then the `@ts-nocheck` ratchet, then `scripts/use-effect-ratchet.mjs` (files under `electron-renderer/` outside `electron-renderer/framework/` that call `useEffect`, `useLayoutEffect`, or `useInsertionEffect`), then `scripts/timer-ratchet.mjs`, then `scripts/fs-write-ratchet.mjs` (files under `electron-main/` outside `electron-main/documents/` that call a direct fs write), then `scripts/engine-purity.mjs` (a file under `engine/` that imports `node:`, `electron`, `react`, or `react-dom`, or that uses `await`, `setTimeout`, `requestAnimationFrame`, or `requestIdleCallback`), then `scripts/no-new-comments.mjs` (a new plain comment in a diff). Rules stay at error severity. A count may
fall. A count that rises fails the command.

## Gotcha

This config has no `parserOptions.project`/`projectService` and enables no
type-aware rule on purpose — it has to stay fast and independent of the type
checker, so `pnpm lint` and `pnpm typecheck` remain two separately useful
gates instead of one slow one wearing two names. Don't add a type-aware rule
here without revisiting that tradeoff.
