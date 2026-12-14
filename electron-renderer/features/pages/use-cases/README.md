# Page commands

This directory owns the page commands the editor session calls with explicit collaborators.

`pageCrud.ts` and `folderCrud.ts` change pages and folders. `structureEdits.ts` changes the tree. `renameClass.ts` renames a class on the open page and, through the injected disk rename, in every other project file, as one undo step. `elementClassSheets.ts` rewrites the element stylesheet, `src/styles/elements.css`, and returns the undo extension. Copies use it to copy a class's rules. A delete uses it to remove the rules of an element class that no element uses any more. No other stylesheet changes. `importElementSheet` adds the element stylesheet's import to the open file when a copy carried rules. `classesUsedElsewhere` asks main which classes another file still uses. `convertToComponent.ts`, `unlinkComponent.ts`, and `componentFileUndo.ts` turn a selection into a component file and back. `eligibility.ts` reports whether a node can convert or unlink. `applyDockSource.ts` writes the code dock source. `projectLifecycle.ts` opens and leaves a project.

A file here does not import another feature, `electron`, or `electron-main`. `applyDockSource.ts` reads `isEditableInDock` from `electron-renderer/app/pageDockEditable.ts`.
