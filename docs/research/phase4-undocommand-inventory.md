# Phase 4: UndoCommand mutation inventory

> **Superseded by [#688](https://github.com/apexshift/atom-crafter/issues/688)** — the history stack now stores only `UndoCommand`s (model/source snapshot entries removed).

Research for [#507](https://github.com/apexshift/atom-crafter/issues/507), part of map [#504](https://github.com/apexshift/atom-crafter/issues/504). Findings only; no decisions. Repo claims cite files at commit `7409752`.

## Glossary (do not conflate)

| Term | Meaning here | Source |
| --- | --- | --- |
| **Command** | Shortcut-registry unit (id + bindings + handler). | `CONTEXT.md` § Keyboard shortcuts |
| **UndoCommand** | Mutation history object `{ label?, coalesceKey?, undo, redo }`. | `src/page/usePageModel.ts` (`UndoCommand`); mirrored in `src/style-panel/lib/host.ts` |
| **CommandRegistry** | Thin invoke wiring over `SHORTCUTS` for the palette — not a registry of UndoCommands. | map `#504` |

Older programme notes (retired `docs/arch/rearchitecture.html` § Phase 4) said “Command” for the mutation object; treat that as pre-glossary wording. This note always means **UndoCommand** for undo entries.

## How undo works today

One stack lives in `usePageModel` (`historyRef.past` / `.future`). Entries are three kinds (`src/page/usePageModel.ts`):

1. **`model` / `source` snapshots** — pushed by `pushHistory` from `applyMutation` and `setSource`. Undo restores the previous page model or raw source string and schedules save. **Not** an `UndoCommand` object.
2. **`cmd` entries** — pushed by `pushCommand(UndoCommand)`. Undo/redo call the command’s own async `undo` / `redo` (typically rewrite files).

Shared coalesce window: `COALESCE_MS = 800`. Same `coalesceKey` within 800 ms collapses into one step (snapshots keep the oldest state; commands keep the oldest `undo` and replace `redo` / `label` with the newest). Cap: `HISTORY_CAP = 100`.

Wiring from App: `onRecordUndo={pushCommand}` to Style / Assets / Variables / CMS; canvas store `wire({ pushCommand, showToast })` (`src/App.tsx`).

---

## 1. Mutation table

**`has UndoCommand?`** = yes only when an entry of kind `cmd` is recorded via `pushCommand` / `onRecordUndo` / `recordUndo`. Snapshot undo via `applyMutation` / `setSource` is **no** in that column (noted under Mechanism).

### Page-model domain

| Mutation path | has UndoCommand? | Mechanism | Notes / source |
| --- | --- | --- | --- |
| `setProp` / `setProps` / `renameProp` | no | snapshot via `applyMutation` | coalesce `prop:…` / `props:…`; `usePageModel.ts` |
| `setNodeText` / `setComment` / `setNodeContent` / `setNodeInline` | no | snapshot | coalesce `text:` / `comment:` / `content:`; style `<style>` node writes use `setNodeText` from `onWriteStyleNode` (`App.tsx`) |
| `setFrontmatter` / `setExtraFrontmatter` | no | snapshot | coalesce `frontmatter` |
| `moveNode` / `removeNode` / `duplicateNode` | no | snapshot | structural; no coalesce key |
| `changeElementTag` / `changeNodeKind` / `toggleElseBranch` / `changeLayout` | no | snapshot | structural |
| `setSource` (raw / non-editable code dock) | no | snapshot | coalesce `raw-source` |
| App: insert component / element / astro asset / paste / unlink / addClass / setSrcAssetProp / replaceWithComponent / ensureCollectionQuery / removeDeadQueries | no | snapshot via `applyMutation` | `App.tsx` call sites |
| Style panel `<style>` node write (`writeStyleNode` → `setNodeText`) | no | snapshot (intentional) | `embed-sources.ts` skips `recordUndo` for `origin.kind === 'node'` — “page model already snapshots” |
| Convert-to-component: `ipc.component.create` then `replaceWithComponent` | no* | page replace = snapshot; **new file has no undo** | `createComponentFromSelection` — undoing restores the inline markup but leaves the created file on disk |

\*Page half is covered by snapshots; file half is a gap (debt).

### Stylesheet domain

| Mutation path | has UndoCommand? | Mechanism | Notes / source |
| --- | --- | --- | --- |
| Style panel stylesheet / component CSS file write (`writeEmbedDoc` file/astro) | **yes** | `getHost().recordUndo` → `pushCommand` | label `styles in ${label}`; coalesce `css:${path}`; `embed-sources.ts` |
| Variables: set value / move / add / retitle / section add·delete | **yes** | `writeWithUndo` → `onRecordUndo` | file before/after patch; coalesce `var:${file}:${name}` for values; `VariablesView.tsx` |
| Variables: rename (incl. group rename) | **yes** | inverse rename list via `onRecordUndo` | not a file-text patch; `VariablesView.tsx` |
| Breakpoints: set base / pause / delete | **yes** | `runBreakpointAction` → canvas `pushCommand` | multi-file CSS + `breakpoints.json`; labels `set base breakpoint` / `pause breakpoint` / `delete breakpoint` |
| Breakpoints: add / rename / reorder / icon / maxWidth (`updateBreakpoints`) | **no** | `ipc.breakpoints.write` only | `useCanvasStore.updateBreakpoints` ← `BreakpointManagerPopover.commit`; no history entry |
| Code-dock staged CSS save (`commitCodeWin` `writeMode === 'style'`) | **no** | `ipc.style.writeFile` | `App.tsx` — no `pushCommand`, no `bumpHistoryTick` |
| Code-dock staged page raw save (`writeMode === 'page'`) | **no** | `ipc.page.writeRaw` | same; page/style-adjacent |

### Other domains (persistent, outside page-model + stylesheet beachhead)

| Mutation path | has UndoCommand? | Mechanism | Notes / source |
| --- | --- | --- | --- |
| Assets: move / rename | **yes** | `onRecordUndo` | `AssetsPanel.tsx` |
| Assets: upload / pickUpload / mkdir / delete→Bin | **no** | IPC only | delete intentionally relies on OS Bin, not app undo |
| CMS collection item edit (`CmsView.flush`) | **yes** | `onRecordUndo` | coalesce `cms:${rel}`; content data before/after |
| CMS `setMeta` (declared field types) | **no** | `ipc.cms.setMeta` | schema chrome; may pair with a `commit` that *does* undo data |
| CMS create / delete collection | **no** | IPC | `CmsPanel` / `deleteCollection` |
| Content collections (`ContentView.save`) | **no** | `ipc.content.writeEntry` | **no `onRecordUndo` prop wired** in `App.tsx` |
| Component prop schema (`useComponentProperties.save` / `rename`) | **no** | `editComponentProperties` → source rewrite | no undo seam |
| Framework settings persist | **no** | `ipc.framework.write` / `remove` | `FrameworkPanel.tsx` |
| Pages / folders create·delete·move·rename | **no** | `ipc.page.*` | project tree, not open-page model |
| Code-dock streaming asset/src text (`setAssetFileText`) | **no** | debounced `writeText` | non-style files |
| Code-dock staged `src` save | **no** | `ipc.src.writeText` | `commitCodeWin` else branch |

---

## 2. Beachhead enforcement list (must fix this phase)

Phase 4 beachhead (`#504`): **page-model and stylesheet writes go through UndoCommand**; remaining gaps become tracked debt.

### Already correct beachhead examples (preserve)

1. **Stylesheet EmbedEditor writes** — `writeEmbedDoc` → `recordUndo` with coalesce `css:${path}` (`embed-sources.ts`).
2. **Variables CSS edits** — `writeWithUndo` / rename inverse (`VariablesView.tsx`).
3. **Engine breakpoint actions** — `runSetBase` / `runPauseToggle` / `runDeleteBreakpoint` → `pushCommand` (`runBreakpointAction.ts` + `useCanvasStore`).
4. **Page-model edits** — today use **snapshot** history via `applyMutation` / `setSource`, not `UndoCommand` objects. They *are* on the shared undo stack and must keep working. Unifying them onto literal `UndoCommand` entries is a design choice (see Open questions); do **not** break snapshot coalesce keys while enforcing the beachhead.

### Must fix (page / stylesheet persistent writes with **no** undo entry)

| # | Gap | Why beachhead | Suggested direction (non-binding) |
| --- | --- | --- | --- |
| B1 | `commitCodeWin` style (`ipc.style.writeFile`) | Stylesheet write bypasses `pushCommand` | Capture before text; `pushCommand` with coalesce `css:${absPath}`; call `bumpHistoryTick` so Style panel reloads (`usePageModel` comment on `#102`) |
| B2 | `commitCodeWin` page (`ipc.page.writeRaw`) when editing an `.astro` as a file | Page source write outside `setSource` / `applyMutation` | Same pattern as B1, or route through `setSource` when the file is the open page |
| B3 | `updateBreakpoints` (add / rename / reorder / icon / width) | Persists style-system config with no history; engine siblings already push UndoCommands | Emit UndoCommand restoring previous `breakpoints.json` (CSS unchanged for these ops) |

### Patterns the beachhead must preserve

| Pattern | Where | Detail |
| --- | --- | --- |
| Coalesce window 800 ms | `pushHistory` + `pushCommand` | Typing / scrub bursts → one undo step |
| `coalesceKey` shapes | page + style | `prop:`, `text:`, `content:`, `frontmatter`, `raw-source`, `css:${path}`, `var:…`, `cms:…` |
| Command coalesce semantics | `pushCommand` | Keep first `undo`, replace `redo` + `label` |
| Style node vs file split | `writeEmbedDoc` | Node → page snapshot; file → UndoCommand |
| `dropPageHistory` | page open/switch | Drops model/source snapshots; **keeps** `cmd` entries |
| `historyTick` / `bumpHistoryTick` | undo/redo + external CSS | Style panel must re-read PostCSS cache after file rewrites |

---

## 3. Debt list (tracked after beachhead; not blocking Phase 4 close)

| ID | Gap | Domain | Severity note |
| --- | --- | --- | --- |
| D1 | Assets upload / mkdir (no undo); delete uses OS Bin only | other | Move/rename already UndoCommand |
| D2 | ContentView entry writes — no `onRecordUndo` | other | CMS JSON collections already undo |
| D3 | CMS create/delete collection; `setMeta` alone | other | |
| D4 | Component prop-schema save/rename | other (source) | Definition-side; separate from instance `setProp` snapshots |
| D5 | Framework write/remove | other | |
| D6 | Pages/folders/components project-tree CRUD | other | |
| D7 | `createComponentFromSelection` / blank create — new file not reverted by page snapshot undo | page + other | Hybrid |
| D8 | Code-dock asset/src streaming + staged src saves | other | |
| D9 | Dual `UndoCommand` type copies (`usePageModel.ts` vs `host.ts` vs local aliases in Variables/Cms) | infra | Drift risk; not a missing undo |
| D10 | Whether page-model should migrate from snapshots to `UndoCommand` objects | page | Map wording says “through UndoCommand”; today snapshots satisfy undo UX but not the type |

---

## 4. Call-site map (quick index)

| Seam | Role |
| --- | --- |
| `usePageModel.pushCommand` | Records `UndoCommand` |
| `usePageModel.applyMutation` / `setSource` | Records snapshots |
| `StylePanel` `onRecordUndo` → host `recordUndo` | Style file UndoCommands |
| `VariablesView` / `CmsView` / `AssetsPanel` `onRecordUndo` | Panel → `pushCommand` |
| `useCanvasStore` engine actions | Breakpoint UndoCommands |
| `App.tsx` `applyMutation(...)` | Structural page mutations |

---

## Not verified

- Runtime confirmation that Style panel stale-AST bug returns if `commitCodeWin` omits `bumpHistoryTick` (inferred from `#102` comment only).
- Whether every `BreakpointManagerPopover` field change always hits `updateBreakpoints` (read path says yes via `onChange` → `commit`).
- Full EmbedEditor op list beyond `writeEmbedDoc` (assumed all stylesheet persistence goes through that write).

## Open questions (for map / later tickets)

1. Does Phase 4 beachhead **require** migrating page-model snapshots onto `UndoCommand`, or is “on the shared undo stack via `applyMutation`” enough?
2. Should code-dock CSS saves share coalesce key `css:${path}` with Style panel writes so a scrub + dock edit collapse correctly?
3. Is breakpoint metadata (B3) in beachhead scope or debt? It is not stylesheet text, but it is the same subsystem as engine actions that already push UndoCommands.
