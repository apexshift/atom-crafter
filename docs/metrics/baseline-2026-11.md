# Baseline, November 2026

Later snapshots for the weekly monitor are defined in [Weekly monitor](weekly-monitor.md).

These are the numbers for issue 967. A later claim compares against this file. The raw snapshot is [baseline-2026-11.json](baseline-2026-11.json). That file combines three runs. Each section names its own clock time.

Regenerate the machine-readable snapshot with `node scripts/metrics/collect.mjs`. Counts alone, run twice, with `node scripts/metrics/collect.mjs --counts-only`.

The git sha in the snapshot is `67c6d000c2f4d7e6e20ed8aeaa8eb063bed236ab`. The tree was dirty with this collector. The collector is under `scripts/`, which is outside the count roots, so it does not change the counts.

The machine was a Mac, 8 cores, Node v26.13.0. `pnpm dev` was running the whole time.

## Counts

Recounted at 2026-11-28T00:56:24Z. A second `--counts-only` run matched, apart from `collectedAt`. Load average was 3.42.

Roots are `src`, `electron`, and `shared`. Extensions are `.ts`, `.tsx`, `.js`, `.mjs`, `.jsx`, and `.cjs`. `node_modules`, `dist`, and `release` are skipped.

| Count | Value |
| --- | ---: |
| `useEffect` calls | 376 |
| `setTimeout` calls | 92 |
| `setInterval` calls | 6 |
| `setImmediate` calls | 0 |
| timers (`setTimeout` + `setInterval` + `setImmediate`) | 98 |
| `writeFileSync` calls | 59 |
| `eslint-disable` comments | 211 |
| `@ts-nocheck` files | 0 |
| comment lines | 18382 |

A call is a call expression whose callee is that name, or a property access with that name (`fs.writeFileSync(...)`). An import specifier is not a call. A comment line is a source line that contains a comment. One `eslint-disable` comment is one exemption, however many rules it names. `@ts-nocheck` files use `findTsNocheckFiles` from `scripts/ts-nocheck-ratchet.mjs`, and the ratchet baseline is already 0.

The TypeScript scanner is the wrong counter. It stops at the first template literal, so later calls in that file disappear. On this tree that undercount was 208 `useEffect` calls against the parser's 376. A text search for `useEffect(` finds 377. The extra hit is a comment in `electron-renderer/page/usePageStore.ts` at the line that says `useEffect([project?.path])`. The unit test `counts a call that follows a template literal` fails if the scanner bug comes back.

## CI wall time

Fetched at 2026-11-28T00:40:28Z from the last 100 `test.yml` runs, and fetched again at 00:59:46Z with the same summary. Two cancelled runs are excluded. 98 completed runs remain. Wall time is `updatedAt` minus `startedAt`, so queue time before `startedAt` is not in the number.

| | Seconds |
| --- | ---: |
| median | 138 |
| p90 | 152 |
| min | 108 |
| max | 185 |

In the four newest successful runs, the slowest job was `test (1)`, from 120 seconds to 139 seconds. `build-types` finished in 19 to 29 seconds. The wall clock is that slowest test shard. This sample did not profile inside the shard.

## Vitest shards

Collected at 2026-11-28T00:59:46Z. Load average was 6.46. Four shards, run one after another. Every shard exited with a JSON report and `failed` 0.

| Shard | Duration | Files | Tests | jsdom files | jsdom share |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1/4 | 20848 ms | 85 | 1005 | 52 | 0.612 |
| 2/4 | 17458 ms | 85 | 981 | 47 | 0.553 |
| 3/4 | 19838 ms | 85 | 998 | 50 | 0.588 |
| 4/4 | 20323 ms | 85 | 786 | 50 | 0.588 |
| sum | 78468 ms | 340 | 3770 | 199 | 0.585 |

The sum is the total of the four shard durations. It is not one wall clock. Duration is max `endTime` minus min `startTime` in the JSON report. Vitest 5.0.3's JSON reporter has no top-level `duration`.

jsdom share is a file count. A file is node when `@vitest-environment node` appears in its first 40 lines. Every other file counts as jsdom, which is the default in `vite.config.mjs`. The share is not a share of test duration.

The disk has 341 `*.test.ts`, `*.test.tsx`, and `*.test.js` files under `test/` and `scripts/`. Vitest excludes `scripts/**` unless `VERIFY_SELECTION` is set, so the run has 340 files. The comment in `.github/workflows/test.yml` still says 147 files. That comment is older than this suite.

An unsharded `pnpm test` at 2026-11-28T00:58:29Z passed 329 files, skipped 11, passed 3699 tests, and skipped 71, in 60.41 seconds. Vitest printed that jsdom was created 340 times and took 134.99 seconds, 36% of tracked time. That line is environment setup time. It is not the file-directive share in the table.

An earlier shard run at 00:40:28Z, load average 1.66, summed to 74690 ms for 3769 tests. The later sum is 78468 ms for 3770 tests. The extra test is the template-literal case in `test/scripts/metrics-collect.test.ts`. The 4 second gap is smaller than the move in load average, from 1.66 to 6.46.

## Renderer typecheck

`tsc -p tsconfig.renderer.json --noEmit --extendedDiagnostics` printed 1061 lines containing `error TS` on both runs below. `scripts/typecheck.mjs` recorded 1050 errors on 18 Nov 2026.

`tsconfig.base.json` sets `incremental` to true, and this project writes `node_modules/.cache/tsc/tsconfig.renderer.tsbuildinfo`.

The 00:40:28Z run exited 2 and printed `Check time` of 4710 ms. That is the run where the checker did the work.

The 00:59:46Z run exited 1 and printed no `Check time` line. Its footer says `Instantiations: 0` and `Total time: 0.75s`. That run did not recheck. The snapshot's `checkMs` is null for that reason. 4710 ms is the check to compare against, and only when a later run prints `Check time`.

## Local command times

Started at 2026-11-28T00:42:56Z. Load average was 6.26. Three cold runs, then three warm runs. A cold run deletes `node_modules/.vite/vitest` and leaves the rest of `node_modules/.vite`, so `pnpm dev` keeps its cache. A warm run leaves the cache. The median is the middle of the three runs. This is three runs, not five. The ticket asked for three.

`pnpm test` cold runs were 57048 ms, 68332 ms, and 73755 ms, with exit codes 0, 1, and 0. The median, 68332 ms, is the failed run. Warm runs were 74926 ms, 75500 ms, and 78431 ms, all exit 0. The warm median is 75500 ms, and the warm range is 74926 ms to 78431 ms. The failed run's log was discarded. The unsharded run in the Vitest section exited 0, so that failure was not reproduced. The cold and warm medians sit inside the spread from 57048 ms to 78431 ms. There is no measurable cold versus warm gap. The five successful runs have median 74926 ms. A later local claim smaller than that spread is inside the noise. The limiter is a busy 8-core machine, not the Vitest cache. This run did not profile inside the suite.

`pnpm lint` exited 1 on all six runs. The cold median is 6861 ms (6851 ms to 7233 ms). The warm median is 6760 ms (6719 ms to 7064 ms). The command reported 29 errors and 2 warnings. None are in `scripts/metrics` or `test/scripts/metrics-collect.test.ts`. The time is a full lint that fails. Cold and warm sit in the same band.

`pnpm typecheck` was non-zero on all six runs. The cold median is 2448 ms (2377 ms to 2589 ms), exit codes 2, 1, and 1. The warm median is 2344 ms (2328 ms to 2481 ms), all exit 1. This is the incremental check, same as the renderer. The errors are in files this branch does not change. One implicit-any in the new test was fixed after these six runs. A typecheck after that fix still exits 2, and it no longer names `metrics-collect`.

`pnpm check` is not green. `pnpm lint` and `pnpm typecheck` were already failing on this tree. `.github/workflows/test.yml` does not run those two commands. It runs the sharded suite and `tsc -b` for main, preload, and morph.
