# test/page/

Tests for the page tree, the page store, and the edits that change them. Mutations and the store live in [electron-renderer/page](../../electron-renderer/page). Some files mount a panel, the title bar, or the design preload and check the page result. This folder does not own the byte-identical Astro gate.

## What these tests lock

The suite checks the following behavior:

- The page model sets props, text, comments, and frontmatter. It moves, inserts, duplicates, and removes nodes. It changes tag, kind, class, layout, hidden state, and asset props. It strips bindings and keeps collection queries.
- `usePageModel` undoes, redoes, coalesces edits, and caps history. A paste is one undo step. A dropdown preview is not. Persist runs on the edit and again on redo. An edit during an in-flight save is kept.
- `usePageStore` loads and leaves a project, opens a file, selects a page or route, rescans, and reloads from disk. Persist and insertables go through the store.
- Page and folder create, rename, move, and delete go through the page use cases. `index` leads a folder, numbered names sort last, and a stored order overrides that sort inside a folder.
- Structure edits cover class, public and imported assets, insert, copy, paste, kind, and layout. Convert and unlink decide which nodes can become a component or come apart. Unlink replaces an instance with its contents.
- Dock apply writes an editable page and refuses a non-editable one. Component-file undo and redo wrap a component file. A code-window commit stages a stylesheet. Canvas insert picks a parent, then closes the insert palette.
- Queries cover loop variables, the slot host, inline text, and the next selection after reload. Scope completions offer names while an expression is typed. Frontmatter helpers collect names the markup reads.
- `decodePageModel` keeps a valid tree and rejects an unknown kind or a bad prop. A markdown page decodes. Inline edit checks the allowlist, and Shift+Enter becomes a break. Client directives and named slots are read from [electron-renderer/panels/astroMeta.ts](../../electron-renderer/panels/astroMeta.ts).
- Menu undo runs without requiring an open page or a closed CMS. A focused text field uses native undo. The title-bar undo group and the command palette call the same undo stack.
- One props-panel source check keeps the loop data chip. The chip rules in that file are local copies, and the file also checks that the panel source still defines them. One preload case checks where a component instance is named on the canvas.

## How it relates to neighbors

[electron-renderer/panels](../../electron-renderer/panels) renders the pages, props, and structure panels these tests mount. The byte-identical parse and serialize gate is [test/electron/roundtrip.test.ts](../electron-main/roundtrip.test.ts), over the fixtures in [test/corpus](../corpus).
