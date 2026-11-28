# Vitest node and dom projects

These numbers compare the unsharded suite before and after `test.projects` in `vite.config.mjs`. The November baseline is [baseline-2026-11.md](baseline-2026-11.md). Its unsharded run at 2026-11-28T00:58:29Z passed 3699 tests, skipped 71, and printed that jsdom was created 340 times and took 134.99 seconds.

Regenerate the split with `pnpm exec vitest run --reporter=default --reporter=scripts/vitest-environment-time.mjs`. The extra reporter prints one JSON object. `environmentMs` is the sum of `environmentSetupDuration`. A `client` file is jsdom. An `ssr` file is node.

The machine was a Mac with 8 cores. Load average during the runs sat between 2.4 and 4.3. Each side below is one run. The stock jsdom line on the unchanged config was 116.72 seconds at 01:45 and 150.65 seconds on the later run. A gap smaller than that spread is not a measured change in setup time.

## Counts

Both sides passed 329 files, skipped 11 files, passed 3699 tests, and skipped 71 tests.

| Run | Wall | Stock jsdom line | client files | ssr files | environmentMs |
| --- | ---: | --- | ---: | ---: | ---: |
| Before, 01:45, old config | 55.74s | 340 times, 116.72s, 34% | not recorded | not recorded | not recorded |
| Before, instrumented, old config | 64.90s | 340 times, 150.65s, 38% | 199 | 141 | 150645 |
| After, first projects run | 59.41s | not printed | not recorded | not recorded | not recorded |
| After, instrumented | 60.75s | not printed | 185 in `dom`, 0 in `node` | 59 in `dom`, 96 in `node` | 126089 in `dom`, 17 in `node` |

The stock line counts every file in a project whose config environment is jsdom. On the old config that project held all 340 files, including 141 files that ran as node. The node project after the split spent 17ms on environment setup for 96 files.

Client files went from 199 to 185. Those 14 files had no `@vitest-environment` docblock, passed under `vitest run --environment node`, and now belong to the node project.

- `test/electron/auto-update-support.test.ts`
- `test/electron/cms-panel.test.ts`
- `test/electron/morph-bundle.test.ts`
- `test/electron/preload-sandbox-bundle.test.ts`
- `test/electron/productionBuild.test.ts`
- `test/ipc/asset-repo.test.ts`
- `test/ipc/page-repo.test.ts`
- `test/ipc/style-repo.test.ts`
- `test/page/astro-meta.test.ts`
- `test/page/pageModelQueries.test.ts`
- `test/page/unlink-component.test.ts`
- `test/shared/breakpoint-buttons.test.ts`
- `test/shared/native-styles-breakpoints.test.ts`
- `test/wp/wp-project-scaffolder.test.ts`

82 other files in the node project already had `@vitest-environment node`. They were already ssr. 59 files with that docblock stay in the dom project because `scripts/vitest-node-project.mjs` only classifies `test/electron`, `test/shared`, `test/ipc`, `test/page`, `test/schema`, `test/wp`, `test/content`, and `scripts`.

The summed environment time after the split, 126.1 seconds, sits inside the 116.72 to 150.65 second spread of the old config. This run does not show a setup-time win. The limiter that remains is the 185 jsdom files still in the dom project.
