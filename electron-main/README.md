# electron-main/

This directory owns the main process. It must not import `electron-renderer/` or `frame/`, except `electron-main/preload.ts`, which may import `frame/`. A file under `electron-main/preload/` may not.

The Electron main process: everything that runs with Node/filesystem access,
as opposed to `electron-renderer/`, which is the window (React UI, sandboxed, talks to
here over IPC).

The app manages one "open project" (an Astro project on disk) at a time.
Most modules follow the same shape: a `register*(bag)` function that wires up
`handle(channel, parse, fn)` and `ipcMain.on` for a set of channels, and a `cleanup*()`
function `app/main.ts` calls when the project closes. The `bag` is usually
`{ send, projectRoot, getWindow }` — `send` pushes an event to the renderer,
`projectRoot()` returns the open project's absolute path (or `null`), and
capabilities call `assertInProject()` (see [inProject.ts](./documents/inProject.ts))
before touching any renderer-supplied path.

## Entry points

- [app/main.ts](./app/main.ts) — app lifecycle, window creation, and the IPC handles
  that don't belong to a more specific module (native clipboard/undo,
  settings, recents, dialogs, selection copy). Imports and registers every
  other capability module. Also owns "Reload All Code": app/main.ts and
  astroParser.ts are bound into the process at require time, so a full code
  reload means exiting with `RELAUNCH_CODE` and letting
  [../scripts/dev-electron.mjs](../scripts/dev-electron.mjs) relaunch it.
- [preload.ts](./preload.ts) — the sandboxed bridge. Exposes `window.bridge` via
  `contextBridge` (the surface the renderer calls through `electron-renderer/platform/ipc.ts`'s `ipc`
  wrapper), and separately runs inside the **preview iframes** (marking them
  `atomcrafter-designer`/`atomcrafter-preview`, blocking navigation in design
  mode, relaying keys back to the app — see CONTEXT.md's "Key relay" entry).

## IPC pattern

The renderer never talks to Node directly. The path is:

`electron-renderer/features/*` → `electron-renderer/platform/ipc.ts` (`ipc.<domain>.<method>`, wraps every call in a
`Result`) → `window.bridge.*` (the `BridgeApi` contract in
[../shared/bridgeApi.ts](../shared/bridgeApi.ts), implemented in preload.ts) → `ipcRenderer.invoke(channel, payload)` →
`handle(channel, parse, fn)` from [ipcHandle.ts](./ipcHandle.ts), registered by
one of the capability modules below. Payload/result types for every channel live in one inventory,
[../shared/ipcContracts.ts](../shared/ipcContracts.ts), so main, preload and
renderer all type against the same wire shapes.

Every invoke channel is listed in `IpcChannels`, so main types it by channel
name when it registers it with `handle()`. Preload wires a channel with a typed
`relay(channel)` checked against `BridgeApi`, or with the untyped
`invoke(channel)` that most channels still use.
`parse` turns the raw payload into the channel's request type or throws, and the
handler sees only the parsed value. Each capability keeps its parse functions in
a `*Requests.ts` file, such as [ipcRequests.ts](./ipcRequests.ts) for pages, built
from the field readers in [ipcParse.ts](./ipcParse.ts). A new channel joins the
map and gets a parse function there. A raw `ipcMain.handle` outside `ipcHandle.ts` fails
`pnpm lint`, because `scripts/ipc-handle-ratchet.mjs` caps that count at 0.

Events flow the other way unprompted (file watchers, dev server logs,
terminal output): a module calls its `send(channel, payload)`, preload
forwards it via `ipcRenderer.on`, and the renderer subscribes through the
`bridge.on*` callbacks preload exposes.

## Root files

These files stay at the `electron-main/` root because they are the boundary between processes. `scripts/legal-path.mjs` names them in `MAIN_BOUNDARY_FILES`. Any other file at the root fails `pnpm lint`.

- `preload.ts` is the bridge, and the one main file that may import `frame/`.
- `atomCrafter.ts` reads and writes the JSON files under a project's `.atom-crafter/` folder, through `documents/projectText.ts`.
- `ipcHandle.ts` is the one place that calls `ipcMain.handle`.
- `ipcParse.ts` holds the field readers that parse functions use.
- `ipcRequests.ts` parses page channel payloads.
- `mainRequests.ts` parses the payloads of the channels `app/main.ts` registers.

## Core project-model logic

- [project.ts](./project/project.ts) — project lifecycle: create/scaffold, install
  deps, scan, and everything under `cms:*`/`src:*`/`component:*` (JSON/JS
  collections, not Astro content collections — see `electron-main/content/`).
- [pages.ts](./parse/pages.ts) — every `page:*`/`pagefolder:*` handle: reading,
  writing and moving pages. Parsing and printing live in
  [engine/astro](../engine/astro) and
  [engine/markdown/parse.ts](../engine/markdown/parse.ts).
- [astroParser.ts](./parse/astroParser.ts) — resolves HTML chunks into the page
  tree and turns a selection index into source lines. The parse and the print
  are [engine/astro/parsePage.ts](../engine/astro/parsePage.ts) and
  [engine/astro/print.ts](../engine/astro/print.ts). Pages the parser can't
  represent come back "not editable" so the UI falls back to the code editor.
- [dev.ts](./preview/dev.ts) — runs `astro dev` for the canvas and for history
  previews. Lazily calls `project.ts`'s `install()` when `node_modules` is
  missing, reads injected routes, and asks git.ts for preview worktrees.
  Depends on [morphClient.ts](../frame/morphClient.ts) (its own tsc program — see
  below) for in-place DOM patching after a server re-render, instead of a
  full iframe reload.

## Subdirectories (own READMEs)

- [app/](./app/README.md). The Electron process, the window, the menu, and the `atomcrafter-asset` scheme.
- [assets/](./assets/README.md). Files under `public/` and media under `src/`.
- [content/](./content/README.md). Astro content collections (`content:*`). The config stubs are in [content/content-config-stubs/](./content/content-config-stubs/README.md).
- [design-system/](./design-system/README.md). `.atomcrafter/design-system.json` and the entitled starter.
- [documents/](./documents/README.md). The only file writer under `electron-main/`, for project files, `.atomcrafter/project.json`, and host files.
- [git/](./git/README.md). History, branches, merge and park, GitHub publish, and preview-checkout worktrees.
- [parse/](./parse/README.md). Page files under `src/pages`, selection lines, and conflict markers.
- [preview/](./preview/README.md). The canvas dev server, old-commit preview, terminal, and start-screen photograph.
- [project/](./project/README.md). Create, install, scan, watch, and JSON or JavaScript collections.
- [properties/](./properties/README.md). Component props, and extracting or moving a component file.
- [style/](./style/README.md). CSS custom properties, stylesheets, breakpoints, and column guides.
- [wp/](./wp/README.md). The WordPress REST connection and `src/wordpress.ts`.

## Other notable files

- [componentPropertiesIpc.ts](./properties/componentPropertiesIpc.ts) — IPC + optimistic
  locking for the Component Properties panel; the actual TS parsing/editing
  lives in the pure `property*.ts` modules (readComponentProperties.ts,
  propertyDefinitions.ts, propertySyntax.ts, propertyRename.ts,
  propertyOrigins.ts, propertyContracts.ts, propertyConsumers.ts) — all
  filesystem-free by design, so they're unit-testable without a project on
  disk.
- [assets.ts](./assets/assets.ts) — `public/` and imported `src/` media as one
  capability (upload/move/rename/trash/mkdir/text IO).
- [styles.ts](./style/styles.ts) — CSS custom properties (`css:*`) and stylesheet
  list/read/write (`style:*`); [cssVars.ts](./style/cssVars.ts) does the postcss
  work underneath.
- [framework.ts](./design-system/framework.ts) / [breakpoints.ts](./style/breakpoints.ts) —
  read/write `.atomcrafter/design-system.json` and `.atomcrafter/breakpoints.json`. Legacy `atomcrafter.framework.json` and `atomcrafter.breakpoints.json` are migration sources.
- [terminal.ts](./preview/terminal.ts) — a real login shell via node-pty, rendered by
  xterm in the bottom dock.
- [watch.ts](./project/watch.ts) — fs watchers for `src/`/`public/`. A publish
  records a digest of the bytes it wrote, and the watcher ignores a change
  only when that path's current bytes still match the record.
- [thumbs.ts](./preview/thumbs.ts) — project thumbnails for the start screen.
- [scaffold.ts](./project/scaffold.ts) / [starter.ts](./project/starter.ts) — "New Project":
  scaffold.ts writes a minimal starter directly; starter.ts shells out to a
  framework's own `npm create` scaffolder.
- [conflicts.ts](./parse/conflicts.ts) — parsing/re-rendering a git-conflicted file
  for the merge-resolution UI.
- [componentUsage.ts](./properties/componentUsage.ts) / [componentFile.ts](./properties/componentFile.ts)
  — "used in N places" counts, and extracting a piece of a page into a new
  component file.
- [jsCollections.ts](./parse/jsCollections.ts) — tolerant literal parser for
  `export const X = [{...}]` CMS collections (never evaluates the file).
  [injectedRoutes.ts](./project/injectedRoutes.ts) — pages that exist only because an
  integration called `injectRoute()`, not as files.
- [htmlText.ts](../engine/htmlText.ts) — `decodeEntities` and `encodeText`.
  Those functions reconcile a text node's rendered characters with the file's
  own entity spelling (`&copy;` vs `©`).
- [devProbe.ts](./preview/devProbe.ts) / [netProbe.ts](./preview/netProbe.ts) — is the dev
  server serving a real page vs. its error screen; free-port/liveness
  probing shared by the thumbnail server and dev.ts.
- [nodeBin.ts](./project/nodeBin.ts) / [run.ts](./preview/run.ts) — locate a real Node binary
  and repair `PATH` for the packaged app (launched from Finder, the process
  inherits launchd's minimal PATH, not the shell's).
- [previewWorktree.ts](./preview/previewWorktree.ts) — git worktree checkouts used to
  run an old commit's dev server for history preview, without touching the
  user's actual working tree.
- [menuTemplate.ts](./app/menuTemplate.ts) — the native menu, built from
  [../shared/shortcuts/registry.ts](../shared/shortcuts/registry.ts) so
  accelerators aren't duplicated.
- [windowBounds.ts](./app/windowBounds.ts) / [app/appPaths.ts](./app/appPaths.ts) —
  opening window geometry. `appRoot()` walks parent directories until it finds
  `package.json`.
- [inProject.ts](./documents/inProject.ts) — the one containment check
  (`assertInProject`) every capability uses to refuse touching a path outside
  the open project.

## Gotchas

- **Main is a tsc program; preload and morphClient are Vite bundles.**
  `tsconfig.main.json` emits into `dist/electron-main/`. Preload
  (`electron-main/preload.ts` plus the `frame/` engine modules, entry
  `frame/canvasDomEngine.ts`, which run in the canvas iframe) is bundled by
  `vite.preload.config.mjs` into a single `dist/electron-main/preload.js` —
  Electron 44 sandboxes preload and cannot `require()` relative local files.
  Morph (`frame/morphClient.ts` plus `shared/canvasProtocol`) is bundled by
  `vite.morph.config.mjs` into `dist/electron-main/morphClient.js` so the project's
  Vite can serve it as a virtual module without resolving relative imports
  into AtomCrafter. `tsconfig.preload.json` and `tsconfig.morphClient.json`
  typecheck those trees (`noEmit`). `app/appPaths.ts`'s `MODULE_EXT` is how code
  tells whether it's running from source (`.ts`, tests) or the dist emit
  (`.js`, real Electron).
- **`@ts-nocheck` is ratcheted, not banned outright.** See
  [../scripts/README.md](../scripts/README.md) (ts-nocheck-ratchet.mjs) — new
  suppressions anywhere under `electron-main/` fail `pnpm lint`.
- Only `install()` and the welcome-screen creation handles in project.ts run
  with no project open (`projectRoot()` is `null`); every other handle throws
  if nothing is open rather than faking an empty result.
