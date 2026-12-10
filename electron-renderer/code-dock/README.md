# code-dock

Pure logic (no IPC, and no React apart from `useDockBuffer`) behind the code editor fallback: the four-pane
"code dock" (Frontmatter / HTML / CSS / JS) that lets a user hand-edit markup
the visual model can't represent, with live sync back into the page model. The
actual UI component that consumes this is [`electron-renderer/panels/CodeDock.tsx`](../panels/CodeDock.tsx),
which renders four live CodeMirror instances (via `electron-renderer/primitives/ui/CodeEditor.jsx`) and
wires them to the functions here. This directory only holds the state
machine / model-editing rules; if you're looking for the dock's markup or
styling, look in `electron-renderer/panels`.

## Files

- [`useDockBuffer.ts`](./useDockBuffer.ts) — the one React hook here: the
  dock's editable buffer over the open page's source (#758). With no dock
  edits it shows `source` as it is now (`flushSave` refreshes
  `pageState.source` from what each tree save wrote). Dock edits survive
  source refreshes and are dropped when `docKey` (the page path) changes.
  `hasConflict` (Apply asks before overwriting) is true only when the page
  moved on under the edits: the source changed, or `canvasSeq` was bumped
  by a canvas edit not yet saved.

- [`codeDockBinding.ts`](./codeDockBinding.ts) — the core: what each pane
  should display for a given selection (`paneViews`), and how a pane edit
  writes back into the `PageModel` (`applyPane`). Also owns Enter-key routing
  (`routeSelectionToPane`, spec #104): pressing Enter on a selected element
  opens/focuses the right pane. HTML serialize/parse is injected as a
  `TemplateCodec` (implemented in [`../templateCodec.ts`](../templateCodec.ts))
  so this file has no parser dependency. Key rules to know:
  - The HTML pane only ever holds a **single root element**; `applyPane`
    refuses (`REFUSE.htmlArity`/`htmlEmpty`) multi-node or empty edits, and
    refuses anything the codec can't parse cleanly (`REFUSE.htmlDirty`).
  - On a successful HTML apply, the parsed root's `source`/`attrSource`/
    `start`/`end` crumbs are deleted before replacing the subtree — the
    dock's edit becomes the new source of truth, not the original parse
    location.
  - CSS/JS panes target a `<style>`/`<script>` raw node: prefer the
    currently selected raw node if it matches, otherwise fall back to the
    sole matching raw block in the file (handles the common case where
    selection lands on markup inside a component that has exactly one
    `<style>`/`<script>`). See `resolveRawTarget`. If there's zero or more
    than one candidate, the pane shows an empty-state message instead of
    guessing.
  - Every "can't edit this" state (multi-select, component instance, text
    node, branch/map/chunk-group node, no codec, etc.) has its own message
    in `EMPTY` — check there before adding new empty-state copy elsewhere.

- [`codeDockAccordion.ts`](./codeDockAccordion.ts) — open/closed state for
  the four panes, independent of pane *content*. Persists the open set to
  `localStorage` (key `atomcrafter.codeDock.openPanes`; read/write is
  injectable via `AccordionStore` for testing). Notable behaviors:
  - An empty open-set is never persisted as `[]` — `parseAccordion` treats
    stored `[]`/corrupt/unknown data as "first open" (all four panes), so
    `writeAccordion` skips writing an empty set to avoid stomping a
    meaningful prior choice.
  - "Solo" (`isSolo`) means exactly one pane open — this is the maximized
    state. `toggleMaximize` cycles: solo-on-this-pane → expand all;
    otherwise → solo this pane.
  - `nudgePane` (#105) is the "make sure X is visible" entrypoint used when
    selection changes: expands into the open set normally, but if the dock
    is currently solo on a *different* pane, it switches the solo target
    rather than expanding (keeps the dock from silently becoming
    multi-pane when the user had deliberately maximized one).

- [`codeDockEditTarget.ts`](./codeDockEditTarget.ts) — the small banner
  shown above the accordion when Frontmatter is bound to a drilled-in
  component or layout file rather than the host page. Returns `null` (no
  banner) when editing a plain page/route, since Frontmatter already
  tracks that page with no ambiguity. Only fires for `kind === 'component'`
  — drill-ins and layout files are both opened as `'component'` (see
  `openComponent` in App.tsx), so this file can't distinguish the two.

- [`codeDockFullscreen.ts`](./codeDockFullscreen.ts) — effectively empty;
  historical marker file. Its former exports (`isCodeFullscreenToggle`,
  `isCodeFullscreenEscape`) were absorbed into the shortcuts matcher seam
  (see `electron-renderer/shortcuts/matcher.ts`, tickets #150/#153). Kept around (only
  comments) presumably for the ticket-number breadcrumb; don't expect logic
  here.

## App-mode / shortcut scoping

The dock and its fullscreen state are first-class app modes for the
shortcuts system, not just UI flags: `electron-renderer/shortcuts/appModeContext.ts`
carries `codeDock`/`codeFullscreen` booleans, and `electron-renderer/shortcuts/matcher.ts`
matches registry entries scoped to `'code-dock'` / `'code-fullscreen'`
against them (see `APP_MODE_TERMS` in `electron-renderer/shortcuts/validateRegistry.ts`).
Concretely in `App.tsx`: `codeDock: codeOpen` feeds the mode context, Enter
routes through `openCodeDockRef` (set to `openOrFocusCodeDock`) when a
dock-routable selection exists, and dock-fullscreen Escape handling checks
for an open CodeMirror panel via `.code-dock.on .cm-panel` rather than
dock-open state alone — worth knowing if you're chasing an Escape-key bug
near the dock.

## Gotchas

- Nothing here imports React or IPC — keep it that way; all persistence and
  parsing are injected (`AccordionStore`, `TemplateCodec`) so this logic
  stays unit-testable without a DOM or Electron.
- `PaneId` is defined in `codeDockBinding.ts` and re-exported as `DockPaneId`
  in `codeDockAccordion.ts` — same four values (`frontmatter`, `html`,
  `css`, `js`), two names depending on which file you're in.
