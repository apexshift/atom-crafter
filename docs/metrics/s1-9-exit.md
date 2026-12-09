# S1.9 exit, December 2026

These numbers compare [Baseline, November 2026](baseline-2026-11.md) with the tree merged to main as `eca575daf93b24aa818211c01242084cd4a618e9`. The collector ran on that tree at `6721810ca51859fe6c6fbc2cd1b0153de66a19ed`. Two `node scripts/metrics/collect.mjs --counts-only` runs matched, apart from `collectedAt`.

The machine was a Mac with 16 cores. Load average before the run was 11.01. The collector process printed `cores: 0` and `loadavg1: 0`, so that host block did not read the machine. The counts do not depend on it.

## Counts

| Count | November | December |
| --- | ---: | ---: |
| `useEffect` calls | 376 | 378 |
| timers | 98 | 100 |
| `writeFileSync` calls | 59 | 1 |
| lint exemptions | 211 | 208 |
| comment lines | 18382 | 18310 |
| `@ts-nocheck` files | 0 | 0 |

`writeFileSync` fell by 58. The remaining call is the temp write inside `electron-main/fs/projectText.ts`. The count cannot fall to 0 while that call exists. `useEffect`, timers, exemptions, and comment lines moved with the tree since November. They are not a stage 1 speed result.

`scripts/fs-write-ratchet.baseline.json` is 0. The renderer error baseline is 1060. The collector's renderer pass printed 1060 errors and no `Check time`, so that pass did not recheck. Its `checkMs` is null.

Eight ESLint rules are on. `local/no-unvalidated-assertion` is 20, matching its baseline.

## CI wall time

The collector read the last 97 completed `test.yml` runs. Wall time is `updatedAt` minus `startedAt`. November's sample median was 138 seconds, and its slowest job was an Ubuntu shard.

| | November | December |
| --- | ---: | ---: |
| sample | 98 | 97 |
| median | 138s | 154s |
| p90 | 152s | 277s |

The December sample's slowest job is usually Windows (69 of 97). The Ubuntu slowest-shard median is 140.5 seconds. That is 2.5 seconds above the November median, inside the old 108 to 185 second range. This page does not claim a speed change.

The newest run in the sample is the main merge [47343951778](https://github.com/apexshift/atom-crafter/actions/runs/47343951778). Its longest test job was `test (windows-latest, 1)` at 136 seconds. Every job on that run succeeded.

## Local shards

One unsandboxed `vitest run --shard=4/4` passed 798 tests and failed 0. The collector's own four-shard pass ran where it could not read the load average, and its failed count is not used here.
