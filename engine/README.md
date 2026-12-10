# engine/

Functions here turn source text into models and models back into text. [document/](./document) is the save state machine for one open document. This directory does not open files and it does not render the editor.

[scripts/engine-purity.mjs](../scripts/engine-purity.mjs) fails a file under `engine/` that imports `node:`, `electron`, `react`, or `react-dom`, or that uses `await`, `setTimeout`, `requestAnimationFrame`, or `requestIdleCallback`. `pnpm lint` runs that script.

`htmlText.ts` encodes and decodes a fixed set of HTML character references. `nodeId.ts` builds an id from a source span. Page source lives in [astro/](./astro), [markdown/](./markdown), and [edit/](./edit). CSS custom properties live in [css/](./css). JSON, YAML, TOML, CSV, NDJSON, and frontmatter edits live in [formats/](./formats). The in-memory page tree lives in [page/](./page). The pure helpers that tree edits live in [asset/](./asset), [class/](./class), [component-model/](./component-model), [schema/](./schema), and [drag/](./drag).

`decodeEntities` leaves a name it does not know as the original characters. `encodeText` does not encode quotes. The two functions are not inverses.

## Files

- `htmlText.ts` decodes numeric character references and a fixed map of named entities. It encodes `&`, `<`, `>`, a non-breaking space, and a few space-like characters.
- `nodeId.ts` exports `nodeIds`. One call returns an id function whose counter stays inside that call. The id is the prefix, the start, the end, and an optional role. The first use of a key has no numeric suffix. A repeat adds `.1`, then `.2`.

## How it relates to neighbors

[astro/parseTemplate.ts](./astro/parseTemplate.ts) and [markdown/parse.ts](./markdown/parse.ts) call `nodeIds`. [astro/scan.ts](./astro/scan.ts) calls `decodeEntities`. [astro/print.ts](./astro/print.ts) calls `encodeText`. [electron-main/](../electron-main) and [electron-renderer/features/pages/pageSave.ts](../electron-renderer/features/pages/pageSave.ts) call into the child directories. Those callers own the disk and the editor UI.
