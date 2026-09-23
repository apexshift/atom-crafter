# Research: loadPreload `document` getter failures

Ticket: [#70](https://github.com/apexshift/atom-crafter/issues/70) (part of map [#69](https://github.com/apexshift/atom-crafter/issues/69))  
Branch: `research/loadpreload-document-getter`  
Date: 2026-09-09

## Question

Why do canvas/DOM historical tests fail with

`TypeError: Cannot set property document of [object Window] which has only a getter`

from `test/loadPreload.ts` — which files share the failure mode, what changed in the jsdom/vitest/preload harness, and what fix restores them without rewriting the behaviors under test?

## Root cause

The failure is a **test-harness × Vitest 5 jsdom global wrapper** clash, not a regression in canvas/preload product behavior.

### What throws

`loadPreload` rebinds Node globals so `electron/preload.js` (CommonJS `require`) sees the target `Window`’s DOM:

```59:65:test/loadPreload.ts
  const g = globalThis as any;
  const prev = {
    window: g.window,
    document: g.document,
  };
  g.window = win;
  g.document = win.document;
```

Under Vitest’s `environment: 'jsdom'` (`vite.config.mjs` lines 29–34), `globalThis.document` is **not** a plain data property. Vitest’s `populateGlobal` installs a configurable accessor that:

1. reads from the underlying jsdom `Window`, and  
2. on set, writes through with `win[key] = v`.

Installed Vitest 5.0.0 (`node_modules/.../vitest/dist/chunks/index.1_nbEjJY.js`, `populateGlobal`, ~1092–1104):

```js
Object.defineProperty(global, key, {
  get() { /* … return win[key] */ },
  set(v) {
    overrideObject.set(key, v);
    // propagate changes to underlying window implementation…
    win[key] = v;
  },
  configurable: true
});
```

jsdom’s `Window.document` is **getter-only** and marked `[LegacyUnforgeable]` / `configurable: false` (installed jsdom 30.0.1 `lib/jsdom/browser/Window.js` ~377–379 and ~484–486):

```js
get document() {
  return window._document;
},
// …
document: { configurable: false },
```

So `g.document = win.document` always ends in `underlyingWindow.document = …`, which throws exactly:

`TypeError: Cannot set property document of [object Window] which has only a getter`

Reproduced locally with `pnpm exec vitest run test/comment-region.test.ts` — stack points at `test/loadPreload.ts:65`.

Plain Node + `new JSDOM()` (no Vitest wrapper) does **not** throw on `globalThis.document = …` because `globalThis !== dom.window`. The failure is specific to Vitest’s populated global.

Vitest 5 documents this write-through as a migration change:  
[DOM Environment Global Assignments Now Update the Underlying Window](https://vitest.dev/guide/migration.html#dom-environment-global-assignments-now-update-the-underlying-window) (from [vitest#10373](https://github.com/vitest-dev/vitest/pull/10373), `fix!:`).

### What did *not* change in the harness source

`test/loadPreload.ts` was introduced in `03ed9d1` (“Run canvas tests on Vitest jsdom instead of a private JSDOM”) and is **byte-identical** on that assignment path today — no later commit edited the `g.document =` lines. The harness always assumed `globalThis.document` was assignable.

### What *did* change: package bump

`c5455f4` (“chore: updated all base packages”) moved the test stack:

| package | before (`c5455f4^`) | after (`c5455f4` / current) |
|---------|---------------------|-------------------------------|
| vitest  | `^4.1.11`           | `^5.0.0` (lock: 5.0.0)        |
| jsdom   | `^29.1.1`           | `^30.0.1` (lock: 30.0.1)      |
| vite    | `^6.0.3`            | `^8.2.2`                      |

Config still uses Vitest jsdom (`vite.config.mjs` `test.environment: 'jsdom'`, `setupFiles: ['./test/setup.ts']`). `test/setup.ts` does not touch `document`.

The proximate break is Vitest 5’s populateGlobal setter write-through onto jsdom’s unforgeable `document`. jsdom’s getter-only `document` is longstanding; Vitest 4’s wrapper did not force that assignment path the same way.

## Affected files (shared failure mode)

Every consumer of `loadPreload(...)` hits line 65 before preload runs. Confirmed with one Vitest run of the known set — all 11 files fail at `test/loadPreload.ts:65` with the same `TypeError`:

| File | Call site | Notes |
|------|-----------|--------|
| `test/comment-region.test.ts` | `loadPreload(window)` ~57 | one of two tests; other test does not load preload |
| `test/node-states.test.ts` | `loadPreload(window)` ~33 | |
| `test/outlines.test.ts` | `loadPreload(window)` ~181 | |
| `test/slot-markers.test.ts` | `loadPreload(window)` ~107 | |
| `test/hover-cost.test.ts` | `loadPreload(window)` ~25 | suite-level fail |
| `test/hover-within.test.ts` | `loadPreload(window)` ~43 | suite-level fail |
| `test/instance-root.test.ts` | `loadPreload(window)` ~57 | suite-level fail |
| `test/moving-page.test.ts` | `loadPreload(window)` ~56 | suite-level fail |
| `test/opened-click.test.ts` | `loadPreload(window)` ~38 | suite-level fail |
| `test/opened-class.test.ts` | `loadPreload(window)` ~62; also `loadPreload(iframeWin)` ~141 | suite fails on first call; iframe path also needs a safe retarget |
| `test/press-does-not-scroll.test.ts` | `loadPreload(window)` ~32; `loadPreload(iframeWin)` ~53 | same |

Import grep: these are the only production test files importing `./loadPreload.ts` (aside from the helper itself).

Most calls pass the environment `window` — retargeting `document` is a **no-op intent** that still throws because the Vitest setter always writes through.  
`opened-class` and `press-does-not-scroll` also load preload against `iframeWindow(...)` and call `restore()`; that path still needs a working global retarget for the iframe document.

## Recommended smallest fix

**Change only `test/loadPreload.ts`.** Do not rewrite the canvas tests or `electron/preload.js`.

Match the pattern already used for `location` / `navigator` in the same function (lines 66–67): install via `Object.defineProperty` instead of `[[Set]]`, and restore descriptors on `restore()`.

Concrete shape:

1. **Skip** rebinding `document` when `win.document` is already the current global document (covers every `loadPreload(window)` caller — the majority).
2. When retargeting is required (iframe `contentWindow`):  
   - save `Object.getOwnPropertyDescriptor(g, 'document')` (Vitest’s accessor),  
   - `Object.defineProperty(g, 'document', { configurable: true, enumerable: true, value: win.document })` (or a get-only wrapper that returns `win.document` **without** assigning onto the jsdom Window),  
   - in `restore()`, put the saved descriptor back with `defineProperty` (Vitest’s own migration note: restore descriptors with `defineProperty`, not assignment — same migration page as above).
3. Keep `g.window = win` as-is if it continues to work (`window` is in populateGlobal’s `skipKeys` and is installed as a data property `global.window = global`). Prefer the same defineProperty/restore discipline if window assignment ever fails similarly.
4. Leave `iframeWindow`, `stubRects`, `designHash`, and all historical test bodies untouched.

A local probe of that strategy (skip when same; `defineProperty` when retargeting iframe; restore descriptors) loaded preload for both the environment window and an iframe without the TypeError.

### Acceptable non-fixes (worse)

- Pinning vitest@4 / jsdom@29 alone: papers over the harness assumption; blocks the intentional package bump in `c5455f4`.
- Returning to private `new JSDOM()` per test: undoes `03ed9d1` deliberately.
- Rewriting each canvas test to avoid `loadPreload`: out of scope and duplicates harness logic.

## What NOT to rewrite

- **Do not** change assertions or scenarios in the eleven historical canvas/DOM tests listed above — they still describe the right preload behaviors (click paths, hover cost, outlines, slot markers, opened instance, press-vs-scroll, etc.).
- **Do not** change `electron/preload.js` or canvas production code for this ticket; the product code is not what throws.
- **Do not** broaden into happy-dom migration, custom Vitest environments, or dropping `require(PRELOAD)` unless a later ticket proves defineProperty retargeting insufficient.

## Verification plan (for the implement session)

After the harness-only fix:

```bash
pnpm exec vitest run \
  test/comment-region.test.ts test/node-states.test.ts test/outlines.test.ts \
  test/slot-markers.test.ts test/hover-cost.test.ts test/hover-within.test.ts \
  test/instance-root.test.ts test/moving-page.test.ts test/opened-class.test.ts \
  test/opened-click.test.ts test/press-does-not-scroll.test.ts
```

Expect the TypeError at `loadPreload.ts:65` gone. Any remaining failures are separate behavioral/jsdom-layout issues, not this getter bug.

## Citations (primary)

| Claim | Source |
|-------|--------|
| Throw site `g.document = win.document` | `test/loadPreload.ts:64–65`, `restore` at `:90–93` |
| Vitest jsdom env config | `vite.config.mjs:29–34` |
| Package bump vitest 4→5, jsdom 29→30 | `git show c5455f4 -- package.json`; lock `pnpm-lock.yaml` resolves vitest@5.0.0, jsdom@30.0.1 |
| Harness introduced, assignment present from day one | `git show 03ed9d1 -- test/loadPreload.ts` |
| Vitest populateGlobal write-through setter | installed `vitest@5.0.0` `dist/chunks/index.1_nbEjJY.js` `populateGlobal` ~1092–1104; migration https://vitest.dev/guide/migration.html#dom-environment-global-assignments-now-update-the-underlying-window ; PR https://github.com/vitest-dev/vitest/pull/10373 |
| jsdom `document` getter-only / unforgeable | installed `jsdom@30.0.1` `lib/jsdom/browser/Window.js` ~377–379, ~484–486 |
| Live failure on all listed files at line 65 | `pnpm exec vitest run` of the eleven paths on this branch |
| Consumers of `loadPreload` | repo grep `loadPreload(` under `test/` |
