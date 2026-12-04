# Weekly monitor

`node scripts/metrics/collect.mjs` prints one JSON snapshot.

`node scripts/metrics/collect.mjs --counts-only` fills `lintRules`, `ratchetBaselines`, and `counts`. It leaves `ci` null.

A run without `--counts-only` fills `ci.wallTimeMs` and `ci.slowestShard`. That run also runs the Vitest shards and the renderer check. That is the existing cost.

## Paths

The weekly monitor reads these paths.

- `counts.comments`
- `counts.useEffect`
- `counts.timers`
- `lintRules`
- `ratchetBaselines`
- `ci.wallTimeMs`
- `ci.slowestShard`

## Counts and wall time

`counts.comments`, `counts.useEffect`, `counts.timers`, and `ci.wallTimeMs` use the definitions in [Baseline, November 2026](baseline-2026-11.md).

Those counters are the S0.1 functions. A difference in the integers is a difference in the tree or the CI sample, not a new counter.

The stage 1 exit comparison is [S1.9 exit, December 2026](s1-9-exit.md).

## Lint rules

`lintRules.rules` is the sorted list of ESLint rule ids that are on in `eslint.config.js`. `lintRules.count` is the length of that list.

## Ratchet baselines

`ratchetBaselines` has one entry for each `scripts/*.baseline.json` file, sorted by `file`.

A file whose only key is `maxCount` has kind `maxCount`. Kind `groups` means every value in the file is a group of counts. `scripts/check-ratchet.baseline.json` is the groups file.

## Slowest test shard

`ci.slowestShard` is the longest job on a completed run whose name starts with `test (`.

Duration is `completedAt` minus `startedAt`. The sample is the same runs as `ci.wallTimeMs`.

The duration covers the whole job. Queue time before `startedAt` is outside the duration. `byRunner` separates runners. A push to main and the scheduled run use `ubuntu-latest`, `macos-latest`, and `windows-latest`. A pull request uses only `ubuntu-latest`. Its longest test shard is an `ubuntu-latest` shard.

The November baseline's slowest job was a single ubuntu shard. This page does not claim a speed change.

`ci.slowestShard` also records these fields.

- `meaning` states the definition above.
- `jobNamePrefix` is `test (`.
- `sampleSize` is the number of runs that had a counted test shard.
- `durationMs` has `n`, `median`, `p90`, `min`, and `max` for those shard durations.
- `byRunner` has `n`, `median`, `min`, and `max` for each runner.
- `latest` is the newest counted run, or null when the sample is empty.
- `excluded.noTestShard` counts runs with no counted test job.
- `excluded.missingTimestamps` counts runs whose test jobs have no pair of timestamps.
