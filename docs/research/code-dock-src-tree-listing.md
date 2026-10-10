# Code dock: listing the project `src/` tree

**Ticket:** [#562](https://github.com/apexshift/atom-crafter/issues/562) (map [#561](https://github.com/apexshift/atom-crafter/issues/561))  
**Audited commit:** `8c19f90` (`origin/main` at branch creation)  
**Primary sources:** `electron/project.ts` (`src:*`, `project:scan`, `cms:list`, `project:classes`), `electron/assertInProject.ts`, `electron/styles.ts` (`style:listFiles` / `style:listAstroStyles`), `electron/assets.ts` (`assets:list`), `electron/watch.ts`, `electron/cssVars.ts` / `electron/breakpoints.ts` / `electron/thumbs.ts` (skip-dir sets), `shared/bridgeApi.ts`, `shared/ipcContracts.ts`, `src/ipc/ipc.ts`, `src/ui/FileBrowser.tsx`, `src/ui/AssetThumb.tsx` (`TEXT_EXT`), `src/App.tsx` (code-window open via `ipc.src.*`).

## Question

What existing main-process / IPC seams can feed a recursive listing of the open project's `src/` directory for a Code dock file tree, and what new channel (if any) is the smallest addition?

## Method

1. Enumerate every `src:*` handler and the renderer `ipc.src` surface.
2. Inventory other recursive `fs.readdirSync` list channels that already return project files (style, assets, scan, cms, classes).
3. Record path sandboxing (`assertInProject` / capability-local roots) and ignore / skip rules already used on those walks.
4. Note renderer tree UI that already builds a folder tree from a flat path list (`FileBrowser.buildTree`).
5. Recommend the smallest seam that matches today’s `src:*` ownership — facts only; no product redesign.

---

## Current `ipc.src` surface (no list)

| Wire channel | Preload / bridge | `ipc.src` | Handler | Sandbox |
| --- | --- | --- | --- | --- |
| `src:readSymbol` | `readSymbolSource` | `readSymbolSource` | resolve import → read text; `MAX_EDITABLE_BYTES` | `assertInProject(abs, requireRoot())` |
| `src:resolvePath` | `resolveSourcePath` | `resolvePath` | resolve import → `{ ok, rel }` | same |
| `src:readText` | `readSourceText` | `readText` | `{ rel }` → `{ text }` | `assertInProject(path.resolve(root, rel), root)` |
| `src:writeText` | `writeSourceText` | `writeText` | `{ rel, text }` → `{ ok: true }` + `markSelfWrite` | same |
| (selection) | `copySelection` | `copySelection` | shared with `ipc.selection.copy` | n/a |

Sources: `electron/project.ts` (~1280–1334), `electron/preload.ts` (~1916–1920), `src/ipc/ipc.ts` (`src` block), `shared/bridgeApi.ts`.

There is **no** `src:list*`, `src:readdir`, or generic `fs:list` channel. Typed contracts today cover only `SrcResolveRequest` / `SrcResolveResult` (`shared/ipcContracts.ts`); read/write/symbol stay loosely typed on the bridge (see also `docs/research/phase4-ipc-channel-inventory.md`).

Open-project identity: `registerProject` handlers use `requireRoot()` from the host bag and **ignore** a renderer-supplied `projectPath` for these channels (same pattern as assets/styles). Comment at top of `electron/project.ts` states that explicitly for install/scan/cms/src/component handles.

Code-window consumers already open arbitrary project-relative files via `ipc.src.readText` / `writeText` (and route `.css` / `.astro` through style/page repos) in `src/App.tsx` (`openImportFile`, `openSymbolFile`, `commitCodeWin`). A tree would feed those same read/write paths; listing is the missing piece.

---

## Existing list / walk seams (not a full `src/` tree)

### `style:listFiles` / `style:listAstroStyles` — closest flat file list, wrong filter

- Handler: `electron/styles.ts` `style:listFiles` → `{ files: listCssFiles(requireRoot()) }`.
- Walk: recursive `readdirSync` from **project root**, files matching `/\.(css|scss|sass|less)$/i`.
- Skip dirs: `CSS_SKIP_DIRS = {'node_modules','dist','.git','.astro','release','.avb'}`; also skips names starting with `.` (except the `.` entry check).
- Result shape: `{ rel, name, path, size }[]` (posix `rel`), sorted shallow-then-alpha.
- `style:listAstroStyles` walks **`src/` only** (`walk(path.join(root,'src'), 'src')`) but only `.astro` files that contain `<style is:global`.

Renderer: `ipc.style.listFiles` → `styleRepo.listFiles`. **Cannot** feed a Code dock `src/` tree: CSS-only (or global-style Astro-only), and `listFiles` is whole-project not `src/`-scoped.

### `assets:list` — tree-shaped entries, media-only under `src/`

- Handler: `electron/assets.ts` `assets:list`.
- Roots: `public/` (all files) and `src/` with `mediaOnly: true` (extension filter `MEDIA_EXT` — images/video/audio/fonts).
- Skip: `entry.name.startsWith('.')` or `=== 'node_modules'`.
- Empty dirs under `src/` are **dropped** when they hold no media (placeholder splice).
- Sandbox: **not** `assertInProject` — local `assetAbs` restricts to `public/` or `src/` first segment.
- Result: `{ entries: AssetEntry[], missing }` where `AssetEntry` is `{ rel, name, parent, isDir, root, isRoot?, size?, abs? }` (`shared/ipcContracts.ts`).

**Cannot** feed the dock tree: under `src/` only media rows survive; components/pages/scripts are omitted by design.

### `project:scan` — pages / layouts / components only

- Handler: `electron/project.ts` `project:scan`.
- Uses internal `listAstroFiles` (recursive; `.astro`, plus `.md`/`.mdx` only under `pages`).
- Returns `{ pages, layouts, components, pageFolders, trailingSlash }`.
- `pageFolders` walks directories under `src/pages` only (including empty).

Useful for palette/pages panels; **not** a general `src/` listing (no styles, data, consts, scripts, nested non-Astro files).

### `cms:list` / `project:classes` — specialized `src/` walks

- `cms:list`: walk `src/`, skip `.` / `node_modules`; collect JSON + certain TS/JS export arrays.
- `project:classes`: walk all of `src/` with no skip-dir set; collect class names from markup/CSS extensions.

Neither returns a general file tree.

### Other host walks (not IPC list products)

| Location | Scope | Skip pattern |
| --- | --- | --- |
| `electron/cssVars.ts` | CSS variable discovery | `SKIP_DIRS = node_modules, dist, .git, .astro, .atomcrafter` + dotfiles |
| `electron/breakpoints.ts` | `listModelFiles` | `MODEL_SKIP_DIRS` ≈ styles’ set (`release`, `.avb`) |
| `electron/thumbs.ts` `fingerprint` | `src` + `public`, depth ≤ 8 | `SKIP` includes `.atomcrafter`, `.vercel`, `.netlify` |
| `electron/depGraph.ts` | **this** repo’s `src/` + `electron/` for the dep-graph window | `node_modules`, `dist`, dotfiles — not the open Astro project |
| `electron/componentUsage.ts`, `propertyConsumers.ts`, `content/cmsRefs.ts` | various | typically skip `.` + `node_modules` |

No shared `walkProjectSrc` helper is exported; each capability inlines `readdirSync`.

### Renderer tree builder (display only)

`src/ui/FileBrowser.tsx` exports `buildTree(files: { path: string }[])` — nested folders from a **flat** path list (used by git commit / history UX). It does not call IPC. A dock rail can reuse this (or `FolderTree`) once a flat `src/…` path list exists; that is UI, not a listing seam.

---

## Path sandboxing

| Helper | Rule | Used by |
| --- | --- | --- |
| `assertInProject(filePath, root)` (`electron/assertInProject.ts`) | `path.resolve(filePath)` must stay under `root + sep`; else throw `Refusing to touch a file outside the open project.` | `src:readText` / `writeText` / `readSymbol` / `resolvePath`; `style:readFile` / `writeFile`; component-properties IPC |
| `MAX_EDITABLE_BYTES` | `5 * 1024 * 1024` (shared export; assets duplicates the constant locally) | `src:readSymbol`, assets text read, component props |
| `assetAbs` | First path segment must be `public` or `src`; resolve must stay under that root | all `assets:*` |
| `requireRoot()` | Throws `No project is open.` | project / styles / assets list handlers |

A list channel that only walks `path.join(requireRoot(), 'src')` never accepts a renderer-chosen absolute path; per-entry `assertInProject` is optional but consistent with other `src:*` reads if the API later accepts a subdirectory `rel`.

---

## Ignore / skip rules already in use (no gitignore)

There is **no** `.gitignore`-driven filter on these walks. Conventions in code:

1. **Dotfiles / dot-dirs:** almost always `entry.name.startsWith('.')` continue (styles’ CSS walk keeps a special-case comment for `.` itself).
2. **`node_modules`:** skipped by name in assets, cms, thumbs, depGraph, propertyConsumers, cmsRefs; included in every `*_SKIP_DIRS` set.
3. **Build / tool dirs (Set variants):**
   - Styles / breakpoints: `node_modules`, `dist`, `.git`, `.astro`, `release`, `.avb`
   - cssVars: adds `.atomcrafter`, omits `release` / `.avb`
   - thumbs: adds `.atomcrafter`, `.vercel`, `.netlify`
4. **Extension allowlists** (positive filter), not deny lists: CSS for styles; `MEDIA_EXT` for assets under `src/`; Astro/md for scan; `TEXT_EXT` in `src/ui/AssetThumb.tsx` for *asset* text editability:

   ```text
   /\.(css|js|mjs|cjs|ts|json|txt|md|xml|csv|webmanifest|toml|yml|yaml)$/i
   ```

   That asset `TEXT_EXT` does **not** include `.astro`, `.tsx`, `.jsx`, `.html`, `.scss`, `.mjs` under components, etc. Map #561’s “text-ish” dock set is a product choice; host listing can either apply an allowlist or return non-skipped files and let the renderer omit binaries (assets already know `MEDIA_EXT` for the inverse).

---

## Watch / refresh signals (related, not a list)

`electron/watch.ts` `watch:start` attaches `fs.watch` on `src/` with `{ recursive: true }`:

- Non-self writes → `page:maybe-changed` `{ external }`
- `.json` → `cms:changed`
- media → `assets:changed`
- `.css` → `css:changed`
- `.astro|.md|.mdx|.html` → coalesced `fs:changed` `{ files }`

There is **no** `src:changed` for arbitrary text files (e.g. `.ts` under `src/` still nudges `page:maybe-changed` only). A dock tree can rescan on open and optionally on `fs:changed` / `page:maybe-changed`; inventing a new push channel is not required for a first listing.

---

## Can anything be reused without a new channel?

| Candidate | Fit for recursive `src/` tree? |
| --- | --- |
| `style:listFiles` | No — CSS extensions; walks whole project |
| `style:listAstroStyles` | No — global-style Astro only |
| `assets:list` | No — media-only under `src/` |
| `project:scan` | No — pages/layouts/components Astro(+md pages) only |
| `cms:list` / `project:classes` | No — content/class extraction |
| Compose scan + style list + assets list in the renderer | Incomplete (misses `.ts`/`.js`/data/etc.) and three round-trips; still not one tree |

**Conclusion:** no existing IPC result is a recursive listing of editable (or all) files under the open project’s `src/`. A **new channel is the smallest honest addition**.

---

## Recommended seam (smallest addition)

Add **one** invoke channel next to the existing `src:*` family in `registerProject` (`electron/project.ts`), wire through preload → `AvbBridge` → `ipc.src`, same ownership as read/write:

| Piece | Suggestion grounded in existing patterns |
| --- | --- |
| Wire name | `src:listTree` (or `src:listFiles` — avoid colliding mentally with `style:listFiles`) |
| Auth / root | `requireRoot()`; walk only `path.join(root, 'src')`; if `src/` missing → empty `{ entries: [] }` (assets already checks `existsSync`) |
| Skip dirs | Reuse the styles/breakpoints set (or thumbs’ slightly larger set): at least `node_modules`, `dist`, `.git`, `.astro`, plus dotfile names — same ad-hoc Sets already duplicated elsewhere; **do not** introduce gitignore parsing in this seam |
| Result shape | Prefer **flat entries** with `{ rel, name, parent, isDir, size? }` rooted under `src/…` (posix), mirroring `AssetEntry` without `root`/`abs` — `FileBrowser.buildTree` only needs paths; including dirs (unlike assets’ media-only prune) matches map intent for a collapsible tree |
| File filter | Either (a) allowlist text-ish extensions at the host, or (b) list all non-skipped files and let the dock hide `MEDIA_EXT` / binaries. (a) matches style/assets; (b) keeps product filter in the renderer. `MAX_EDITABLE_BYTES` stays on **read**, not on list (same as `src:readText` today, which does not pre-check size) |
| Payload | None required (host root), matching `style:listFiles` / `project:scan`; ignore renderer `projectPath` if accepted for API symmetry with other `src:*` payloads |
| Typing | Add request/result types in `shared/ipcContracts.ts` beside `SrcResolve*`; expose on `AvbBridge` + `ipc.src` |
| Refresh | Caller re-invokes; optional subscribe to existing `fs:changed` / `page:maybe-changed` — no new event channel required for MVP |

**Why not put it on assets or styles?** Those capabilities intentionally filter by media/CSS and document that scope in file headers. **Why not a generic `fs:readdir`?** Every existing capability scopes walks; a project-wide arbitrary readdir would bypass the `src/`-only product root on map #561 and widen sandbox surface beyond `assertInProject` callers that already take a `rel`.

**Out of scope for this note:** dock UI, single-file vs four-pane routing, dirty/reload UX, Open in editor (sibling research on map #561).

---

## Sources (paths)

- `electron/assertInProject.ts` — containment + `MAX_EDITABLE_BYTES`
- `electron/project.ts` — `src:*`, `project:scan`, `cms:list`, `project:classes`, `listAstroFiles`
- `electron/styles.ts` — `listCssFiles`, `listAstroStyleFiles`, `CSS_SKIP_DIRS`, `style:listFiles`
- `electron/assets.ts` — `assets:list` walk, `MEDIA_EXT`, `assetAbs`
- `electron/watch.ts` — `src/` recursive watch + `*:changed` fan-out
- `electron/cssVars.ts`, `electron/breakpoints.ts`, `electron/thumbs.ts` — skip-dir Sets
- `shared/bridgeApi.ts`, `shared/ipcContracts.ts`, `src/ipc/ipc.ts`, `electron/preload.ts`
- `src/ui/FileBrowser.tsx` — `buildTree`
- `src/ui/AssetThumb.tsx` — `TEXT_EXT`
- `src/App.tsx` — code-window open/save via `ipc.src.*`
- Prior inventory: `docs/research/phase4-ipc-channel-inventory.md` (Src / selection bucket)
