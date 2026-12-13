# scripts/

Build/dev tooling invoked from `package.json` scripts or CI, not part of the
app's runtime.

## Files

- [dev-electron.mjs](./dev-electron.mjs) — the dev supervisor `npm run dev`
  launches Electron under. `npm run dev` runs Vite and Electron together via
  `concurrently -k`, which would kill Vite the moment Electron exits — so
  "Reload All Code" can't just be `app.relaunch()`. Instead Electron exits
  with `RELAUNCH_CODE` (42, kept in sync with `electron-main/app/main.ts`) and this
  script — the long-lived process concurrently actually watches — respawns
  it, leaving Vite untouched. It also owns two watchers that must finish
  their first pass before Electron starts: `tsc -b --watch` on
  `tsconfig.main.json`/`tsconfig.morphClient.json` (main and morph client
  emit into `dist/electron-main/`), and `vite build --config
  vite.preload.config.mjs --watch` (bundles `electron-main/preload.ts` +
  the `frame/` engine into a single sandboxed `dist/electron-main/preload.js`).
  Preload is not tsc-emitted — a sandboxed Electron 44 preload cannot
  `require()` relative local files. The watchers are incremental and never
  restart Electron on their own.
- [typecheck.mjs](./typecheck.mjs) (`pnpm typecheck`) runs `tsc -b` on
  `tsconfig.shared.json`, `tsconfig.engine.json`, `tsconfig.main.json`,
  `tsconfig.preload.json`, and `tsconfig.morphClient.json`, then
  `tsc -p tsconfig.frame.json`, then `tsc -p tsconfig.tests.json`. shared,
  engine, main, preload, morph, and frame extend `tsconfig.base.json` and are
  a hard gate. frame runs on its own because `tsc` rejects an empty program.
  While `frame/` has no `.ts` or `.tsx` file, a run whose only error is
  `TS18003` passes. Any other error fails, and `TS18003` fails once `frame/`
  has a source file.
  `tsconfig.tests.json` extends the base too. Its `error TS` diagnostics
  are counted by code in
  [check-ratchet.baseline.json](./check-ratchet.baseline.json). The command
  fails only when a count rises. On 1 Dec 2026 a fresh check reported 2006
  `error TS` headers. `tsconfig.renderer.json` extends the base
  too. Its diagnostic total is counted by
  [renderer-tsc-ratchet.mjs](./renderer-tsc-ratchet.mjs) against
  [renderer-tsc-ratchet.baseline.json](./renderer-tsc-ratchet.baseline.json).
  The total may only fall. On 28 Nov 2026 a fresh check reported 1060
  `error TS` headers.
- [renderer-tsc-ratchet.mjs](./renderer-tsc-ratchet.mjs) (`pnpm typecheck`,
  after the test ratchet) runs `tsc -p tsconfig.renderer.json` and counts
  `error TS` headers against
  **renderer-tsc-ratchet.baseline.json**. A rise fails the command. A fall
  passes and names the new `maxCount`. A parse error stops the checker, so a
  fallen count is accepted only when `getSyntacticDiagnostics()` is empty.
  The tsc invocation writes `.cache/renderer.tsbuildinfo` so CI can restore
  it after install.
- **renderer-tsc-ratchet.baseline.json** — the locked renderer diagnostic
  total (`maxCount`). Lower it when the script says the count fell. Raise it
  only with a reason.
- [exemptions-ratchet.mjs](./exemptions-ratchet.mjs) (`pnpm lint`, first) reads
  [../exemptions.json](../exemptions.json). Each entry names a file, a rule,
  a reason, an issue, and an expiry. The script fails when an entry lacks a
  reason, the expiry is in the past, or the count is above
  **exemptions-ratchet.baseline.json**. A fall passes and names the new
  `maxCount`. `eslint.config.js` reads the same file to turn `max-lines` off.
  `.github/CODEOWNERS` covers the ledger and the baseline.
- [lint-ratchet.mjs](./lint-ratchet.mjs) (`pnpm lint`, second) runs
  ESLint and counts errors by rule against the same baseline. Rules stay at
  error severity. A rule with no entry is capped at 0. The script fails when
  a count rises, and it names the new number when a count falls.
- [count-ratchet.mjs](./count-ratchet.mjs) — the compare shared by the lint
  and test-typecheck ratchets. Not invoked from `package.json` itself.
- **check-ratchet.baseline.json** — the locked per-category counts. Lower a
  number when the script says the count fell. Raise one only with a reason.
- [ts-nocheck-ratchet.mjs](./ts-nocheck-ratchet.mjs) (`pnpm lint`, third) — the real gate behind the JS-to-TS conversion (#291/#290).
  `eslint.config.js` deliberately leaves `@ts-nocheck` out of
  `ban-ts-comment` (see [../eslint-rules/README.md](../eslint-rules/README.md));
  this script counts current `@ts-nocheck` suppressions under `src/`,
  `shared/`, `electron-main/` against the locked baseline in
  **ts-nocheck-ratchet.baseline.json** and fails only on a regression (a
  *new* suppression, or more than the baseline allows). As a ticket removes a
  suppression, lower `maxCount` in that JSON file to lock the improvement in
  — the script itself tells you the new count to use when you run it.
- **ts-nocheck-ratchet.baseline.json** — the locked count (`maxCount`, `0` as
  of writing) consumed by the ratchet script above. Not a script itself, but
  lives here because it's the ratchet's only state.
- [use-effect-ratchet.mjs](./use-effect-ratchet.mjs) (`pnpm lint`, fourth) counts
  `electron-renderer/` files outside `electron-renderer/framework/` that call `useEffect`,
  `useLayoutEffect`, or `useInsertionEffect`, the `BANNED_EFFECT_HOOKS` in
  [use-effect-hooks.mjs](./use-effect-hooks.mjs). The count is
  real call expressions, so a comment or a string does not count, and a call
  after a template literal still does. `electron-renderer/framework/` is the only place a
  call is allowed. The message names the nine hooks in
  [use-effect-hooks.mjs](./use-effect-hooks.mjs). It has no baseline. One
  file outside `electron-renderer/framework/` fails and is named. The same ban
  is an ESLint error (`no-restricted-imports` and `no-restricted-syntax`) with
  no entry in **check-ratchet.baseline.json**, so its cap is 0.
- [effect-classifier.mjs](./effect-classifier.mjs) (run by hand) prints one
  line per effect call that the check finds, and one per `useExternalSync`
  call: `file:line`, the hook, a likely intent bucket, the suggested hook,
  and the deps. It ends with a count per bucket. The bucket is the first
  match in an ordered rule table, or `unclassified`. For a `useExternalSync`
  call the suggestion is a narrower framework hook, or `delete` for a state
  copy, and it appears only when the call matches one rule, constructs
  nothing but an observer, and passes that rule's `fits` check. Otherwise
  it prints `-`.
- [fs-write-ratchet.mjs](./fs-write-ratchet.mjs) (`pnpm lint`, after the
  timer ratchet) counts `electron-main/` files outside `electron-main/documents/` that call
  `writeFile`, `writeFileSync`, `rename`, `renameSync`, `unlink`,
  `unlinkSync`, `rm`, or `rmSync`. The count is real call expressions, so a
  comment or a string does not count. `electron-main/documents/` is the only place a call
  is allowed. The message names `projectFs.write`. The locked file count is
  **fs-write-ratchet.baseline.json**. A rise fails. A fall passes and names
  the new `maxCount`. The same ban is an ESLint error
  (`local/no-direct-fs-write`) whose count lives in
  **check-ratchet.baseline.json**.
- **fs-write-ratchet.baseline.json** — the locked file count (`maxCount`).
  Lower it when the script says the count fell. Raise it only with a reason.
- [ipc-handle-ratchet.mjs](./ipc-handle-ratchet.mjs) (`pnpm lint`, after the
  fs-write ratchet) counts `ipcMain.handle` calls under `electron-main/` outside
  `electron-main/ipcHandle.ts`. The count is real call expressions, not files, so
  a comment or a string does not count. The message names
  `handle(channel, parse, fn)`. The locked call count is
  **ipc-handle-ratchet.baseline.json**. A rise fails. A fall passes and names
  the new `maxCount`.
- **ipc-handle-ratchet.baseline.json** — the locked call count (`maxCount`).
  It is 0, so every `ipcMain.handle` outside `electron-main/ipcHandle.ts` fails.
  Do not raise it.
- [engine-purity.mjs](./engine-purity.mjs) (`pnpm lint`, after the ipc-handle
  ratchet) fails when a file under `engine/` imports `node:`, `electron`,
  `react`, or `react-dom`, or when it uses `await`, `setTimeout`,
  `requestAnimationFrame`, or `requestIdleCallback`. The count is the
  syntax tree, so a comment or a string does not count. Any hit fails.
  `engine/` has no allow-list.
- [no-new-comments.mjs](./no-new-comments.mjs) (`pnpm lint`) fails when a
  diff adds a plain comment in a scanned source file. A leading license
  header, an `eslint-disable-next-line` with a `--` reason, a described
  `@ts-expect-error` under `test/`, an ADR pointer `see docs/adr/NNNN`, and
  a `@vitest-environment` pragma are allowed.
- [rewrite-engine-imports.mts](./rewrite-engine-imports.mts) — points callers
  of the moved parse, print, format, markdown, and css declaration functions
  at `engine/`, then deletes a shim that only re-exported them. Rerun with
  `node --experimental-strip-types scripts/rewrite-engine-imports.mts`.
- [roundtrip-report.js](./roundtrip-report.js) (`pnpm roundtrip:report`) — a
  human-readable view of where the parse/serialize
  round-trip stands against the checked-in corpus (`test/corpus`,
  `test/expectations.json`) or any Astro project passed as an argument. This
  is a report, not a gate — `npm test` is the actual gate; this just answers
  "what's left to fix" rather than "did anything regress."
- [tokens-docs.mjs](./tokens-docs.mjs) (`pnpm tokens:docs`) — generates
  `docs/theme-api/*.md` from `electron-renderer/primitives/tokens/components/*.css`. Deterministic —
  re-running on unchanged CSS produces identical output — so a diff here
  means the token set actually changed, not that the generator drifted.
- [fix-node-pty-permissions.js](./fix-node-pty-permissions.js) (`postinstall`)
  — `node-pty`'s prebuilt `spawn-helper` ships without the execute bit (npm
  extracts it as `0644`), which makes every `pty.spawn` throw
  `posix_spawnp failed.` and the embedded terminal never start. This restores
  the exec bit after install. Darwin-only concern today (Linux compiles from
  source via node-gyp and gets an executable helper for free; Windows uses
  ConPTY, no helper at all).
- [afterPack.js](./afterPack.js) — electron-builder's `afterPack` hook,
  calling the same fix from fix-node-pty-permissions.js again against the
  *packaged* app, since the exec bit can be lost a second time while
  electron-builder copies files into the bundle.
- [close-ticket.mjs](./close-ticket.mjs) (`pnpm close-ticket <issue>
  <pull-request>`) closes an issue only when the pull request merged into
  `main` and its merge commit is on `origin/main`. Otherwise it leaves the
  issue open, prints the reason, and exits 1.

## Gotcha

If the terminal dock stops starting only in a packaged build (works fine
under `npm run dev`), suspect the node-pty exec bit first — check that
afterPack.js actually ran and look for its console line in the build log.
