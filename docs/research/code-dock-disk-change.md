# Disk-change signals usable by an open Code dock buffer

**Ticket:** [#564](https://github.com/apexshift/atom-crafter/issues/564) (map [#561](https://github.com/apexshift/atom-crafter/issues/561))  
**Audited commit:** `8c19f90` (`origin/main` at branch creation)  
**Primary sources:** `electron/watch.ts`, `electron/pages.ts`, `electron/project.ts`, `electron/styles.ts`, `electron/assets.ts`, `electron/preload.ts`, `src/ipc/ipc.ts`, `shared/ipcContracts.ts`, `src/page/usePageStore.ts`, `src/panels/useComponentProperties.ts`, `src/panels/ComponentPropertiesPanel.tsx`, `src/panels/AssetsPanel.tsx`, `src/panels/CodeDock.tsx`, `src/shell/previewRecovery.ts`, `src/App.tsx`.

## Question

What file-watch or reload signals already exist that a Code dock buffer could use to implement: **reload silently when clean**, and **Keep mine / Load disk when dirty**?

Inventory `project.watch`, preview watchers, AssetsPanel refresh, `useComponentProperties` external-change coalescing, and mtime/self-write marking (`markSelfWrite`). Say what a dock buffer can already observe vs what would need adding.

## Method

1. Trace `ipc.project.watch` → main `watch:start` and list every channel Watch (or sibling writers) emit.
2. For each `*:changed` / `page:maybe-changed` channel, record payload shape, debounce, which extensions trigger it, and which renderer consumers already subscribe.
3. Compare those consumers’ clean/dirty policies to the product intent for an open dock buffer.
4. Note gaps for arbitrary `src/` text files (map #561 single-file mode) vs today’s four-pane dock / floating `CodeWindow`.

---

## Watch pipeline (main)

### Start

- Renderer opens a project → `usePageStore.openProject` calls `ipc.project.watch(projectPath)` (`src/page/usePageStore.ts`).
- Bridge maps that to `watch:start` (`electron/preload.ts` `watchProject` → `electron/watch.ts` `registerWatch`).
- Handler ignores the payload path and watches the **identity** project root (`projectRoot()`): recursive `fs.watch` on `src/`, and on `public/` when it exists.

### Self-write marking

- Writers call `markSelfWrite(absPath)` **before** touching disk (`electron/watch.ts`).
- Stamp lives in `selfWrites` for **1000ms** (`SELF_WRITE_MS`); refreshable.
- Watcher callbacks that hit a stamped path are treated as in-app and skipped for the external `*:changed` fan-out.
- Every `markSelfWrite` also coalesces `page:maybe-changed` with `external: false` (200ms timer via `notePageMayHaveChanged()`).
- There is **no mtime comparison API** exposed to the renderer; mtime appears elsewhere only for thumbs / content fingerprints (`electron/thumbs.ts`, `electron/content/contentConfig.ts`), not as a dock-facing signal.

### External fan-out from `src/` (and `public/`)

| Trigger under `src/` | Channel | Payload | Debounce | Self-writes |
| --- | --- | --- | ---: | --- |
| **Any** non-self path | `page:maybe-changed` | `{ external: true }` (no path) | 200ms coalesce | skipped |
| `.json` | `cms:changed` | `{}` | 200ms | skipped |
| media extensions (`MEDIA_EXT`) | `assets:changed` | `{}` | 200ms | skipped |
| `.css` | `css:changed` | `{}` | 200ms | skipped |
| `.astro` / `.md` / `.mdx` / `.html` | `fs:changed` | `{ files: string[] }` **absolute paths** | 150ms coalesce into a `Set` | skipped |
| other (`.ts`, `.tsx`, `.js`, …) | *(no typed file channel)* | — | — | only `page:maybe-changed` |

`public/` changes → `assets:changed` only (dotfiles ignored; self-writes skipped).

Sibling writers also **force-send** some of these when their own writes would be invisible to the watcher:

- `electron/pages.ts` `notifyStylesChanged` → `page:maybe-changed` `{ styles: true, path: pagePath }` after `.astro` `<style>` text changes.
- `electron/project.ts` CMS write/delete of pages → explicit `fs:changed` `{ files: [abs…] }` plus `cms:changed`.
- Style / asset / CMS mutations often `send('css:changed'|'assets:changed'|'cms:changed', {})` after `markSelfWrite`.

`PageMaybeChangedData` in `shared/ipcContracts.ts` is `{ external?: boolean; styles?: boolean; path?: string }`. Watch’s external nudge never fills `path`; only the style-nudge path from `pages.ts` does.

---

## Renderer consumers today

### 1. Page model hot-reload — closest “clean → silent reload” precedent

`usePageStoreEffects` subscribes to `ipc.fs.onChanged` (`src/page/usePageStore.ts`):

1. Rescan project.
2. If the open page path is in `files` (or any changed file ends with `.html`), continue.
3. If the page vanished → clear selection.
4. **If `pageState.dirty` → return (keep in-memory edits; no prompt).**
5. Else re-`pageRepo.read` and replace `pageState` (silent reload), preserving selection by tree path when possible.

This is silent-reload-when-clean, and **implicit Keep mine when dirty** — not a Keep mine / Load disk dialog.

Paths compared are absolute (`page.path` / `files[]`), matching Watch’s absolute `files`.

### 2. `useComponentProperties` — external-change coalescing + conflict reload

Wired in `ComponentPropertiesPanel` via `ipc.fs.onChanged` → file list (`src/panels/ComponentPropertiesPanel.tsx`). Hook behaviour (`src/panels/useComponentProperties.ts`):

- Ignores events whose `files` do not include the open `file` (tests use absolute paths; production `definitionPath` is also absolute).
- On match: `load('external')` — **always reloads from disk**, no dirty buffer / Keep mine UI (panel remounts via `revision` when on-disk source text differs).
- While a save is in flight (`savingRef`), matching events set `coalescedRef` and run one external reload after the save settles.
- Saves use an optimistic lock (`source` must match on-disk text); `conflict` → external reload + error message.

Useful pattern for dock buffers: **coalesce disk events across an in-flight write**, and **compare previous vs new source** before discarding UI draft state. Not a Keep/Load dialog.

### 3. AssetsPanel refresh

`AssetsPanel` lists via `assetRepo.list` and subscribes to `assetRepo.onChanged` → `ipc.assets.onChanged` (`src/panels/AssetsPanel.tsx`). On any nudge it **re-lists**; no per-file buffer, no dirty conflict UX. Same empty-payload channel feeds `AssetField` refresh.

### 4. Preview watch (`createPreviewWatch`)

Not a file-buffer signal. `App.tsx` starts `createPreviewWatch` when `devUrl` is set and wires `pageRepo.onMaybeChanged` → `watch.poke()` (`src/shell/previewRecovery.ts`):

- Purpose: recover the preview iframe after compile-error screens that lack HMR.
- On `external: true`, also `tellCanvas({ type: "avb:patch-now" })`.
- On `styles: true`, `tellCanvas({ type: "avb:reload-styles" })`.

A dock buffer should **not** treat `page:maybe-changed` as “this open file changed on disk”: it fires for every `src/` touch (and every self-write), without a reliable path for external edits.

### 5. CSS / CMS panels

`ipc.css.onChanged` / `ipc.cms.onChanged` → wholesale panel refresh (`VariablesView`, `VariablesPanel`, `CmsPanel`, `CmsView`, `ContentView`). Empty payloads; no per-file dirty conflict UX.

---

## What the Code dock / file buffers do today

### Four-pane `CodeDock` (`src/panels/CodeDock.tsx`)

- Edits **`pageState.source`** (in-memory page model), not a free-standing disk subscription.
- Local dirty = `buffer !== null`. Apply writes back through `onApplySource` → `setRawSource`.
- On `source` prop change it **clears `buffer`** unconditionally.
- Conflict UI today is only Apply-vs-canvas (`canvasSeq > loadedAtSeq` → confirm overwrite). **No disk Keep mine / Load disk.**

Interaction with page hot-reload:

| State | External `fs:changed` for open page | Effect on dock |
| --- | --- | --- |
| Page clean, dock clean | page store silent reload → new `source` | dock resets to disk (desired silent reload) |
| Page dirty | page store **skips** reload | dock keeps stale `source` (implicit Keep mine; no Load disk) |
| Page clean, **dock buffer dirty** | page store reloads → `source` changes | dock effect **discards buffer** (silent loss of dock edits) |

So the four-pane dock does **not** already implement the map’s disk-conflict product rule; it inherits page-store behaviour and can clobber a dirty dock buffer when the page model is still “clean”.

### Floating `CodeWindow` (file / import / symbol)

Opened from `App.tsx` (`openAssetFile`, `openSymbolFile`, `openImportFile`). Holds `fileText` + optional staged `codeWinBuffer`.

- **No** `ipc.fs.onChanged` / `css.onChanged` / `assets.onChanged` subscription.
- Disk edits from an external editor never refresh `fileText`.
- Non-staged asset/src paths debounce-write on every keystroke (`setAssetFileText`); staged import opens use explicit Apply (`commitCodeWin`).

This is the closest UI to map #561’s **single-file** buffer, and it currently observes **nothing** about external disk changes.

---

## What a dock buffer can already observe

| Signal | Observable today? | Enough for silent reload / Keep·Load? |
| --- | --- | --- |
| `ipc.fs.onChanged` → `{ files: abs[] }` | Yes (`ipc.fs.onChanged`) | **Only** for `.astro`/`.md`/`.mdx`/`.html` under `src/`. Match open buffer path (absolute) like page store / props panel. |
| `ipc.css.onChanged` | Yes | Nudge only — no path. Could force a re-read of an open `.css` buffer, but cannot know *which* file changed without re-reading/stat. |
| `ipc.assets.onChanged` | Yes | Listing refresh only; not text-buffer oriented (except public/ text opened in CodeWindow, which does not subscribe). |
| `ipc.cms.onChanged` | Yes | Same — empty payload. |
| `ipc.page.onMaybeChanged` | Yes | Preview/HMR recovery; **not** a per-file disk-change event for buffers. |
| `markSelfWrite` / self-write window | Main-only | Already filters app writes out of external `*:changed`. Dock Apply paths that go through existing writers inherit this; no renderer API to stamp. |
| Dirty flag patterns | Page store skips when `dirty`; props panel always reloads; CodeDock `buffer !== null` | Closest product precedent is page store’s skip; no Keep/Load dialog exists anywhere. |

**Already usable without main-process changes** for an open `.astro`/`.md`/`.mdx`/`.html` buffer:

1. Subscribe to `ipc.fs.onChanged`.
2. If `files` includes the buffer’s absolute path (normalize the same way page paths do):
   - if clean → re-read (`pageRepo` / `ipc.src.readText` / etc.) and replace buffer silently;
   - if dirty → show Keep mine / Load disk (new UI; reuse `confirmDialog` or a two-action variant).
3. Optionally mirror `useComponentProperties`: ignore events while a save/Apply is in flight, then one coalesced reload; compare text before remounting.

Self-writes of those extensions are already suppressed for ~1s after `markSelfWrite`, so Apply should not immediately echo as an external change **if** the write path stamps (page/style/src writers do today).

---

## What would need adding

1. **Path-bearing events for non-`fs:changed` text types**  
   Map #561’s src tree will open `.ts` / `.tsx` / `.js` / … and possibly `.css`. Today those only raise `page:maybe-changed` (no path) or `css:changed` (no path). Options:
   - Extend Watch so text-ish extensions also join `fs:changed`’s `{ files }` set (or a new `src:changed` with paths), or
   - Have the buffer poll/stat mtime+size on a timer / on focus (no such helper exists yet).

2. **Dock-local dirty vs page `dirty`**  
   Four-pane dock must treat `buffer !== null` as dirty for disk policy even when `pageState.dirty` is false; otherwise silent page reload wipes dock edits. Single-file mode needs the same local dirty bit (`codeWinBuffer`-style).

3. **Keep mine / Load disk UI**  
   Not present. Page store’s dirty skip is Keep-only. Props panel always Loads. Need an explicit two-choice prompt (and a decision whether Keep dismisses further events until next external change or keeps warning).

4. **Floating CodeWindow / future single-file dock subscription**  
   Wire the same listener; today it has none.

5. **Optional: populate `PageMaybeChangedData.path` for external Watch events**  
   Typed field already exists but Watch does not set it for external edits. Filling it would still be a coarse nudge (one path per coalesce burst is awkward vs `fs:changed`’s set) — extending `fs:changed` coverage is the better fit for buffers.

6. **No new sandbox / no poll-vs-watch product fork required for `.astro` pages**  
   Map “Not yet specified” asked poll vs existing `project.watch`: for path-known page-like files, **existing `project.watch` + `fs:changed` is sufficient**; poll is only a fallback if path-bearing coverage is not extended for other extensions.

---

## Implications for map #561

- **Disk change while open: reload silently if clean; if dirty, Keep mine / Load disk** is **not** implemented for dock/file buffers today.
- The **mechanism** for page-like files under `src/` already exists (`watch:start` → `fs:changed` + `markSelfWrite` filtering) and is proven by the page-store hot-reload and props-panel refresh.
- The **policy + UI** layer is what the dock must add; reuse coalescing ideas from `useComponentProperties`, not preview watch.
- For a general src-tree text buffer, plan on a **small Watch extension** (or equivalent path list) so `.ts`/`.js`/`.css` changes are observable without re-reading the whole tree on every `page:maybe-changed`.

## Non-goals / out of scope for this note

- Specifying the exact Keep/Load dialog copy or whether Load remounts CodeMirror.
- Implementing src tree or single-file mode.
- Changing preview recovery behaviour.
