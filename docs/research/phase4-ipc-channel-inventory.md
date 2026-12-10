# Phase 4: IPC channel inventory (Page / Style / Asset)

**Ticket:** [#506](https://github.com/apexshift/atom-crafter/issues/506) (map [#504](https://github.com/apexshift/atom-crafter/issues/504))  
**Audited commit:** `7409752` (`origin/main` at branch creation)  
**Primary sources:** `shared/ipcContracts.ts`, `shared/bridgeApi.ts`, `electron-renderer/platform/ipc.ts`, Electron capability handlers (`electron-main/parse/pages.ts`, `electron-main/style/styles.ts`, `electron-main/assets/assets.ts`, plus host/`register*` modules), Phase 1 research/landing [#483](https://github.com/apexshift/atom-crafter/issues/483) / commit `22e1c6f`.

## Question

Which IPC channels on the renderer `ipc` object / `AvbBridge` still lack concrete request/result types, and how do they group into Page, Style, and Asset repository domains?

## Method

1. Enumerate every callable on `export const ipc` in `electron-renderer/platform/ipc.ts` (146 entries including `platform` getter and local `dev.canProbe`).
2. Classify each against the matching `AvbBridge` signature in `shared/bridgeApi.ts` (wire contract; `ipc` mostly wraps these in `invoke()` → `Result<T, IpcError>`).
3. Buckets (mutually exclusive):
   - **Concretely typed** — non-callback; request and result use named / non-`unknown` types on the bridge (index-signature escape hatches like `PageReadResult`'s `[key: string]: unknown` still count as concrete, matching Phase 1 style).
   - **Loosely typed** — non-callback; `payload?: unknown` and/or `Promise<unknown>` (or partial envelopes such as `Record<string, unknown>` / `unknown[]` nested fields).
   - **Callback / subscription** — `on*` listeners that return an unsubscribe `() => void` (typed or not).
4. Domain grouping for remaining typing work follows map #504's three repositories. Style includes both `style:*` and `css:*` because `electron-main/style/styles.ts` registers them as one capability and shares `css:changed`. Page includes `page.*`, `component.*`, and `template.*` (template codec is bound in `electron-main/parse/pages.ts`). Everything else is **other**.

## Counts

| Bucket | Count | Notes |
| --- | ---: | --- |
| Concretely typed (non-callback) | **60** | Includes Phase 1 channels `page.read`, `style.readFile`, `style.writeFile`, `shell.openExternal` |
| Loosely typed / partial (non-callback) | **72** | 63 fully loose + 9 partial envelopes |
| Callback / subscription | **14** | 4 already concrete (`menu.on`, `assets.onChanged`, `cms.onChanged`, `css.onChanged`); 10 still loose-callback |
| **Total `ipc` callables** | **146** | `AvbBridge` declares 143 methods; ipc adds `dev.canProbe` + duplicates `copySelection` under both `src` and `selection` |

An older programme estimate of “~40 total” channels (from the retired `docs/arch/rearchitecture.html` Phase 4 task) is outdated relative to the live surface.

### Already tightened in Phase 1 (#483) — do not re-type

| `ipc` path | Bridge | Status at `7409752` |
| --- | --- | --- |
| `menu.on` | `onMenu` | Concrete discriminated `MenuOnCallback<C>` (callback bucket) |
| `page.read` | `readPage` | `string` → `PageReadResult` |
| `style.readFile` | `readStyleFile` | `string` → `StyleReadResult` |
| `style.writeFile` | `writeStyleFile` | `StyleWriteRequest` → `{ ok: true }` |
| `shell.openExternal` | `openExternal` | `string` → `{ ok: true }` |

Landed in `22e1c6f` (`feat(phase-1): type the five busiest IPC channels end-to-end`).

---

## Remaining typing work by repository

### PageRepository — 14 invoke/sync + 1 loose callback

Already concrete in-domain: `page.read` (Phase 1), `template.parseTemplate`, `component.readProperties` / `editProperties` / `renameProperty`.

| Channel | Bridge today | Handler shape (promote) | Source |
| --- | --- | --- | --- |
| `page.write` | `payload?: unknown` → `unknown` | `{ pagePath: string; model: PageModel }` → `{ ok: true }` | `electron-main/parse/pages.ts` `page:write` |
| `page.writeRaw` | loose | `{ pagePath: string; source: string }` → `{ ok: true }` | `page:writeRaw` |
| `page.create` | loose | `{ name: string; layout?: { name: string; path: string } \| null }` → `{ pagePath: string }` | `page:create` |
| `page.delete` | loose | `pagePath: string` → `{ ok: true }` | `page:delete` |
| `page.move` | loose | `{ from: string; to: string }` → `{ newPath: string }` | `page:move` |
| `page.createFolder` | loose | `{ dir: string }` → `{ ok: true }` | `pagefolder:create` |
| `page.renameFolder` | loose | `{ from: string; to: string }` → `{ ok: true }` | `pagefolder:rename` |
| `page.deleteFolder` | loose | `{ dir: string }` → `{ ok: true }` | `pagefolder:delete` |
| `page.dynamicPaths` | loose | `{ pagePath: string; devUrl?: string }` → `{ entries: …; error?: string }` | `page:dynamicPaths` |
| `page.importPathFor` | loose | `{ pagePath: string; targetPath: string }` → `{ relative: string; srcRelative: string \| null }` | `page:importPathFor` |
| `page.rebaseImport` | loose | `{ fromPagePath: string; toPagePath: string; spec: string }` → `{ path: string }` | `page:rebaseImport` |
| `component.create` | loose | opts object → create result | `electron-main/project/project.ts` `component:create` |
| `component.usage` | loose | payload → usage list | `component:usage` |
| `template.serializeNodes` | `nodes: unknown[]` → `string` | tighten `nodes` to page-model node array when shared | `electron-main/parse/pages.ts` template codec |
| `page.onMaybeChanged` | callback `(data?: unknown) => void` | document/empty payload or typed nudge | bridge `onPageMaybeChanged` |

### StyleRepository — 8 partial mutation envelopes (style file IO already done)

Already concrete in-domain: `style.listFiles`, `style.listAstroFiles`, `style.readFile`, `style.writeFile` (Phase 1), `css.variables`, `css.onChanged`.

Main already types edits via `Parameters<typeof cssVars.*>` aliases in `electron-main/style/styles.ts` (`SetVariableEdit`, `AddVariableEdit`, `MoveVariableEdit`, `MoveSectionEdit`, `SectionTitleEdit`, `RemoveSectionEdit`, `MoveHeadingEdit`, `AddSectionEdit`, `RenameVariablesEdit`). Remaining work is promoting those edit types into `shared/ipcContracts.ts` and replacing bridge `Record<string, unknown>` / `unknown[]`:

| Channel | Bridge gap |
| --- | --- |
| `css.setVariable` | `Record<string, unknown>` → `SetVariableEdit` |
| `css.addVariables` | `{ adds: unknown[] }` → `{ adds: AddVariableEdit[] }` |
| `css.moveVariables` | `{ moves: unknown[] }` → `{ moves: Array<MoveVariableEdit \| MoveSectionEdit> }` |
| `css.renameVariables` | `{ renames: unknown[] }` → rename list from `RenameVariablesEdit` |
| `css.setSectionTitle` | `Record<string, unknown>` → `SectionTitleEdit` |
| `css.removeSection` | `Record<string, unknown>` → `RemoveSectionEdit` |
| `css.addSection` | `Record<string, unknown>` → `AddSectionEdit` |
| `css.moveHeading` | `Record<string, unknown>` → `MoveHeadingEdit` |

Results are already `CssMutationResult`.

### AssetRepository — 3 remaining (surface otherwise typed)

Already concrete in-domain (9): `assets.list`, `pickUpload`, `upload`, `move`, `rename`, `delete`, `mkdir`, `dimensions`, `onChanged`.

| Channel | Bridge today | Handler shape (promote) | Source |
| --- | --- | --- | --- |
| `assets.readText` | loose | `{ rel: string }` → `{ text: string }` | `electron-main/assets/assets.ts` `assets:readText` |
| `assets.writeText` | loose | `{ rel: string; text: string }` → `{ ok: true }` | `assets:writeText` |
| `assets.getFilePath` | `(file: unknown) => string \| null` | Electron `File` / webUtils path helper — type as `File` (or host-specific) → `string \| null` | preload / bridge |

Comment in `electron-renderer/platform/ipc.ts` already notes read/write text “stay loosely typed — not used by panel migrate waves yet.”

---

## Other / not these three repositories

**47** remaining loose/partial non-callback channels sit outside Page/Style/Asset, plus **10** loose callbacks. Natural later buckets (candidates for later repos or staying as typed `ipc` helpers):

| Bucket | Examples still loose | Already concrete (stay as typed helpers / future repos) |
| --- | --- | --- |
| Project / host | `project.scaffold`, `createAstro`, `scan`, `watch`, `pending`, `close`, dialogs (result typed, request still `unknown`) | `project.createStarter` |
| Git | `commitFiles`, `fileAt`, `restoreFile`, `restoreProject`; `worktrees` partial | Most of `git.*` (info, checkout, log, merge, push, …) |
| CMS / content | `content.config`, `content.sampleEntry` | Nearly all `cms.*` and most `content.*` |
| Src / selection | `src.readText`, `writeText`, `readSymbolSource`; `selection.copy` / `src.copySelection` (same bridge method) | `src.resolvePath` |
| Dev / preview | `dev.startServer`, `stopServer`, `diagnose`, `probePage`; `preview.*` | `dev.canProbe` (local) |
| Terminal | start/resize/close/input/ack/clipboardImage + data/exit/process callbacks | — |
| Recents / native / settings | list/add/remove/refreshThumb; native copy/paste/undo/redo; `settings.get` | `recents.refreshThumb` result type exists but request still loose |
| Framework / breakpoints | — | All four breakpoints + three framework channels already concrete |
| Shell / menu / fs | — | `shell.openExternal`, `menu.on` (Phase 1); `fs.onChanged` still loose-callback |

These are **out of scope for the three Phase 4 repositories** but still on the “complete IpcSchema” map destination.

---

## AssetRepository thinness recommendation

**Recommend thin-wrapper-only for AssetRepository.**

Evidence:

1. **Small surface** — 12 `ipc.assets.*` callables total (vs Page’s ~20 and Style’s ~14 including css).
2. **Mostly typed already** — 8 of 9 invoke methods plus `onChanged` are concrete on the bridge; only `readText` / `writeText` / `getFilePath` remain.
3. **Handlers already have obvious shapes** — `electron-main/assets/assets.ts` uses `{ rel }`, `{ rel, text }`, `{ destRel, filePaths }`, etc.; promoting the last two text channels is mechanical.
4. **No serialization ownership** — Assets copies/renames files and returns list DTOs (`AssetEntry`, `AssetsListResult`); unlike Page (PageModel) or Style (cssVars edit graphs), there is little domain logic for a repository to own beyond wrapping typed `ipc.assets`.
5. Map #504 fog item (“Whether AssetRepository is thin-wrapper-only given a small IPC surface”) resolves to **yes — thin wrapper**.

PageRepository and StyleRepository justify thicker wrappers (model/edit serialisation); AssetRepository should not invent ceremony.

---

## Suggested typing order (for follow-on task tickets)

1. **Assets leftovers** (fast win; unblocks thin AssetRepository) — `readText`, `writeText`, optional `getFilePath`.
2. **Page mutations** — write/writeRaw/create/delete/move/folders first (store hot path); then import helpers + component create/usage; then `onMaybeChanged`.
3. **CSS edit envelopes** — promote `cssVars` edit types into `shared/ipcContracts.ts` (StyleRepository completeness).
4. **Other** — deferred; prioritize Git/CMS/content only when those repos are charted.

## Not verified

- Exact `PageModel` / component-create option field lists beyond what handlers destructure (cited handler payloads only).
- Call-site frequency ranking for remaining channels (Phase 1 used counts from #482; not re-run here).
- Whether `template.serializeNodes` should live under PageRepository vs a CodeDock helper (bound in Pages capability; grouped with Page for this inventory).
