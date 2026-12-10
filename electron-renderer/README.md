# electron-renderer/

This directory owns the window. It must not import the `electron` package or `electron-main/`.

This is the Electron renderer: a React app that runs in the app window and edits an
opened Astro project's pages, components, and styles against a live `astro dev`
preview embedded in an iframe. The other half of the app is `electron-main/` (main
process — file I/O, `astro dev` process management, git/`gh` shelling out, native
dialogs, menus); the renderer never touches the filesystem or shells out directly —
it goes through the IPC bridge described below.

## Orientation: two modes

The app has two modes, toggled with **⌘\\**:

**Visual mode** is the main editor screen, assembled in [App.tsx](./app/App.tsx), the root
component. Roughly:

- A **canvas** (center) — [panels/PreviewPane.tsx](./panels/PreviewPane.tsx) renders
  the live preview iframe and the selection/hover overlay on top of it.
- A **left rail** of panel toggles ([ui/Rail.tsx](./primitives/ui/Rail.tsx), wired in [ui/Panel.tsx](./primitives/ui/Panel.tsx)) opening
  panels like Pages, Palette (component library), Layouts, Structure (the page's
  element tree) — each panel is a component in [panels/](./panels).
- A **right-hand inspector** that's either the props panel or the
  [style-panel/](./style-panel) (CSS editor for the selected element), depending on
  what's selected and which tab is active.
- A **bottom dock** that can hold a terminal or the code-editor fallback
  ([features/code/](./features/code)) for pages too complex for the visual model.
- A **branch chip** in the title bar backed by [git/](./git).

**IDE mode** — a Monaco-based code editor, assembled in [ide/IdeShell.tsx](./ide/IdeShell.tsx).
Contains a resizable file tree ([ide/IdeFileTree.tsx](./ide/IdeFileTree.tsx)), a tab
strip, the Monaco editor, and a Problems panel. Session state (open tabs, active buffer)
is persisted across app restarts. See [ide/](./ide) for the full module breakdown.

`App.tsx` owns the Visual mode shell as `useState`/`useEffect`; cross-cutting state
lives in a set of Zustand stores extracted from it: `usePageStore`, `useCanvasStore`,
`useSelectionStore`, `useWorkspaceStore`, `useGitStore`, `useTourStore`, `useStyleStore`
(and a few narrower ones). A handful of `React.createContext`s handle concerns that
don't belong in a store ([shortcuts/appModeContext.ts](./shortcuts/appModeContext.ts)
for the current keyboard scope, [ui/soundScope.tsx](./primitives/ui/soundScope.tsx)).

[main.tsx](./app/main.tsx) is the actual entry point: it mounts `<App/>` and imports the
global stylesheets (design tokens from [tokens/](./primitives/tokens), then
[base.css](./app/base.css) and [styles.css](./app/styles.css) — the latter is a large,
generated-feeling stylesheet, not hand-authored component CSS).

## The IPC bridge

[platform/ipc.ts](./platform/ipc.ts) is how the renderer talks to the main process. It re-exports the
shared request/response types from `../shared/ipcContracts` and wraps every call to
`window.bridge` (the `contextBridge`-exposed API, typed by `BridgeApi` in
[../shared/bridgeApi.ts](../shared/bridgeApi.ts)) in an
`invoke()` helper that turns a throwing async call into a `Result<T, IpcError>` —
callers get `{ ok: true, value }` or `{ ok: false, error: { code, message } }` rather
than a try/catch. Channels are grouped by domain; the shared bridge contract
(`../shared/bridgeApi.ts`) and the channel inventory (`../shared/ipcContracts.ts`)
are the list — read them rather than a copy here.

[platform/ipcFake.ts](./platform/ipcFake.ts) provides no-op/stub implementations of the same
`BridgeApi` surface (`makeProjectFakes`, `makePageFakes`, `makeAssetsFakes`, …), each
overridable per-field. It's for running the renderer outside a real Electron
`window.bridge` — tests and any dev/preview mode that doesn't have the main process
wired up. If you're adding a new IPC channel, it needs an entry in
`../shared/bridgeApi.ts` and `../shared/ipcContracts.ts`, a real call site in `platform/ipc.ts`, and
a fake in `platform/ipcFake.ts` (or the relevant test will hang waiting on a promise that never
resolves).

## Top-level files worth knowing

Most of `electron-renderer/`'s top-level `.ts` files are single-purpose logic modules consumed by
`App.tsx` and the panels — not a junk drawer, but there's no further grouping beyond
"renderer-wide helper." Some worth knowing up front:

- [dataSuggest.ts](./dataSuggest.ts) — content-collection-aware autocomplete data.
- [canvasQuery.ts](./canvasQuery.ts) / [canvasClick.ts](./canvasClick.ts) — talking to
  and interpreting clicks inside the preview iframe.
- [treeSelection.ts](./treeSelection.ts) — selection math over the page's node tree.
- [bindings.ts](./features/props/component-model/bindings.ts) — data-bound prop detection (`isDataBound`).
- [breakpointEditing.ts](./breakpointEditing.ts), [breakpointActions.ts](./breakpointActions.ts),
  [runBreakpointAction.ts](./runBreakpointAction.ts), [spacingBands.ts](./spacingBands.ts),
  [fluid.ts](./fluid.ts) — the breakpoint/responsive editing model (see the
  "Breakpoint" and "Active breakpoint" entries in [CONTEXT.md](../CONTEXT.md) for the
  vocabulary).
- [frontmatterMove.ts](./frontmatterMove.ts), [extractProps.ts](./features/props/component-model/extractProps.ts),
  [instanceProps.ts](./features/props/component-model/instanceProps.ts), [componentName.ts](./features/props/component-model/componentName.ts) —
  `.astro` source manipulation supporting the page model.
- [previewRecovery.ts](./previewRecovery.ts) — detects and recovers a stuck/crashed
  preview iframe.
- [terminalPaste.ts](./terminalPaste.ts), [cleanError.ts](./cleanError.ts),
  [jsCheck.ts](./jsCheck.ts) — terminal/dock support (stripping ANSI, sniffing JS
  errors).
- [framework-engine.ts](./framework-engine.ts) — drives the Framework panel (global
  design settings: colors, spacing, typography scales).
- [componentPropertiesBridge.ts](./features/props/component-model/componentPropertiesBridge.ts), [welcomeBridge.ts](./welcomeBridge.ts)
  — thin adapters between `App.tsx` and specific panels' internal state.

## Subdirectories

Each has its own README with the file-level detail:

- [panels/](./panels/README.md) — the feature panels that fill the rail, the
  inspector, and the dock (Pages, Palette, Structure, Style, Assets, Git, CMS, …).
- [ui/](./primitives/ui/README.md) — generic, panel-agnostic UI building blocks.
- [features/style-panel/](./features/style-panel/README.md) — the CSS editor, class labels, breakpoint edits, the breakpoint manager, and the column guides modal.
- [features/props/](./features/props/README.md) — instance props, the prop schema editor, and the settings body.
- [schema/](./schema/README.md) — HTML element attribute schemas. CMS and content schemas live in [features/cms](./features/cms).
- [class/](./class/README.md) — `classAttr.ts` stays here because the page model imports it. Class labels live in [features/style-panel/class](./features/style-panel/class/README.md).
- [component-model/](./component-model/README.md) — `slotAttr.ts` stays here because the page model imports it. The prop model lives in [features/props/component-model](./features/props/component-model/README.md).
- [ide/](./ide) — the Monaco-based IDE mode shell: file tree, tabs, editor, Problems panel, session state.
- [features/code/](./features/code/README.md) — the code dock.
- [features/assets/](./features/assets/README.md) — the assets panel and the pick command. `asset/astroAssets.ts` stays, because the page model imports it.
- [features/tours/](./features/tours/README.md) — the tours panel and the tour commands. `useTourStore` lives in [client/tours](./client/tours).
- [features/cms/](./features/cms/README.md) — the CMS panel, the collection editors, and their schemas.
- [features/wordpress/](./features/wordpress/README.md) — the WordPress collection view and the welcome-screen wizard.
- [features/data-sources/](./features/data-sources/README.md) — the data-sources panel.
- [features/variables/](./features/variables/README.md) — the variables panel and the variables sheet.
- [features/design-system/](./features/design-system/README.md) — the design-system panel and its tabs.
- [page/](./page/README.md) — the page document model (parse `.astro` ↔ edit ↔
  serialize).
- [git/](./git/README.md) — branch chip, commit/push, GitHub publish.
- [tokens/](./primitives/tokens/README.md) — design tokens backing the app's own UI.
- [icons/](./primitives/icons/README.md) — the icon set used across panels/ui/style-panel.
- [shortcuts/](./shortcuts/README.md) — the keyboard shortcut registry, matcher, and
  lint (implements the vocabulary in [CONTEXT.md](../CONTEXT.md)).

For the product-level feature list and how `.astro` editing works end-to-end, see the
repo root [README.md](../README.md). For the precise vocabulary used across this
code (breakpoints, shortcut scope, etc.), see [CONTEXT.md](../CONTEXT.md).
