# Registry feasibility: can components render in isolation?

Research for [#321](https://github.com/apexshift/atom-crafter/issues/321), part of map [#319](https://github.com/apexshift/atom-crafter/issues/319). Findings only; no decisions. Repo claims cite files at commit `bf977bc`. Vite behaviours marked "upstream" come from Vite's documentation and were not re-verified by running a build (see "Not verified").

## 1. What stops a component rendering standalone

### 1.1 IPC (`window.avb`)

- The renderer reaches the main process only through `src/ipc.ts`, which wraps `window.avb` (declared on `Window` at `src/ipc.ts:141`). Every call sits inside a lambda (e.g. `openDialog: (payload) => invoke(() => window.avb.openProjectDialog(payload), ...)`, `src/ipc.ts:147`), so **importing `ipc.ts` does not touch `window.avb`; only calling a channel does.** A component that imports `ipc` but does not call it on mount renders without a bridge.
- A test enforces "no raw `window.avb` outside `src/ipc.ts`, `src/ipcFake.ts`, `src/global.d.ts`, `src/welcomeBridge.ts`" (`test/bridge.test.ts`, "no raw window.avb outside the ipc seam files"). The seam is a single, checked chokepoint.
- `src/ipcFake.ts` exports `ipcFake: AvbBridge`, a full object typed against the bridge interface, so `tsc` enforces coverage of every channel. It also exports per-domain `makeXFakes(overrides)` factories (project, page, assets, src, style, git, preview, css, cms, content, dev, terminal, recents, shell, native, settings, framework, breakpoints, selection, menu, fs).
- Fake behaviour: nearly every method resolves `undefined`; event subscribers return a no-op unsubscribe; `getFilePath` returns `null`; `breakpointsListModelFiles` resolves `{ files: [] }`; sync `serializeNodes` returns `''` and `parseTemplate` returns `{ nodes: [], clean: false }`; `platform: 'darwin'`.
- Because `ipc.ts` wraps calls in `invoke()`, a fake's `undefined` becomes `{ ok: true, value: undefined }`, not an error. A component that reads fields off `value` would need a per-channel override. Which components do so was not audited.
- Current use of the fake: only tests install it, e.g. `globalThis.window = { avb: { ...ipcFake } }` (`test/ipc-utility.test.ts:18`). **No non-test code installs it.** `src/README.md` (IPC section) describes it as also meant for "any dev/preview mode that doesn't have the main process wired up", but no such mode exists in `src/`.
- Importers of `ipc` in `src/`: `App.tsx`, 21 files in `src/panels/`, `src/git/{branchSwitch,gitActions,gitPublishWorkflow}.ts`, `runBreakpointAction.ts`, `templateCodec.ts`, `shortcuts/ShortcutTooltip.tsx`, `style-panel/lib/webflow.ts`, and within `src/ui/` only `AssetField.tsx`. `src/ui/README.md` states nothing in `src/ui` imports from `src/panels` or `App.tsx`.
- `src/welcomeBridge.ts` (used by `NewProjectWizard`, `StarterWizard`) is a further seam onto the bridge.

### 1.2 Global CSS coupling

- `src/main.tsx` is the only place global CSS is loaded, in this order: `tokens/primitive.css`, `tokens/semantic.css`, `tokens/components/{style-panel,shell,ui,panels}.css`, `base.css`, `styles.css`. Components do not import their own CSS, so a standalone entry must import the same set.
- `src/styles.css` is 8,821 lines (~206 KB): one global sheet, not per-component (`src/README.md` calls it "a large, generated-feeling stylesheet"). A standalone entry gets all of it or none.
- `base.css` sets `html, body, #root { height: 100% }` (line 3). `styles.css` has rules scoped to `body > ...` (e.g. `body > .embed-editor_bg-modal-backdrop`, around lines 2614-2654), which match only elements portaled directly into `<body>`. Portaled popups (`Dropdown`, `MoreMenu`, per `src/ui/README.md`) therefore behave as in the app only when the registry page also portals to `<body>`.
- Theme is selected by `@media (prefers-color-scheme: light)` in `semantic.css` (`src/tokens/README.md`), not by a class or attribute. A registry cannot toggle light/dark without changing the OS setting or the token layer (relevant to the map's user-theming open question).

### 1.3 React context and providers

- There is no global store; `src/README.md` lists the narrow contexts: `AppModeContext` (`src/shortcuts/appModeContext.ts`, created with a default value), `ProvenanceEmbedNav` (`src/style-panel/ProvenanceList.tsx`), `SoundScope` (`src/ui/soundScope.tsx`, default `false`). `DelayGroupCtx` in `src/shortcuts/Tooltip.tsx` (default `null`) is not in the README list. All four have defaults, so consumers render without a provider; correct behaviour at the defaults was not tested.
- `ConfirmDialog` is imperative: callers invoke `confirmDialog({...})` and `<ConfirmHost/>` must be mounted once (`src/ui/README.md`). A registry shell would need to mount it for examples that use it.
- State is otherwise prop-threaded from `App.tsx` (~214 KB), so panels need props supplied by an example; there is no provider to wrap.

### 1.4 Electron-only and environment APIs

- Asset thumbnails use a custom scheme `atomcrafter-asset://`, registered in `electron/main.ts` (`registerSchemesAsPrivileged`, with an explanatory comment block). It exists only in Electron; in an ordinary browser tab image previews would fail to load.
- Electron's main window loads `process.env.VITE_DEV_SERVER_URL` (`electron/main.ts:178-179`) with `contextIsolation: true`, `nodeIntegration: false` and a preload exposing `window.avb`. A page loaded in that window gets the real bridge; a page in a browser tab gets none.
- `PreviewPane` and canvas code depend on an iframe plus preload messaging (`useDismiss`, `iframeDismissBridge`, per `src/ui/README.md`).
- `Dropdown` uses `src/ui/sound.ts`; Web Audio behaviour was not examined.
- `test/setup.ts` lists browser APIs jsdom lacks that components use (`ResizeObserver`, `scrollIntoView`, `requestAnimationFrame`); real browsers provide these.

## 2. Hosting a second Vite entry

- `index.html` at the repo root is the sole HTML entry, loading `/src/main.tsx`. `vite.config.mjs` sets no `build.rollupOptions.input`; `build.outDir` is `dist`, `base` is `./`, `server.port` is 5173 with `strictPort`.
- Upstream (Vite "Multi-Page App"): in dev, any `.html` in the project root is served at its own path (e.g. `/registry.html`) with no config change. A build includes only entries in `build.rollupOptions.input` (default `index.html`), so an unlisted HTML file is not emitted to `dist/`.
- `pnpm dev` runs `concurrently -k "vite" "wait-on tcp:5173 && cross-env VITE_DEV_SERVER_URL=http://localhost:5173 node scripts/dev-electron.mjs"` (`package.json`). `scripts/dev-electron.mjs` spawns `electron .`, owns the `tsc -b --watch` for main/preload/morphClient, and relaunches on exit code 42. It contains no URL-selection logic, so the dev server would serve `http://localhost:5173/registry.html` with no script change.
- Electron opens only one window, at the `VITE_DEV_SERVER_URL` root (`electron/main.ts:178`). Viewing a registry with the real preload bridge would need something to point a window at the other URL; a browser tab would have no `window.avb` and no `atomcrafter-asset://`.
- `tsconfig.renderer.json` includes `src/**/*` (excluding three prototype dirs) under `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, so registry files under `src/` are type-checked by `pnpm typecheck`.
- Vitest reads the `test` block of `vite.config.mjs`; `import.meta.glob` works under Vitest (upstream).

## 3. Keeping it out of production and `electron-builder`

- Existing gating precedents:
  - `import.meta.env.DEV` / `PROD`: `src/shortcuts/matcher.ts:83,103` (`devOnly` commands), `src/panels/ShortcutsPanel.tsx:38`, `src/page/pageModelProduce.ts:8`. Typed in `src/global.d.ts` (`DEV`, `PROD`, `MODE`).
  - Prototype guards: `if (import.meta.env.PROD) throw new Error('Prototype imported in prod build')` (`src/prototypes/component-props/ComponentPropsPrototype.jsx:12`, `merge-conflict/MergeConflictPrototype.jsx:9`; convention in `src/prototypes/README.md`).
- Upstream: Vite replaces `import.meta.env.DEV` with a literal `false` in builds, so branches guarded by it are dead-code eliminated, including dynamic imports inside them. A glob call outside a guarded branch is expanded at build time into imports of every matched file.
- Since a root `registry.html` would not be in `rollupOptions.input`, it is not emitted even without a guard, and modules imported only from it are not reached. A guard matters only if registry code is imported from `main.tsx` / `App.tsx`.
- `electron-builder` `files` (`package.json` build block): `electron/**/*`, `shared/**/*`, `dist/**/*`, `!dist/*.tsbuildinfo`, `scripts/fix-node-pty-permissions.js`, `package.json`, `node_modules/node-pty/**/*`. **`src/`, `index.html` and any root `registry.html` are not packaged**; only `dist/` ships, so a packaged app contains a registry only if `vite build` emitted one there.
- `pnpm build` is `vite build && tsc -b tsconfig.main.json tsconfig.preload.json tsconfig.morphClient.json`.
- `src/ipcFake.ts` is imported only by tests today; it enters the production graph only if app code imports it.

## 4. `import.meta.glob` discovery of colocated examples

- The app's own graph does not currently use `import.meta.glob`. The only occurrences are in `electron/dev.ts:274,399-400`, inside generated code for user Astro projects.
- Upstream (Vite "Glob Import"): patterns must be string literals, relative or root-absolute (`/src/...`); default result is `Record<path, () => Promise<module>>` (lazy, chunk per file); `{ eager: true }` inlines; `{ import: 'default' }` selects an export; `!pattern` excludes; `{ query: '?raw' }` returns source text. In dev, adding or removing a matching file invalidates the importing module.
- Typing: `src/global.d.ts` deliberately avoids `vite/client` ("we don't pull in vite/client types repo-wide") and declares only `ImportMetaEnv.{DEV,PROD,MODE}` and `ImportMeta.env`. `import.meta.glob` is therefore untyped in `src/`; using it needs an added declaration or a scoped `/// <reference types="vite/client" />`. `global.d.ts` already references `vite-plugin-svgr/client`.
- Location facts: `src/ui/` holds 24 `.tsx` components plus hooks; `src/panels/` about 50 panel files; `src/style-panel/` about 40 entries. `tsconfig.renderer.json` `include` and `eslint .` already cover any new file under `src/`.
- `tokenLint` runs over `.css` files in `src/` (`test/token-lint-repo.test.ts`); `.tsx` example files are outside its scope. `scripts/ts-nocheck-ratchet.mjs` is the ratchet precedent named in #319.

## 5. Where the blockers sit

| Area | Imports `ipc` | Global CSS needed | Notes |
|---|---|---|---|
| `src/ui/*` | `AssetField.tsx` only | Whole stack | `ConfirmHost` must be mounted; popups portal to `<body>` |
| `src/style-panel/*` | `lib/webflow.ts` only | Whole stack | `ProvenanceEmbedNav` context defaults to `null` |
| `src/panels/*` | 21 files | Whole stack | Props threaded from `App.tsx`; `PreviewPane` needs an iframe and preload |
| `src/shortcuts/*` | `ShortcutTooltip.tsx` | Whole stack | `Tooltip` has its own delay-group context |

## Not verified

- No registry entry was built or run; no `vite build` output was inspected for dead-code elimination or emitted files. Sections 2-4 upstream behaviours were not checked against the repo's pinned Vite version.
- No per-component audit of whether each mounts without `App.tsx` props or reads fields off fake `undefined` results.
- Behaviour of the four contexts at defaults, and Web Audio in a non-focused page, were not exercised.
