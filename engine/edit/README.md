# engine/edit/

Turns editor intents into the next text of a page. It does not write the file. `set-prop` writes `node.props` on the model it was given and returns that same model.

For a path that is not markdown, `plan` reprints the model and splices the changed spans onto the disk text. A `.md` or `.mdx` path reprints the whole page and does not splice. If `plan` returns `not-editable` and the intents include `set-page`, `editPage` prints that model with `serializePage` instead of returning the error.

## Files

- `intent.ts` defines `Intent` as `set-prop` or `set-page`. `applyIntent` sets one attribute, deletes it when the value is `undefined`, or replaces the model on `set-page`.
- `planner.ts` exports `plan`. It parses with `parsePage`, applies the intents, and returns splices against the original text. It keeps those splices when the spliced text reprints to the edited model. Otherwise it diffs the disk text against that reprint. A page `parsePage` rejects comes back as `not-editable`.
- `splice.ts` exports `Splice`, `applySplices`, and `hunks`. `hunks` diffs by line. Past a search depth of 256 it keeps only the shared head and tail.
- `editPage.ts` exports `editPage`, `isMarkdownPage`, and `isMdx`. `isMarkdownPage` matches `.md` and `.mdx`. `isMdx` matches `.mdx`. Any other path uses `plan` and `applySplices`. A markdown path parses, applies each intent, and prints with `serializeMarkdownPage`.

## How it relates to neighbors

[../../electron-renderer/features/pages/pageSave.ts](../../electron-renderer/features/pages/pageSave.ts) calls `editPage` with a `set-page` intent. [../../electron-main/parse/pages.ts](../../electron-main/parse/pages.ts) calls `editPage` and reads `isMarkdownPage` and `isMdx`. [../../shared/ipcContracts.ts](../../shared/ipcContracts.ts) imports the `Intent` type. Astro parse and print live in [../astro/](../astro). Markdown parse and print live in [../markdown/parse.ts](../markdown/parse.ts).
