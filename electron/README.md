# electron/

The Electron main process: everything that runs with Node/filesystem access,
as opposed to `src/`, which is the renderer (React UI, sandboxed, talks to
here over IPC).

The app manages one "open project" (an Astro project on disk) at a time.
Most modules follow the same shape: a `register*(bag)` function that wires up
`ipcMain.handle`/`ipcMain.on` for a set of channels, and a `cleanup*()`
function `main.ts` calls when the project closes. The `bag` is usually
`{ send, projectRoot, getWindow }` — `send` pushes an event to the renderer,
`projectRoot()` returns the open project's absolute path (or `null`), and
capabilities call `assertInProject()` (see [inProject.ts](./fs/inProject.ts))
before touching any renderer-supplied path.

## Entry points

- [main.ts](./main.ts) — app lifecycle, window creation, and the IPC handles
  that don't belong to a more specific module (native clipboard/undo,
  settings, recents, dialogs, selection copy). Imports and registers every
  other capability module. Also owns "Reload All Code": main.ts and
  astroParser.ts are bound into the process at require time, so a full code
  reload means exiting with `RELAUNCH_CODE` and letting
  [../scripts/dev-electron.mjs](../scripts/dev-electron.mjs) relaunch it.
- [preload.ts](./preload.ts) — the sandboxed bridge. Exposes `window.bridge` via
  `contextBridge` (the surface the renderer calls through `src/ipc/ipc.ts`'s `ipc`
  wrapper), and separately runs inside the **preview iframes** (marking them
  `atomcrafter-designer`/`atomcrafter-preview`, blocking navigation in design
  mode, relaying keys back to the app — see CONTEXT.md's "Key relay" entry).

## IPC pattern

The renderer never talks to Node directly. The path is:

`src/panels/*` → `src/ipc/ipc.ts` (`ipc.<domain>.<method>`, wraps every call in a
`Result`) → `window.bridge.*` (the `BridgeApi` contract in
[../shared/bridgeApi.ts](../shared/bridgeApi.ts), implemented in preload.ts) → `ipcRenderer.invoke(channel, payload)` →
`ipcMain.handle(channel, …)` registered by one of the capability modules
below. Payload/result types for every channel live in one inventory,
[../shared/ipcContracts.ts](../shared/ipcContracts.ts), so main, preload and
renderer all type against the same wire shapes.

Channels listed in `IpcChannels` (in that file — read it for which channels are
typed today) are typed by channel name on both sides of the door:
main registers them with `handle(channel, fn)` from
[ipcHandle.ts](./ipcHandle.ts) instead of `ipcMain.handle`, and preload wires
them with a typed `relay(channel)` checked against `BridgeApi`. New channels
should join the map rather than declare a payload bag in their handler.

Events flow the other way unprompted (file watchers, dev server logs,
terminal output): a module calls its `send(channel, payload)`, preload
forwards it via `ipcRenderer.on`, and the renderer subscribes through the
`bridge.on*` callbacks preload exposes.

## Core project-model logic

- [project.ts](./project/project.ts) — project lifecycle: create/scaffold, install
  deps, scan, and everything under `cms:*`/`src:*`/`component:*` (JSON/JS
  collections, not Astro content collections — see `electron/content/`).
- [pages.ts](./parse/pages.ts) — every `page:*`/`pagefolder:*` handle: reading,
  writing and moving pages, backed by the parser/serializer in astroParser.ts
  (or markdownParser.ts for `.md`/`.mdx`).
- [astroParser.ts](./parse/astroParser.ts) — parses `.astro` templates into an
  editable `AstroNode` tree and
  serializes it back to clean source. Pages it can't represent (stray `<`,
  unclosed tags, fragments) come back "not editable" so the UI falls back to
  the code editor — nothing is ever rewritten destructively. `AstroNode.kind`
  is `NodeKind` from `shared/nodeKinds.ts`, the same list the renderer's
  `Node` union (`src/page/node.ts`) is tagged by.
- [markdownParser.ts](./parse/markdownParser.ts) — parses `.md`/`.mdx` pages into
  the *same* tree model astroParser.ts produces, so the rest of the app
  (structure, props panel, undo, insert palette) doesn't need to know
  markdown exists.
- [dev.ts](./preview/dev.ts) — runs `astro dev` for the canvas and for history
  previews. Lazily calls `project.ts`'s `install()` when `node_modules` is
  missing, reads injected routes, and asks git.ts for preview worktrees.
  Depends on [morphClient.ts](./morphClient.ts) (its own tsc program — see
  below) for in-place DOM patching after a server re-render, instead of a
  full iframe reload.

## Subdirectories (own READMEs)

- [content/](./content/README.md) — Astro content collections (`content:*`):
  reading `content.config.ts`, listing/writing entries, planning renames.
- [formats/](./formats/README.md) — re-exports the diff-minimal editors for
  JSON, YAML, TOML, CSV, NDJSON and Markdown frontmatter. The modules live in
  [../engine/formats](../engine/formats). content/ still imports this folder.
- [git/](./git/README.md) — history, branches, merge/park, GitHub publish,
  and preview-checkout worktrees.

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
  read/write `atomcrafter.framework.json` / `atomcrafter.breakpoints.json`.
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
- [htmlText.ts](./parse/htmlText.ts) — re-exports `decodeEntities` and
  `encodeText` from [../engine/htmlText.ts](../engine/htmlText.ts). Those
  functions reconcile a text node's rendered characters with the file's own
  entity spelling (`&copy;` vs `©`).
- [devProbe.ts](./preview/devProbe.ts) / [netProbe.ts](./preview/netProbe.ts) — is the dev
  server serving a real page vs. its error screen; free-port/liveness
  probing shared by the thumbnail server and dev.ts.
- [nodeBin.ts](./project/nodeBin.ts) / [run.ts](./preview/run.ts) — locate a real Node binary
  and repair `PATH` for the packaged app (launched from Finder, the process
  inherits launchd's minimal PATH, not the shell's).
- [previewWorktree.ts](./preview/previewWorktree.ts) — git worktree checkouts used to
  run an old commit's dev server for history preview, without touching the
  user's actual working tree.
- [menuTemplate.ts](./menuTemplate.ts) — the native menu, built from
  [../shared/shortcuts/registry.ts](../shared/shortcuts/registry.ts) so
  accelerators aren't duplicated.
- [windowBounds.ts](./windowBounds.ts) / [appPaths.ts](./appPaths.ts) —
  opening window geometry; resolving app paths correctly whether running from
  source (`.ts`) or the packaged `dist/` emit (`.js`) — see `MODULE_EXT`.
- [inProject.ts](./fs/inProject.ts) — the one containment check
  (`assertInProject`) every capability uses to refuse touching a path outside
  the open project.

## Gotchas

- **Main is a tsc program; preload and morphClient are Vite bundles.**
  `tsconfig.main.json` emits into `dist/electron/`. Preload
  (`electron/preload.ts` plus the `electron/canvas/` engine modules, entry
  `canvasDomEngine.ts`, which run in the canvas iframe) is bundled by
  `vite.preload.config.mjs` into a single `dist/electron/preload.js` —
  Electron 44 sandboxes preload and cannot `require()` relative local files.
  Morph (`electron/morphClient.ts` plus `shared/canvasProtocol`) is bundled by
  `vite.morph.config.mjs` into `dist/electron/morphClient.js` so the project's
  Vite can serve it as a virtual module without resolving relative imports
  into AtomCrafter. `tsconfig.preload.json` and `tsconfig.morphClient.json`
  typecheck those trees (`noEmit`). `appPaths.ts`'s `MODULE_EXT` is how code
  tells whether it's running from source (`.ts`, tests) or the dist emit
  (`.js`, real Electron).
- **`@ts-nocheck` is ratcheted, not banned outright.** See
  [../scripts/README.md](../scripts/README.md) (ts-nocheck-ratchet.mjs) — new
  suppressions anywhere under `electron/` fail `pnpm lint`.
- Only `install()` and the welcome-screen creation handles in project.ts run
  with no project open (`projectRoot()` is `null`); every other handle throws
  if nothing is open rather than faking an empty result.
