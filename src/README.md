# src/ — Renderer

This is the Electron renderer: a React app that runs in the app window and edits an
opened Astro project's pages, components, and styles against a live `astro dev`
preview embedded in an iframe. The other half of the app is `electron/` (main
process — file I/O, `astro dev` process management, git/`gh` shelling out, native
dialogs, menus); the renderer never touches the filesystem or shells out directly —
it goes through the IPC bridge described below.

## Orientation: one screen

Opening a project lands you on the main editor screen, assembled in
[App.tsx](./App.tsx) (~14k lines — the root component and the biggest file in the
codebase by far). Roughly:

- A **canvas** (center) — [panels/PreviewPane.tsx](./panels/PreviewPane.tsx) renders
  the live preview iframe and the selection/hover overlay on top of it.
- A **left rail** of panel toggles ([ui/PanelRail.jsx](./ui/PanelRail.jsx)) opening
  panels like Pages, Palette (component library), Layouts, Structure (the page's
  element tree) — each panel is a component in [panels/](./panels).
- A **right-hand inspector** that's either the props panel or the
  [style-panel/](./style-panel) (CSS editor for the selected element), depending on
  what's selected and which tab is active.
- A **bottom dock** that can hold a terminal or the code-editor fallback
  ([code-dock/](./code-dock)) for pages too complex for the visual model.
- A **branch chip** in the title bar backed by [git/](./git).

`App.tsx` owns almost all of this as plain `useState`/`useEffect` — there is no
Redux/Zustand/global store. State is threaded down as props; a handful of narrow
`React.createContext`s exist for cross-cutting concerns that don't fit prop drilling
well ([shortcuts/appModeContext.ts](./shortcuts/appModeContext.ts) for the current
keyboard scope, [style-panel/ProvenanceList.tsx](./style-panel/ProvenanceList.tsx)
for embedded-preview navigation, [ui/soundScope.tsx](./ui/soundScope.tsx)). The one
piece of real "model" state pulled out of `App.tsx` is the open page's document
model, via the [page/usePageModel](./page/usePageModel.ts) hook.

[main.tsx](./main.tsx) is the actual entry point: it mounts `<App/>` and imports the
global stylesheets (design tokens from [tokens/](./tokens), then
[base.css](./base.css) and [styles.css](./styles.css) — the latter is a large,
generated-feeling stylesheet, not hand-authored component CSS).

## The IPC bridge

[ipc.ts](./ipc.ts) is how the renderer talks to the main process. It re-exports the
shared request/response types from `../shared/ipcContracts` and wraps every call to
`window.avb` (the `contextBridge`-exposed API, typed by `../shared/avbBridge`) in an
`invoke()` helper that turns a throwing async call into a `Result<T, IpcError>` —
callers get `{ ok: true, value }` or `{ ok: false, error: { code, message } }` rather
than a try/catch. Channels are grouped by domain (project, page, assets, src, git,
cms, content, css/style, framework, breakpoints, …) and match the domain
subdirectories in `src/` fairly closely (asset/, git/, page/, …).

[ipcFake.ts](./ipcFake.ts) provides no-op/stub implementations of the same
`AvbBridge` surface (`makeProjectFakes`, `makePageFakes`, `makeAssetsFakes`, …), each
overridable per-field. It's for running the renderer outside a real Electron
`window.avb` — tests and any dev/preview mode that doesn't have the main process
wired up. If you're adding a new IPC channel, it needs an entry in
`../shared/avbBridge` and `../shared/ipcContracts`, a real call site in `ipc.ts`, and
usually a fake in `ipcFake.ts` or the relevant test will hang waiting on a promise
that never resolves.

## Top-level files worth knowing

Most of `src/`'s top-level `.ts` files are single-purpose logic modules consumed by
`App.tsx` and the panels — not a junk drawer, but there's no further grouping beyond
"renderer-wide helper." Some worth knowing up front:

- [dataSuggest.ts](./dataSuggest.ts) — content-collection-aware autocomplete data.
- [canvasQuery.ts](./canvasQuery.ts) / [canvasClick.ts](./canvasClick.ts) — talking to
  and interpreting clicks inside the preview iframe.
- [treeSelection.ts](./treeSelection.ts) — selection math over the page's node tree.
- [bindings.ts](./bindings.ts) — data-bound prop detection (`isDataBound`).
- [breakpointEditing.ts](./breakpointEditing.ts), [breakpointActions.ts](./breakpointActions.ts),
  [runBreakpointAction.ts](./runBreakpointAction.ts), [spacingBands.ts](./spacingBands.ts),
  [fluid.ts](./fluid.ts) — the breakpoint/responsive editing model (see the
  "Breakpoint" and "Active breakpoint" entries in [CONTEXT.md](../CONTEXT.md) for the
  vocabulary).
- [frontmatterMove.ts](./frontmatterMove.ts), [extractProps.ts](./extractProps.ts),
  [instanceProps.ts](./instanceProps.ts), [componentName.ts](./componentName.ts) —
  `.astro` source manipulation supporting the page model.
- [previewRecovery.ts](./previewRecovery.ts) — detects and recovers a stuck/crashed
  preview iframe.
- [terminalPaste.ts](./terminalPaste.ts), [cleanError.ts](./cleanError.ts),
  [jsCheck.ts](./jsCheck.ts) — terminal/dock support (stripping ANSI, sniffing JS
  errors).
- [framework-engine.ts](./framework-engine.ts) — drives the Framework panel (global
  design settings: colors, spacing, typography scales).
- [componentPropertiesBridge.ts](./componentPropertiesBridge.ts), [welcomeBridge.ts](./welcomeBridge.ts)
  — thin adapters between `App.tsx` and specific panels' internal state.

## Subdirectories

Each has its own README with the file-level detail:

- [panels/](./panels/README.md) — the feature panels that fill the rail, the
  inspector, and the dock (Pages, Palette, Structure, Style, Assets, Git, CMS, …).
- [ui/](./ui/README.md) — generic, panel-agnostic UI building blocks.
- [style-panel/](./style-panel/README.md) — the CSS/style editor for the selected
  element.
- [schema/](./schema/README.md) — parsing component prop types / CMS / content
  schemas.
- [class/](./class/README.md) — CSS class handling on elements.
- [code-dock/](./code-dock/README.md) — the code-editor fallback for complex pages.
- [asset/](./asset/README.md) — the project's image/asset library.
- [page/](./page/README.md) — the page document model (parse `.astro` ↔ edit ↔
  serialize).
- [git/](./git/README.md) — branch chip, commit/push, GitHub publish.
- [tokens/](./tokens/README.md) — design tokens backing the app's own UI.
- [icons/](./icons/README.md) — the icon set used across panels/ui/style-panel.
- [shortcuts/](./shortcuts/README.md) — the keyboard shortcut registry, matcher, and
  lint (implements the vocabulary in [CONTEXT.md](../CONTEXT.md)).
- [prototypes/](./prototypes/README.md) — throwaway exploratory code, kept separate
  from production panels.

For the product-level feature list and how `.astro` editing works end-to-end, see the
repo root [README.md](../README.md). For the precise vocabulary used across this
code (breakpoints, shortcut scope, etc.), see [CONTEXT.md](../CONTEXT.md).
