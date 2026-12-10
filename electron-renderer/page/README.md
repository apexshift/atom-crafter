# electron-renderer/page

Renderer-side model and mutations for the page being edited: the typed
`PageModel`/`Node` tree, the pure functions that change it, and the React hook
that wires those functions to undo/redo and save. This is *not* where `.astro`
files are parsed or serialized. That lives in
[`engine/astro`](../../engine/astro) and
[`engine/markdown/parse.ts`](../../engine/markdown/parse.ts).
[`electron-main/parse/pages.ts`](../../electron-main/parse/pages.ts) is the IPC for the page list
and page writes. This directory only edits the in-memory tree the main process already
produced. A save sends the mutated model as a `set-page` intent. Main plans that intent
into byte-range splices with [`engine/edit`](../../engine/edit) and leaves untouched
bytes alone.

## What lives here

- **[node.ts](./node.ts)** — re-exports the `Node` union and the cross-kind
  readers (`childrenOf`, `propsOf`, `nameOf`) from
  [`shared/domain/pageNode.ts`](../../shared/domain/pageNode.ts). The page-read
  decoder is `decodePageModel` in
  [`shared/domain/pageModel.ts`](../../shared/domain/pageModel.ts). Only renderer
  helpers stay here: `nodeNoun`, `setTagKind`, and the `SelectedNode` type.
- **[pageModel.ts](./pageModel.ts)** — the `PageModel` type, a re-export of `Node`, and every
  mutation (`setProp`, `moveNode`, `removeNode`, `changeElementTag`,
  `changeLayout`, `pasteSubtree`, etc). Each mutation is a pure function:
  `(model, ...args) => { model, toast?, ... }`. No React, no IPC — toasts and
  "what to select next" are returned as data, not fired as side effects, so
  the caller (`usePageModel`) decides what to do with them. Also owns
  frontmatter-import pruning, loop-variable renaming when a `.map()` head
  changes, and "unbound binding" cleanup when a node is moved out of the loop
  or component scope that gave its `{expr}` props meaning.
- **[pageModelProduce.ts](./pageModelProduce.ts)** — the shared Mutative
  `produce` wrapper all mutations use. Auto-freeze + strict mode in dev (so an
  accidental in-place write throws instead of silently corrupting state);
  both off in production to skip the Proxy/freeze cost on large trees.
- **[pageSave.ts](./pageSave.ts)** — `persistPage` writes a page as a `set-page`
  intent with the base digest, and `persistSource` writes raw source.
  `saveOpenPage` runs the same `engine/edit` planner as main before the write
  returns, so `pageState.source` holds the planned source at once. It then settles a
  write conflict.
- **[history.ts](./history.ts)** — the one `UndoCommand` type every undo
  stack caller records (`{ label, undo, redo }` + optional coalesce key; the
  label is required — it is the step's row in the Undo history list, #762), plus
  `HistorySteps` (past/future labels in order) and `HistoryControls` (steps +
  undo/redo/goTo, what the preview toolbar's Undo/Redo/Undo history buttons take, #761/#762/#858).
- **[useUndoStack.ts](./useUndoStack.ts)** — the one undo stack (#762):
  record (with coalescing and the 100-step cap), undo/redo, `goTo`, the
  page-edit tag `dropPage` filters by, and `steps` mirrored into state.
  `usePageModel` composes it and re-exports its controls.
- **[usePageModel.ts](./usePageModel.ts)** — the React hook. Owns
  `pageState` (the current model or raw source + `editable`/`dirty` flags),
  `selectedId`, undo/redo history, and debounced save scheduling. Wraps each
  `pageModel.ts` mutation in `applyMutation`, which pushes an `UndoCommand`
  restoring the previous/next model, applies the result, surfaces any toast,
  and schedules a save. A mutation that returns the same model root (no
  change) records no step and saves nothing (#759). Also exposes `pushCommand`/`undo`/`redo` for edits
  made *outside* the model (e.g. code-dock writes). The stack holds only
  `UndoCommand`s, so undo and redo follow one path. Every `applyMutation` call
  passes a `label` (required on `MutationOpts`; `ApplyMutation` is the one type
  every caller is typed against). `historySteps` mirrors the stack's labels into
  state so the title bar can grey out and list them (#761, #762); `goTo(index)`
  undoes or redoes one step at a time until `past.length === index`.
  `canUndo()`/`canRedo()` read the ref and are for handlers, not rendering.
- **[use-cases/](./use-cases)** — page use-cases invoked by the compositor
  (`electron-renderer/app/App.tsx`). Each use-case receives its collaborators (toast, busy,
  `applyMutation`, page repository, etc.) as explicit call-time arguments — no
  singleton wiring. The compositor passes `toast`, `preview`, and `busy`; the
  editor session passes `applyMutation`, selection, and history deps. Tests
  inject those collaborators directly and never load the compositor.
  - `projectLifecycle.ts` — `loadProject` / `leaveProject`
  - `pageCrud.ts` — `createPage` / `deletePage` / `movePage`
  - `folderCrud.ts` — `createFolder` / `renameFolder` / `deleteFolder`
  - `structureEdits.ts` — node-level mutations (add class, set asset prop,
    insert/copy/paste component, change kind, change layout)
  - `convertToComponent.ts` — convert a selection to a new component file
  - `componentFileUndo.ts` — convert's one undo step: restore the markup,
    then delete the created file only if it still holds the bytes we wrote
    and nothing else imports it (else keep + toast); redo recreates it only
    when missing. `electron-renderer/canvas/convertUndo.ts` binds it to the real repo as
    `applyMutation`'s `extendUndo`
  - `unlinkComponent.ts` — inline a component instance
  - `eligibility.ts` — pure guards (`canConvertNode`, `canUnlinkNode`)
  - `applyDockSource.ts` — code-dock Apply: on an editable page, write raw,
    re-read the model, record an undo command and patch the live canvas in
    place (never flush-saves the pre-Apply tree; never remounts the canvas —
    #757); other pages fall back to `setSource`
- **React bindings for the use-cases** — hooks the editor session composes;
  each reads the open page through refs at call time and passes the use-case
  its collaborators:
  - `usePageEditActions.ts` — structure edits, copy/paste, convert/unlink,
    delete component, `requestConvert` (the ⌘⇧A path)
  - `usePageFileActions.ts` — page and folder CRUD
  - `useComponentDrilling.ts` — open/close a component definition on the edit
    stack, and the Prop Schema rail gate while one is open
- **[unlinkComponent.ts](./unlinkComponent.ts)** — the inverse of
  `replaceWithComponent`: given a component instance and that component's own
  parsed model, inlines the component's markup in its place, substituting its
  `Astro.props` destructure for the instance's actual prop values/defaults,
  filling `<slot />` (named and default) from the instance's children, and
  carrying over the component's own frontmatter statements/imports/`<style>`/
  `<script>` blocks (renaming any that collide with names already in scope on
  the page). Does its own small JS-source substitution (`substitute`) rather
  than pulling in a real parser — it understands strings, template literals,
  member access vs. bare identifiers, and object-key shorthand, but nothing
  deeper. The compositor calls this through the unlink use-case, not directly.
- **[pageOrder.ts](./pageOrder.ts)** — pure sort/classification helpers used
  everywhere pages are listed (Pages panel, search, title-bar switcher):
  `index` pages lead their folder, files starting with a digit (`404`,
  `2024-recap`) sort last, everything else sorts naturally
  (`page-2` before `page-10`). `isCollectionRoute` flags bracketed routes
  (`[id].astro`, `[...slug].astro`, or anything under a `[lang]/` folder) as
  collection-generated rather than authored, so the UI can style them
  differently.

## Conventions / gotchas

- **Node identity.** Every `Node` has an `id` (`newId()`, a module-level
  counter — `c1000`, `c1001`, ...). Mutations mutate by walking to find a node
  by id, never by array index, since indices shift under concurrent edits.
  `duplicateNode` and `pasteSubtree` deliberately `structuredClone` + reassign
  new ids to every node in the cloned subtree — the comment in `pageModel.ts`
  calls this out as "deliberate detach": a duplicate must never share identity
  with its source.
- **Slots are "transparent" for parenting purposes.** `map`/`cond`/`branch`/
  `chunk-group` nodes don't count as the effective parent when deciding which
  component a moved/pasted node's `slot="…"` attribute refers to — see
  `SLOT_TRANSPARENT` and `slotHostOf` in `pageModel.ts`.
- **Moving/pasting a node out of scope can strip its bindings rather than
  leaving broken code.** If a node reads a `.map()` item variable or a
  destructured Astro prop that no longer exists after a move, `pageModel.ts`
  replaces just those bindings (with the literal string `'content'`, or
  `[].map(...)` for a loop head) and returns a toast explaining what was
  removed, instead of producing a page that throws a `ReferenceError` at
  runtime.
- **`chunk-group` nodes are read-only from the tree UI.** They represent
  markup that comes from the page's own frontmatter (see
  `resolveChunks`/`chunkFile` in `electron-main/parse/pages.ts`); `removeNode` and
  `duplicateNode` both refuse them with an explicit toast pointing at the code
  editor instead.
- **Page edits hold model references, not deep clones.** Because
  `PageModel` trees are already immutable (Mutative gives you a new root per
  mutation), the command `applyMutation` / `setSource` pushes closes over the
  before/after roots (or source strings) by reference — cheap even for large
  trees. `dropPageHistory` removes these page commands on page switch; other
  commands (style-file writes, renames) stay.
- **Coalescing.** Rapid edits sharing a `coalesceKey` within 800ms collapse
  into a single undo step (typing in a text field, dragging a style-panel
  slider); anything without a key (structural edits — move, delete, change
  tag) always gets its own step. `HISTORY_CAP` is 100.
- **Save delay depends on edit kind**: immediate (0ms) for discrete/structural
  edits, 120ms for `'live'` (already-debounced style-panel scrubs) so ticks
  still coalesce, 300ms for plain typing so the preview doesn't rebuild per
  keystroke.
- **The fallback to code view is decided entirely outside this directory.**
  `engine/astro/parsePage.ts` returns `{ editable: false, reason }` for markup
  it can't represent as the flat self-closing-instance model (stray `<`,
  unclosed tags, JSX fragments, arbitrary nested children) — `EditorPageState`
  here just carries that flag and `reason` through; nothing in `electron-renderer/page`
  contains fallback-trigger logic itself.
- **Layouts differ by format.** For `.md`/`.mdx` pages, `changeLayout` edits a
  `layout:` field in YAML frontmatter text (`withLayoutField`); for `.astro`
  pages it wraps/unwraps a synthetic node with the fixed id `'layout'` at the
  root of `nodes`, whose children are the rest of the page.
