---
name: verify-selection-ranges
description: >
  Check that locateSelection gives every node of a generated Astro page a line
  range inside its parent, on the line of its opening tag. Use when a change
  touches parsePage in engine/astro/parsePage.ts, locateSelection in
  electron-main/parse/astroParser.ts, or when a canvas selection is reported on
  the wrong lines.
---

# Verify selection ranges

A wrong line range is worse than none. An agent edits the file at the lines `locateSelection` returns. This check asks `parsePage` and `locateSelection` that question on generated pages, not only the corpus.

## Property

Every node in an editable generated page has a line range inside the file and inside its parent. An element, component, or raw node starts on the line that contains its opening tag.

Harm. A range that misses those conditions sends an edit to the wrong lines, or to the file with no lines at all.

## When a change is in scope

The covered code is `parsePage` in `engine/astro/parsePage.ts` and `locateSelection` in `electron-main/parse/astroParser.ts`. Callers import `parsePage` from `engine/astro/parsePage.ts`. The inline-gap splice that inserts a text node between inline siblings lives in `engine/astro/parseTemplate.ts` and runs when `parsePage` calls it. A change anywhere else does not need this check. A change to the generator in `scripts/verify-selection-ranges.test.ts` does.

Sync commit: `6612fb39a915a84e4ccb8918c7ef5902023ff0c7`. That commit is the last one at which this description was confirmed against those two functions. If either file has changed since that commit, read the diff before trusting a pass. Move the sync commit forward only after you confirm that this skill still describes the code at the new commit.

## Run

`pnpm verify:selection`

That runs `scripts/verify-selection-ranges.test.ts`. `pnpm test` does not. The file lives under `scripts/`, and `vite.config.mjs` excludes `scripts/**` unless `VERIFY_SELECTION=1`.

The run is 80 pages from seed `20261119`. Each page has nesting depth at most 4 and at most 12 tags. The grammar is lowercase tags (`div`, `span`, `p`, `section`, `a`, `img`, `br`), comments, text, `{label}`, and `{flag && (<span>in</span>)}`, with frontmatter on some pages. It does not generate components, chunks, markdown, slots, or spreads.

## How to read a failure

A product bug is a node whose range is missing, inverted, outside the file, outside its parent, or whose opening tag is not on the reported line. Say the page index, the node path, the kind, and the source from the failure text.

A generator bug is a page `parsePage` reports as not editable. The grammar left the markup `parsePage` can represent. Fix the generator, not the property.

Do not drop a node kind from the property to make a red run green. Narrow the property only when the code is intended to leave that kind without a range, and write that intention here.

## Current finding

The check fails on the code at the sync commit. Three text nodes, each with value `" "`, come back from `locateSelection` with no line range.

- Page 14, path `0.1.2.1`.
- Page 27, path `0.0.1.1.2`.
- Page 27, path `0.1.1`.

`parsePage` inserts that node in the inline-gap splice. The node has no `start` or `end`. `locateSelection` then returns the file and no lines. The gap is the space between inline siblings, including the blank line between two `{label}` expressions inside one `<p>`. The corpus fixtures do not contain that shape, so `test/electron/selection.test.ts` does not see it.

## After an intended change

When the gap node is given real offsets, or the splice stops inserting an unlocated node, `pnpm verify:selection` should pass with no other change to the property. Update the finding section and the sync commit in the same change, and only after the run matches the new code.
