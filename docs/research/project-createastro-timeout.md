# Research: `project:createAstro` test timeout (issue #71)

Part of map [#69](https://github.com/apexshift/atom-crafter/issues/69). Branch: `research/project-createastro-timeout`.

## Question

Why does `test/project.test.ts` — `project:createAstro runs with identity null, streams create:log, and never touches projectRoot()` — time out at 5000ms? Is it a real regression in the Project capability, a flaky spawn/network assumption, or a test harness issue — and what is the smallest fix that makes the assertion reliable?

## Classification

**Test harness issue** (environment-sensitive), not a Project capability regression and not a real `npm create astro` / network flake.

The create/install seam under test is fine: `spawn` is stubbed, `create:log` is sent before spawn completes, and identity/`projectRoot()` are not consulted. The hang budget is spent in a **real** interactive login-shell PATH probe that the harness deliberately leaves live.

## Evidence

### What the test asserts

[`test/project.test.ts`](../../test/project.test.ts) lines 124–141:

1. Register Project with `projectRoot` that throws.
2. Invoke `project:createAstro` with `{ dir, install: false }`.
3. Assert one spawn, `create:log` was sent, then fake-child `exit 0` after writing `package.json`.
4. Promise resolves `{ ok: true, installed: false }`.

Vitest’s default `testTimeout` is **5000ms** (no override in `vite.config.mjs` / this file).

### What `createAstro` does before spawn

[`electron/project.js`](../../electron/project.js) lines 531–560 — inside `withCreateGuard`, **before** `spawn`:

```js
ensureToolPath(); // npm is a Node shim — same PATH problem as astro
// ...
send('create:log', `> npm ${args.join(' ')}\n\n`);
proc = spawn(/* npm create astro@latest ... */);
```

`ensureToolPath` comes from [`electron/run.js`](../../electron/run.js) (required at project.js:20). First call (non-Windows) runs `shellPathDirs()`:

```js
execFileSync(shell, ['-ilc', 'printf "__AVB__%s__AVB__" "$PATH"'], {
  timeout: 5000,
  // ...
});
```

That is a real interactive login shell (`zsh -ilc` here). Its own kill budget is **5000ms** — the same as Vitest’s default test timeout. On success it is memoized (`toolPathReady`); the first create/install path in this file pays the full cost.

### What the harness stubs — and what it does not

[`test/project.test.ts`](../../test/project.test.ts) lines 47–55:

```ts
// Real fs/execFile stay real (run.js's PATH probe needs them); only the
// direct spawn this module makes for create/install is faked.
if (id === 'child_process') return { ...realChildProcess, spawn: fakeSpawn };
```

So:

| Call | Stubbed? | Effect in this test |
|------|----------|---------------------|
| `spawn` (npm create) | Yes (`fakeSpawn`) | Child driven by hand; no network |
| `execFileSync` in `ensureToolPath` | **No** (intentional per comment) | Real `SHELL -ilc` on every cold `ensureToolPath` |

The createAstro test is the **first** case in this file that reaches `ensureToolPath` (earlier tests never spawn create/install). Later tests in the same process are free because of memoization.

### Measurements (this worktree, 2026-09-09)

| Step | Duration |
|------|----------|
| Standalone `zsh -ilc` PATH probe | ~2659–2678 ms |
| `ensureToolPath()` first call | ~2678 ms |
| `ensureToolPath()` second call | 0 ms |
| Full `test/project.test.ts` (12 tests) | ~2970 ms wall; createAstro alone ~2951 ms |
| createAstro alone under default 5s timeout | **pass** (~2576–2834 ms) |
| Same test with `--testTimeout=2000` | **fail**: `Test timed out in 2000ms` at the test declaration (line 124) |

Reproduction command:

```bash
pnpm exec vitest run test/project.test.ts \
  -t "project:createAstro runs with identity null" \
  --testTimeout=2000
```

When the login shell is slower than ~5s (heavy `.zshrc`, nvm/fnm cold start, network home, CI image), or when Vitest’s remaining budget is already eroded, the default 5000ms timeout fires **during** the sync `ensureToolPath()` nested under the handler call — before the fake spawn/`exit` assertions matter. That matches the reported failure mode.

### Not the cause

- **Project capability regression (#48 / #50):** `createAstro` still runs with identity null, streams `create:log`, never reads `projectRoot()`, and tracks spawn on the capability. Behavior matches the extract tickets’ acceptance (“still uses host `ensureToolPath`” is production intent, not a requirement that unit tests run the real probe).
- **Real `npm create` / network:** `spawn` is faked; a hung registry would not explain a timeout that disappears when the shell probe is under budget and that scales with `--testTimeout`.
- **`projectRoot()` throw:** would fail fast with an assertion error, not a 5s timeout.
- **Unresolving fake child:** would hang the `await expect(promise)`, but only after spawn; the observed ~3s cost is almost entirely pre-spawn PATH repair.

## Smallest fix (do not implement on this research branch)

**Stub `ensureToolPath` when loading Project in the test harness**, the same way `spawn` is already stubbed. The test’s contract is create/install concurrency + identity + log streaming, not Dock PATH repair.

Concrete shape (edit only `test/project.test.ts` require mock, before `require('../electron/project.js')`):

```ts
Module.prototype.require = function (id: string) {
  if (id === 'electron') return electronStub;
  if (id === 'child_process') return { ...realChildProcess, spawn: fakeSpawn };
  // create/install seam tests must not pay for a real interactive login shell
  // (run.js ensureToolPath → zsh -ilc, up to 5s — equals vitest's default timeout).
  if (id === './run') {
    const real = realRequire.apply(this, arguments as any);
    return { ...real, ensureToolPath() {} };
  }
  return realRequire.apply(this, arguments as any);
};
```

Why this is the smallest *reliable* fix:

1. One mock branch; no production change.
2. Removes the only unbounded/environment-coupled work from the assertion path.
3. Aligns the harness with the file’s stated goal (“children are driven by hand rather than by a real npm”) — PATH probing is the same class of host I/O.
4. `project.js` closes over `ensureToolPath` at load time (`const { ensureToolPath } = require('./run')`), so the stub must be in place **before** that require (a post-load `vi.spyOn` on `run` exports would miss the binding).

### Rejected / weaker alternatives

| Fix | Why weaker |
|-----|------------|
| Bump this test’s timeout to 15s | Still coupled to shell rc latency; fails if the probe hits its own 5s kill then more work remains; papers over the harness hole |
| `beforeAll(() => ensureToolPath())` | Moves the cost; still flakes when the probe is slow; does not isolate the seam |
| Change `run.js` probe timeout / skip under `NODE_ENV=test` | Production/test coupling; larger than a local harness stub |
| Pretend spawn mock is broken | Contradicted by green runs and by `spawnCalls.length === 1` when under budget |

## Citations (primary)

| Path | Lines / note |
|------|----------------|
| `test/project.test.ts` | 1–6 (intent), 47–55 (spawn stub, leave execFile real), 124–141 (failing test) |
| `electron/project.js` | 20 (`require('./run')`), 531–560 (`ensureToolPath` then spawn/`create:log`) |
| `electron/run.js` | 16–41 (`shellPathDirs` / `execFileSync` 5s), 107–126 (`ensureToolPath` memoized) |
| `f8398c0` | Extract Project on disk (closes #48) — introduced this test + `ensureToolPath` on create |
| `6d333d3` | Extract scan/cms/src/component (closes #50) — extended same module/tests; did not change the harness hole |

## Answer (gist)

The timeout is a **test harness** gap: `project:createAstro` synchronously calls `ensureToolPath()`, which runs a real `SHELL -ilc` PATH probe (up to 5s) while Vitest’s default test timeout is also 5s. `spawn` is mocked; the probe is not. Stub `ensureToolPath` in the existing `Module.prototype.require` mock before loading `electron/project.js`.
