# Multi-select: one selected id, and what a list has to replace

Shipped on `main` in `d7eb7aa`. This note audits `937e763`, before that change. The list it names is `selectedIds`. Hide writes the `hidden` attribute.

**Wayfinder:** phase-1 / 1.6 (multi-select)
**Audited commit:** `937e763` (`feature/p1-multi-select`)
**Primary sources:** `electron-renderer/selection/useSelectionStore.ts`, `electron-renderer/shell/useSessionView.ts`, `electron-renderer/canvas/useCanvasActionHandlers.ts`, `frame/outlines.ts`, `frame/frameMode.ts`, `electron-renderer/panels/PreviewPane.tsx`, `electron-renderer/panels/StructurePanel.tsx`, `electron-renderer/panels/StylePanel.tsx`, `electron-renderer/panels/inspector-bodies/style.tsx`, `src/style-panel/useStyleStore.ts`, `src/style-panel/useClassSync.ts`, `electron-renderer/page/pageModel.ts`, `electron-renderer/page/use-cases/structureEdits.ts`, `electron-renderer/page/usePageModel.ts`, `electron-renderer/page/useUndoShortcuts.ts`, `electron-renderer/class/classAttr.ts`, `electron-renderer/drag/treeSelection.ts`, `shared/shortcuts/registry.ts`, `electron-renderer/shell/useEditorShortcuts.ts`.

## Question

Where does the single selected element live, who reads it, and which edits already take a node id, so Shift+click, a multi-select Style banner, class apply, delete, and show/hide can name the change instead of inventing a second selection?

## Selection state

The selection is one page-node id. `useSelectionStore` (`electron-renderer/selection/useSelectionStore.ts`) is a Zustand store that imports no other store. The field is `selectedId: string | null`. It is not a DOM node, not a canvas path, and not an array.

The same store holds signals that all assume that one id:

| Field | Type | What it is |
| --- | --- | --- |
| `selectedId` | `string \| null` | The selected page node. `'frontmatter'` is a legal id with no element. |
| `pseudoScope` | `'before' \| 'after' \| null` | Generated box of that node. `setSelectedId` clears it. |
| `_classesForId` | `string \| null` | Which id the last `receiveClasses` described. |
| `selectedClasses` | `string[]` | Canvas-reported classes for that one element. |
| `classesTick` | `number` | Bumped on every `receiveClasses`. |
| `hoverNodeId` | `string \| null` | Navigator row under the pointer. Separate from selection. |
| `revealTick` | `number` | Bumped when a canvas click selects, so the Navigator scrolls. |
| `selectorFocus`, `classFocus`, `contentFocus` | `number` | Focus requests. Not selection. |

`setSelectedId` accepts `string | null` or a function of the previous id. Both paths write `pseudoScope: null`.

A second copy lives on the style host. `StylePanel` writes `useStyleStore` `selectedId: node?.id || null` (`electron-renderer/panels/StylePanel.tsx`). That id is the same node, pushed in from `selectedNode`. It is not an independent selection.

The canvas outline is a path, not an id. `PreviewPane` takes one `selPath` and one `selOcc`. Classes reported from `MSG.rects` are the runs for that path only.

## Selection event flow

A canvas click does not carry Shift.

1. The design iframe listens for `click` in `frame/outlines.ts`. Interaction mode returns first. The handler posts `MSG.clickNode` with `path`, `occurrence`, and `outside`. The message has no modifier keys.
2. Shift and Alt leave the frame on a different channel. `frame/frameMode.ts` posts `MSG.modifiers` whenever the held pair changes. `PreviewPane` stores that pair with `setModifiers`. The style panel uses it for spacing. Nothing in the click path reads it.
3. `PreviewPane` handles `MSG.clickNode` by storing the path and occurrence, then calling `onSelectPath(path, { outside })`.
4. `onSelectPath` (`electron-renderer/canvas/useCanvasActionHandlers.ts`) runs `canvasClickAction`. Kind `nothing` returns. Kind `close` leaves the open component. Kind `layout` reveals the layout node. Any other path resolves with `nodeAtPath` and `reveal`.
5. `reveal` calls `setSelectedId(node.id)`, switches the manager to the Navigator, and bumps `revealTick`.

A Navigator row click is local. `TreeNode` sets `isSelected` when `selectedId === node.id && !pseudoScope`. The click calls `onSelect(node.id, null)`. `StructureBody` writes `setSelectedId(id)`, which clears `pseudoScope`, then calls `setPseudoScope(pseudo)` only when the row passed a pseudo. An element row passes `null`, so the scope stays clear. A pseudo row puts `'before'` or `'after'` back. Arrow keys in `StructurePanel` return immediately when Shift, Meta, Ctrl, or Alt is held, then move from `findWithParent(nodes, selectedId)`.

`useSessionView` subscribes to `selectedId` and resolves `selectedNode` with `findNodeById`. A component or the layout switches the inspector to Props. Any other id leaves Props for Settings when Props was showing. `StyleBody` passes that node into `StylePanel`. With no node, the panel renders "Select an element to style it."

## Who reads the one id

A search for `selectedId` in `*.ts` and `*.tsx` hits 48 files. That count is files with the string, not 48 behaviors. The readers that would break if the field became an array fall into four groups.

**Resolve one node.** `useSessionView` (`selectedNode`, schema, slots, loop context, inspector tab). `useEditorSession` passes that node into the panels. `EditorCanvas` reads `selectedId` for crumbs and the canvas path. `App.tsx` clears or restores the id on page changes. These compare the id to a string or pass it to `findNodeById`.

**Copy the id into the style host.** `StylePanel` `setHostData`, then `useEmbedScan`, `useClassSync.authoredClasses`, `embed-sources.ts` `getSelectedElement`, and `computed-style.ts` / `computed-color.ts`, which ask `pathOf(selectedId)`. Each call assumes one id and one path.

**Paint one row or one box.** `StructurePanel` uses `===`. `PreviewPane` pushes one `{ path: selPath, type: 'sel' }` outline. `sessionTreeView` maps canvas reports onto ids, including the hidden set. Highlighting a list means changing the comparison and the outline list. The report maps themselves are already per path.

**Commands that take the id off the store.** Delete and duplicate in `useUndoShortcuts` read `selectedIdRef` and call `removeNode(selId)` or `duplicateNode(selId)`. They skip `'frontmatter'`. Insert, convert, and several page-open paths call `setSelectedId` with one new id or `null`.

`pseudoScope` is the other blast. Any `setSelectedId` clears it. A Shift+click that only adds an id must not go through that setter if the anchor node stays put, or the open pseudo layer drops.

## Navigator highlight

One row is selected. The element row is `selectedId === node.id && !ctx.pseudoScope` (`StructurePanel.tsx`). A pseudo row is selected only when the id matches and `pseudoScope` is `'before'` or `'after'`. `aria-selected` is that boolean. Nothing unions a set of ids.

Arrow keys, scroll-into-view, and the unlink button all key off that one id. The unlink button renders only when `selectedId === node.id`.

The hide icon on a row is not a selection highlight. `hiddenNodeIds` comes from the canvas `display: none` report. The icon is a status, and the row has no click handler that toggles it.

## Style panel

`StyleBody` reads `selectSelectedId` and `selectedNode`. `onAddClass` calls `addClassToNode(selectedId, name)` only when `selectedId` is set. `StylePanel` writes that node's id into `useStyleStore` and, with no node, shows the empty line instead of `EmbedEditor`.

Inside the editor, one element is the whole model:

- `authoredClasses` reads `propText` of `findNode(nodes, selectedId)` for the `class` prop.
- `useRemovedClasses` forgets its set when `selectedId` changes.
- Computed style and computed color call `pathOf(selectedId)` once.
- `useSelectorChoice` builds one `activeSelector`, including the one `pseudoScope`.
- Chips, tokens, and declaration rows edit that selector. They are not class-list operations.

Class operations that already exist on this path are narrow. Typing a lone class calls `addLoneClass`, which calls `reader.getState().addClass` with one class name and no node id. `HostCallbacks.addClass` is `(className: string) => void`. The id is closed over in `StyleBody`, which calls `addClassToNode(selectedId, name)`. `addTypedSelector` then calls `selectActiveSelector` on that same text, so the add also picks a CSS edit target. Removing a class from the element is not that function. `useRemovedClasses` only hides a class the page model already lost, so the chip does not linger until the preview catches up. The Settings class field (`ClassInput`) rewrites the whole class string through the props panel. That writer is not the Style panel add.

A multi-select banner replaces `EmbedEditor` for the token, selector, and property controls. The class add can stay, because it does not need the active selector. The property controls cannot. They edit one rule.

## Class apply

`addClass(model, nodeId, className)` in `electron-renderer/page/pageModel.ts` loads the node, returns the same model when the class is already present, and otherwise writes one prop via `withClass` (`electron-renderer/class/classAttr.ts`). The prop is `class`, `class:list`, or a template. A value it cannot extend returns a toast and does not edit.

`addClassToNode({ applyMutation }, { nodeId, className })` in `electron-renderer/page/use-cases/structureEdits.ts` trims the name and calls `applyMutation` with label `Add class ${clean}` and `immediate: true`. The use-case does not read `selectedId`. The Style panel does, and passes one id in.

One call records one undo step. Calling the use-case once per selected id records one step per id. Calling `addClass` inside a single `applyMutation`, folding over the ids, records one step. A node whose class cannot be edited returns a toast from `addClass` and leaves that node unchanged. The others can still change in the same fold.

## Show/hide and delete

There is no show/hide command. The Navigator context menu actions are `copy`, `paste`, `duplicate`, `convert`, `unlink`, and `delete`. The shortcut registry has `deleteElement` and `duplicateElement`. It has no hide command. The hide icon reports `display: none` from the canvas (`sendStates` in `frame/pageReports.ts`). The nearest write is the Style panel `DisplayControl`. Its segments are `block`, `flex`, `grid`, and `inline`. `LayoutSection` commits with `setProp('display', value, important)`, which writes the active selector of the current style session. That writer takes no node id. It does not belong on a multi-select class-only banner.

Delete is parameterized by node id, and the selection update is not.

`removeNode(model, nodeId)` in `electron-renderer/page/pageModel.ts` splices that node (and a comment folded into its row) out of its parent list, prunes imports, and returns `suggestedNextId` from `selectionAfterDelete`. The callback in `usePageModel.ts` passes `nodeId` into `applyMutation`. When the result carries `suggestedNextId`, `applyMutation` sets the selection to it if `opts.nodeId` is absent, or replaces the selection only when it still equals `opts.nodeId`.

`useUndoShortcuts` handles `deleteElement` by reading `selectedIdRef.current` once and calling `removeNode(selId)`. `App` assigns that ref during render (`selectedIdRef.current = selectedId`), so the ref still holds the pre-delete id until the next render. The context menu calls `onRemoveNode(ctxMenu.nodeId)` with the row's id, which can differ from the selection.

`applyMutation` writes `pageStateRef` before it returns. A second `removeNode(id)` in the same turn therefore sees the spliced model. Selection changes only when `opts.nodeId` is still the selected id. Passing an explicit id list does not delete the sibling the first call just selected. Re-reading `useSelectionStore.getState().selectedId` between calls would, because that store updates inside the mutation. Each hook call records its own undo step. `addClass` has the same split. One `applyMutation` that folds the ids records one step.

A parent and a child in one gesture still need a skip. Removing the parent removes the child. A later `removeNode` on the missing id runs `pruneImports` on the draft anyway. Skip an id that is no longer in the tree, and choose the next selection once after the fold.

## Shortcut registry

Shift+click is not a registry command. The registry (`shared/shortcuts/registry.ts`) maps key strings to command ids. A pointer gesture never goes through `matchEvent`. Shift on the canvas is the spacing modifier, forwarded as `MSG.modifiers`. The Navigator arrow handler treats Shift as "do not move the selection."

Escape is registered three times, with scopes that do not overlap:

| Command | Scope | What the handler does |
| --- | --- | --- |
| `backOutOfComponent` | `drilled-in`, not preview, not modal, not code-fullscreen, not a text field | Turns Interaction off if it is on. Otherwise closes the open component. |
| `exitCodeFullscreen` | `code-fullscreen`, not preview, not modal | Clears `codeFullscreen`. |
| `exitPreview` | `preview`, not modal | Leaves preview. |

No command clears `selectedId`. A deselect-all Escape fits the design editor when the user is not drilled in, not in preview, and not in code fullscreen. It collides with `backOutOfComponent` if it also claims bare Escape while `drilled-in` is set. The matcher gives that press to the component command today.

## Gap summary

Settled behavior, against this code:

- Shift+click adds or removes a page-node id. The anchor stays the last id a plain click set.
- The Navigator highlights every id in the list. A pseudo row stays tied to the anchor's `pseudoScope`.
- With more than one id, the Style panel shows a multi-select banner and class add only. Tokens, selectors, and property controls stay on a single id.
- Class add and delete run on every selected id as one undo step.
- Escape clears the list when it is not already `backOutOfComponent`, `exitPreview`, or `exitCodeFullscreen`.

**Already there**

- One Zustand field, `selectedId`, is the selection. Hover, reveal, and focus ticks are separate.
- Canvas click and Navigator click both end in `setSelectedId`. Neither reads Shift as selection.
- `addClass(model, nodeId, className)` and `removeNode(model, nodeId)` take a node id. They do not read the store.
- The outline list in `PreviewPane` is already an array of targets. It pushes one selected path.
- Escape is scoped. The design-editor press is free when the user is not drilled into a component.

**Must be built**

- Replace `selectedId: string | null` with `selectedIds: readonly string[]` on `useSelectionStore`. Empty means nothing selected. The anchor is the last id. Derive the old single-id reads from that anchor instead of storing a second field. `setSelectedId` today clears `pseudoScope` on every write. A toggle that does not change the anchor has to leave the scope alone.
- Plain click replaces the list with one id and clears `pseudoScope`, which is what `setSelectedId` does now. Shift+click toggles the clicked id in the list. The canvas message has to grow a `shiftKey`. The Navigator row click has to read `event.shiftKey`. `MSG.modifiers` is the wrong source. It is the spacing hold, and it can change after the click.
- Navigator `isSelected` becomes membership in the list. The pseudo row stays `anchor === node.id && pseudoScope === that side`. Arrow keys keep using the anchor.
- Canvas outlines push one `sel` target per selected path. `selectedClasses` and `_classesForId` stay the anchor's report. Spacing bands stay on the anchor.
- Style panel. One id keeps `EmbedEditor`. More than one id renders the banner and a class add that folds `addClass` inside one `applyMutation`. The fold calls `addClass`. It does not call `HostCallbacks.addClass`, which closes over one id, and `addTypedSelector` then selects a CSS target. The banner does not mount token or property controls, and it does not copy a list into `useStyleStore.selectedId`.
- Delete folds `removeNode` inside one `applyMutation`, skipping an id whose ancestor is also in the list, then sets the next selection once. Calling the hook once per id is safe for the tree and records one undo step per id. The shortcut reads the list. The context menu can keep passing one row id.
- Show/hide does not exist as an action. The hide icon is a canvas report, and `display` is a selector edit. A multi-select show/hide has to be a new per-id edit, then the same single-mutation fold as class add. It should not call `DisplayControl`.

**Where a second field would hurt**

Keeping `selectedId` and adding `extraIds` stores the same fact twice. Every writer has to update both, and a reader can see a torn pair. One list, with the anchor defined as the last id, is the selection.
