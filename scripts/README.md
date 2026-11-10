# scripts/

Build/dev tooling invoked from `package.json` scripts or CI, not part of the
app's runtime.

## Files

- [dev-electron.mjs](./dev-electron.mjs) — the dev supervisor `npm run dev`
  launches Electron under. `npm run dev` runs Vite and Electron together via
  `concurrently -k`, which would kill Vite the moment Electron exits — so
  "Reload All Code" can't just be `app.relaunch()`. Instead Electron exits
  with `RELAUNCH_CODE` (42, kept in sync with `electron/main.ts`) and this
  script — the long-lived process concurrently actually watches — respawns
  it, leaving Vite untouched. It also owns two watchers that must finish
  their first pass before Electron starts: `tsc -b --watch` on
  `tsconfig.main.json`/`tsconfig.morphClient.json` (main and morph client
  emit into `dist/electron/`), and `vite build --config
  vite.preload.config.mjs --watch` (bundles `electron/preload.ts` +
  the `electron/canvas/` engine into a single sandboxed `dist/electron/preload.js`).
  Preload is not tsc-emitted — a sandboxed Electron 44 preload cannot
  `require()` relative local files. The watchers are incremental and never
  restart Electron on their own.
- [typecheck.mjs](./typecheck.mjs) (`pnpm typecheck`) — runs `tsc -p
  tsconfig.json` today; the moment `tsconfig.json` gains a top-level
  `references` array (from a planned split into per-area project-reference
  programs), it switches itself to `tsc -b` automatically — no edit needed
  here when that happens.
- [ts-nocheck-ratchet.mjs](./ts-nocheck-ratchet.mjs) (`pnpm lint`, second
  half) — the real gate behind the JS-to-TS conversion (#291/#290).
  `eslint.config.js` deliberately leaves `@ts-nocheck` out of
  `ban-ts-comment` (see [../eslint-rules/README.md](../eslint-rules/README.md));
  this script counts current `@ts-nocheck` suppressions under `src/`,
  `shared/`, `electron/` against the locked baseline in
  **ts-nocheck-ratchet.baseline.json** and fails only on a regression (a
  *new* suppression, or more than the baseline allows). As a ticket removes a
  suppression, lower `maxCount` in that JSON file to lock the improvement in
  — the script itself tells you the new count to use when you run it.
- **ts-nocheck-ratchet.baseline.json** — the locked count (`maxCount`, `0` as
  of writing) consumed by the ratchet script above. Not a script itself, but
  lives here because it's the ratchet's only state.
- [refactor-census.mjs](./refactor-census.mjs) (`pnpm census:refactor`) — static snapshot for the editor-hubs refactor (phases A–F). Writes `docs/arch/refactor/baseline/<sha>.json` and `<sha>.html`, updates `latest.json`, keeps the pinned before page at `index.html` (`c758788.json`), and writes `compare.html` against that pin. Report, not a gate. Judge hub size and compositor wiring, not installer size or total LOC.
- [roundtrip-report.js](./roundtrip-report.js) (`pnpm roundtrip:report`) — a
  human-readable view of where `electron/astroParser.ts`'s parse/serialize
  round-trip stands against the checked-in corpus (`test/corpus`,
  `test/expectations.json`) or any Astro project passed as an argument. This
  is a report, not a gate — `npm test` is the actual gate; this just answers
  "what's left to fix" rather than "did anything regress."
- [tokens-docs.mjs](./tokens-docs.mjs) (`pnpm tokens:docs`) — generates
  `docs/theme-api/*.md` from `src/tokens/components/*.css`. Deterministic —
  re-running on unchanged CSS produces identical output — so a diff here
  means the token set actually changed, not that the generator drifted.
- [props-gate-proto.mjs](./props-gate-proto.mjs) (`pnpm props-gate:proto`) —
  opens the throwaway #385 props-gate prototype (`props-gate.html`). Reuses an
  already-running Vite on :5173 when present; otherwise starts `vite --open`.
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

## Gotcha

If the terminal dock stops starting only in a packaged build (works fine
under `npm run dev`), suspect the node-pty exec bit first — check that
afterPack.js actually ran and look for its console line in the build log.
