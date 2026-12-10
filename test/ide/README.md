# test/ide/

Tests for IDE mode, the file tree, Monaco markers, and import links. The production modules live in [electron-renderer/features/ide](../../electron-renderer/features/ide). One file drives the design preload instead of that folder. These tests do not mount the full editor shell.

## What these tests lock

The suite checks the following behavior:

- Entering IDE mode keeps the canvas page open and active. A clean leave drops the session. A dirty leave can apply, discard, or cancel. Apply writes every dirty buffer before Visual mode. A failed write or reload stays in IDE mode.
- Tabs, saved session state, and panel open state go through the mode controller. File create, folder create, rename, and delete retarget open tabs. Delete of a dirty path can keep the file.
- The file tree filters paths, builds folder nodes, and expands or collapses them. Path helpers sanitize a name, join a relative path, and retarget a nested path.
- The dirty-leave body lists unsaved paths. It shows at most eight paths, then a count of the rest.
- Session storage round-trips tabs, the active path, tree width, the show-all-files flag, and panel size for one project. Malformed JSON is rejected. Projects stay isolated.
- The Astro language treats frontmatter fences as TypeScript and the template as HTML. A file with no fence is HTML from the first line. Astro and HTML markers report template errors and do not flag frontmatter as HTML.
- Import links find relative specifiers, path aliases from tsconfig, and CSS or CommonJS imports. The link provider turns those into Monaco links.
- A click outside an inline edit on the design canvas commits the edit, then selects the clicked node.

## How it relates to neighbors

The mode controller takes injected file and session functions. Marker tests load Monaco from the helper in this folder. The inline-edit click case loads the design preload from [test/loadPreload.ts](../loadPreload.ts).
