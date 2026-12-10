# test/code-dock/

Tests for the bottom code dock buffer, its draft, and which files it can edit. The dock modules live in [electron-renderer/features/code](../../electron-renderer/features/code). Two files read editor source instead of mounting the dock. This folder does not own page undo.

## What these tests lock

- `code-dock-binding.test.ts` checks `isEditableInDock` and `parseLocalImports`. Markdown and MDX are not editable in the dock. Astro, HTML, an unset format, and any other format string are. Local `./` and `../` imports return a path and a character range. A bare package specifier does not.
- `code-dock-edit-target.test.ts` checks `editTargetChrome`. A page target or no target hides the chrome. A component or layout shows the name and the path relative to the project. A path outside the project falls back to the file name.
- `use-dock-buffer.test.ts` checks `useDockBuffer`. Loading the page source is not dirty. Typing back to the file clears the draft. Dock edits survive a source refresh and conflict with a canvas save. Switching page drops the previous draft. After apply, the dock follows the source again.
- `dock-draft.test.ts` checks `releaseDockDraft` and `saveDockDraft`. A clean page change does not ask. Cancel keeps the typed text. Discard clears it. Apply writes it and then clears it. With no gate registered, a pending draft blocks the leave. Save applies without asking when the page has not moved.
- `code-editor.test.ts` reads [electron-renderer/primitives/ui/CodeEditor.tsx](../../electron-renderer/primitives/ui/CodeEditor.tsx) and [electron-renderer/primitives/ui/codeTheme.ts](../../electron-renderer/primitives/ui/codeTheme.ts). It checks the read-only compartment, token highlight ranges, selection change, and that the theme has no raw color literals.
- `code-search.test.ts` reads `@codemirror/search` and [electron-renderer/app/styles.css](../../electron-renderer/app/styles.css). Search-panel rules must match the controls CodeMirror builds, including find, replace, and the match toggles.
- `codemirror-state.test.ts` creates one `EditorState` with `@codemirror/lang-javascript` and `@codemirror/commands` history. A second copy of `@codemirror/state` would make that throw.

## How it relates to neighbors

Leaving a page or entering IDE mode asks the dock draft before the page store writes. The editor widget itself is [electron-renderer/primitives/ui/CodeEditor.tsx](../../electron-renderer/primitives/ui/CodeEditor.tsx). Applying dock text to a page is tested in [test/page](../page).
