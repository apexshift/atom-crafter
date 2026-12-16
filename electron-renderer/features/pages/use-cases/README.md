# Page commands

This directory owns the page commands the editor session calls with explicit collaborators.

`pageCrud.ts` and `folderCrud.ts` change pages and folders. `structureEdits.ts` changes the tree. `renameClass.ts` renames a class on the open page and, through the injected disk rename, in every other project file, as one undo step. `elementClassSheets.ts` rewrites project stylesheets for element classes and returns the undo extension. `planCopiedClasses.ts` reads the element stylesheet and commits the copied rules for duplicate, paste, and Unlink. A delete uses it to remove the rules of an element class that no element uses any more. `classesUsedElsewhere` asks main which classes another file still uses. `convertToComponent.ts`, `unlinkComponent.ts`, and `componentFileUndo.ts` turn a selection into a component file and back. `eligibility.ts` reports whether a node can convert or unlink. `applyDockSource.ts` writes the code dock source. `projectLifecycle.ts` opens and leaves a project.

A file here does not import another feature, `electron`, or `electron-main`. `applyDockSource.ts` reads `isEditableInDock` from `electron-renderer/app/pageDockEditable.ts`.
