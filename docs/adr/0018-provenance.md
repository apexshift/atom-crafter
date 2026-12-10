# Atom Crafter descends from MIT Stacki through 0.1.23

**Status:** accepted as a finding. The proprietary licence committed on 11 November 2026 stays in `LICENSE`. This record adds the Stacki MIT notice beside it. Apex Shift Ltd still has to decide, with counsel if wanted, whether the proprietary wording can cover files derived from the MIT work.

## Finding

The product source descends from [Stacki](https://github.com/flowtricks/stacki). It is the same history through version 0.1.23, with author lines rewritten, and later work on top of that tree.

## Record

`apexshift/atom-crafter` is not a GitHub fork. GitHub reports `fork: false` and `created_at` 7 September 2026.

The first commit here is `c7f86d7a10d27096e8ba23cc773075b30c52c050` (30 July 2026, "Stacki — visual builder for Astro"). Its tree is `965042aa90fb3a3adf19abc1d89798d28717c950`. The first commit in `flowtricks/stacki` is `d44acabeb1e07d00e99814d30ecc04f2316ac57e`, with the same message, the same author timestamp `2026-07-30T08:38:03-05:00`, and the same tree. The author line here is Aaron Smyth. The author line in Stacki is Timothy Ricks.

That tree match continues for 101 first-parent commits. The last shared tree is `f3a1bc083943db136f9b4f3e9bd36c3edf6df3c0` here and `e5e63d8fc2cae38a69ebb789de1e709c5ca02958` in Stacki. Both subjects are `0.1.23`, both timestamps `2026-08-26T05:38:51-05:00`. All 101 commits use Aaron Smyth's email here and Timothy Ricks's email in Stacki. The commit hashes differ because the author line differs. The trees match.

The next first-parent commit is `c65feaa720e258fae4ead20494728664a79e9fdb` on 7 September 2026, "Add agent skills configuration". Its tree does not appear in Stacki.

Inside the shared tree, `package.json` names the package `stacki`, sets `"license": "MIT"`, sets the author to Timothy Ricks, sets `appId` to `com.stacki.editor`, and publishes to `flowtricks/stacki-releases`. `LICENSE` in that tree is the MIT licence and begins `Copyright (c) 2026 Timothy Ricks`.

`git log --follow` on `electron-main/app/main.ts` reaches `c7f86d7`. `git log --follow` on `src/style-panel/lib/selectors.ts` reaches `a09ad46` (`v0.1.3`), which is inside the shared range. Fourteen paths from the root commit are still at `HEAD`, including `LICENSE`, `README.md`, `electron-renderer/app/styles.css`, and `vite.config.mjs`.

## How much 0.1.23 text remains

`node scripts/provenance-stacki.mjs` compares `HEAD` with the 0.1.23 tree. A line counts when it has at least 40 characters after trim and does not start with `import`, `export`, or a comment marker. Files pair by path, or by `git diff -M50%` when the path changed. Byte-identical files are counted on their own, not inside the ratio.

On 27 November 2026 the script reported 21 byte-identical source files, mostly under `src/style-panel/lib` and `src/style-panel/components`. It compared 163 other files. The median file still has 82% of its 0.1.23 long lines. 90 files are at or above 80%. 11 files are at or below 10%. Weighted by long-line count, 8327 of 16229 lines remain, which is 51.3%. The weighted figure is lower than the median because a few large files were rewritten. `src/style-panel/clip-path/ClipPath.tsx` kept 105 of 2863 long lines. `src/style-panel/EmbedEditor.tsx` kept 24 of 1194.

The same run reported `headBlobsMatchingLaterStackiOnly: 0`. No source blob at `HEAD` matches current Stacki unless that blob was already in the 0.1.23 tree. An edited copy of later Stacki code would not show up in a blob match.

The tree identity is the finding. The percentages describe how much 0.1.23 wording is still present.

## Dependency licences

`pnpm licenses list --json` on 27 November 2026 grouped 537 package entries. 419 are MIT, 33 ISC, 24 Apache-2.0, 20 BSD-3-Clause, 19 BSD-2-Clause, and 9 BlueOak-1.0.0. The report has no GPL or AGPL entry. `lightningcss` and `lightningcss-darwin-arm64` are MPL-2.0. `caniuse-lite` is CC-BY-4.0. Those notices stay with the packages. They are separate from the Stacki finding.

## What changed in the tree

`THIRD_PARTY_NOTICES.md` keeps the Stacki MIT notice, including `Copyright (c) 2026 Timothy Ricks` and the permission paragraph. `LICENSE` points at that file and says the proprietary terms do not remove the notice. `scripts/check-stacki-notice.mjs` fails when either file drops that text. `test/shell/stacki-mit-notice.test.ts` runs the check on the working tree and on `test/shell/fixtures/license-0f27e34.txt`, the `LICENSE` file from commit `0f27e341e10014e9de80d6a8dbbb44a8bfab62dd`. When that commit is in the clone, the test checks the fixture bytes against it. The fixture fails the check because `THIRD_PARTY_NOTICES.md` is absent and the text no longer names Timothy Ricks. A shallow CI checkout still runs the fixture.

## Reproduce

Clone `https://github.com/flowtricks/stacki.git` and run:

```
node scripts/provenance-stacki.mjs /path/to/stacki.git
```

The notice check:

```
node scripts/check-stacki-notice.mjs
```
