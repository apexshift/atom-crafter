# Redundant test inventory

Research for [Redundant test inventory](https://github.com/apexshift/atom-crafter/issues/72) (map [#69](https://github.com/apexshift/atom-crafter/issues/69)).

Branch: `research/redundant-test-inventory`.

## Hygiene bar

Delete **only** when a test asserts the **same behavior** as another with **no extra edge**. Prefer KEEP when unsure. Do not rewrite the suite or drop coverage to greenwash.

Examples from the map lock:

- Pre-seam `window.avb` / preload **existence** static checks superseded by `test/bridge.test.ts` and `test/ipc-*.test.ts`.
- Overlapping page-model coverage (pure `pageModel` outcomes re-asserted through `usePageModel` with no hook-specific edge).

## Primary sources reviewed

| Path | Role |
|------|------|
| [`test/bridge.test.ts`](../../test/bridge.test.ts) | Static seam seal: renderer `ipc.*` call sites ↔ `src/ipc.ts` keys; every preload expose ↔ ipc wrapper; every preload invoke channel ↔ `ipcMain.handle`. |
| [`test/ipc-*.test.ts`](../../test/) | Runtime Result normalisation, subscriptions, sync wrappers, and `ipcFake` factories per domain. |
| [`test/page-model.test.ts`](../../test/page-model.test.ts) | Pure `pageModel` mutation outcomes, edges, toasts-as-data, public-seam export guard. |
| [`test/page-model-produce.test.ts`](../../test/page-model-produce.test.ts) | `producePageModel` helper: no input mutation + DEV freeze. |
| [`test/use-page-model.test.ts`](../../test/use-page-model.test.ts) | Hook: history, coalesce, persist scheduling, toast/selection wiring, plus a mutations block. |
| Grep for `window.avb` / preload `invoke(` static checks under `test/` | Find pre-seam leftovers vs seam-owned coverage. |

Related layers that look similar but are **not** the same subject: capability register suites (`test/git.test.ts`, `test/assets.test.ts`, `test/content.test.ts`, `test/pages.test.ts`, `test/project.test.ts`, `test/dev.test.ts`, `test/styles.test.ts`, `test/watch.test.ts`) exercise main-process modules; `ipc-*` exercises the renderer seam.

---

## DELETE

Conservative list. Granularity is the named `test(...)` (or the named assertion slice). **Do not delete files wholesale** unless every case inside is listed.

| Target | Rationale |
|--------|-----------|
| `test/use-page-model.test.ts` → `setProps writes several props in one result` | Same happy-path tree outcome as `pageModel — setProps` / `writes several props in one result`; no dirty/history/toast edge. |
| `test/use-page-model.test.ts` → `renameProp renames an attribute in place` | Same as `pageModel — renameProp` happy path; no hook edge. |
| `test/use-page-model.test.ts` → `setNodeText sets a text node value` | Same as `pageModel — setNodeText` happy path; no hook edge. |
| `test/use-page-model.test.ts` → `setComment inserts a comment node above the target` | Same as `pageModel — setComment` insert happy path; no hook edge. |
| `test/use-page-model.test.ts` → `setFrontmatter extracts imports and leftover code` | Same as `pageModel — setFrontmatter` happy path; no hook edge. |
| `test/use-page-model.test.ts` → `setExtraFrontmatter writes the non-import code` | Same as `pageModel — setExtraFrontmatter` happy path; no hook edge. |
| `test/use-page-model.test.ts` → `moveNode places the node in the given parent` | Same as `pageModel — moveNode` placement happy path; toast/history covered elsewhere in this file. |
| `test/use-page-model.test.ts` → `duplicateNode inserts a clone after the source` | Same clone-placement outcome as `pageModel — duplicateNode`; selection edge kept separately (`selects the inserted clone`). |
| `test/use-page-model.test.ts` → `changeElementTag switches the tag` | Same as `pageModel — changeElementTag` happy path; no hook edge. |
| `test/use-page-model.test.ts` → `changeNodeKind promotes an element using insertables` | Same as `pageModel — changeNodeKind` promote happy path; no hook edge. |
| `test/use-page-model.test.ts` → `toggleElseBranch adds an else branch` | Same as `pageModel — toggleElseBranch` add-else happy path; no hook edge. |
| `test/use-page-model.test.ts` → `setNodeContent sets the first text child` | Same as `pageModel — setNodeContent` happy path; no hook edge. |
| `test/use-page-model.test.ts` → `setNodeInline replaces children` | Same as `pageModel — setNodeInline` happy path; no hook edge. |
| `test/use-page-model.test.ts` → `changeLayout wraps the page in a layout component` | Same as `pageModel — changeLayout` wrap happy path; no hook edge. |
| `test/close-project.test.ts` → preload existence expects inside `what main does with it` (`closeProject: invoke('project:close')` / `pendingProject: invoke('project:pending')`) | Pure bridge-surface existence; already sealed by `bridge.test.ts` (expose ↔ wrapper ↔ handler). **Keep** the rest of that test (menu + `main.js` cleanup/reload/pending consumption). |

---

## KEEP

Near-misses and primary coverage that must stay. When a case looks overlapping, the extra edge is named.

### Seam / bridge / ipc

| Target | Rationale |
|--------|-----------|
| `test/bridge.test.ts` (all cases) | Canonical static contract; supersedes ad-hoc preload existence checks. |
| `test/ipc-page.test.ts` | Runtime Result + subscription + fakes for page domain — not what bridge static-scans. |
| `test/ipc-project.test.ts` | Runtime Result paths including `pending` / `close` — behavior, not existence. |
| `test/ipc-assets-src-style.test.ts` | Assets/src/style Result + sync `getFilePath` + subscriptions. |
| `test/ipc-cms-content.test.ts` | CMS/content Result + `onChanged` + fakes. |
| `test/ipc-css-vars.test.ts` | CSS Result + `onChanged` + fakes. |
| `test/ipc-git-preview.test.ts` | Git/preview Result + fakes. |
| `test/ipc-dev-terminal.test.ts` | Dev/terminal Result, `canProbe`, fire-and-forget, subscriptions. |
| `test/ipc-utility.test.ts` (incl. `reads window.avb.platform`) | Platform typed read + utility domains; not a static expose inventory. |
| Capability suites (`git`/`assets`/`content`/`pages`/`project`/`dev`/`styles`/`watch`.test.ts) | Main-process register/cleanup/sibling bounds — different layer from `ipc-*`. |
| `test/undo-reach.test.ts` → `the bridge exposes native undo/redo` | Beyond existence: asserts `main.js` handlers call `webContents.undo/redo`. |
| `test/undo-reach.test.ts` (handler / panel recording cases) | App menu wiring and panel `writeWithUndo` / `onRecordUndo` — not covered by bridge/ipc. |
| `test/close-project.test.ts` (behavioral cases + non-preload asserts in `what main does with it`) | Close/open orchestration and host cleanup sequence. |
| Preload **behavior** static checks (`canvas-click`, `computed-color`, `spacing`, `gap-bands` extract) | Assert specific preload logic strings, not “method is exposed”. |

### Page model

| Target | Rationale |
|--------|-----------|
| `test/page-model.test.ts` (all cases) | Source of truth for pure mutation edges (missing node, refusal toasts, loop/slot/import edges, etc.). |
| `test/page-model-produce.test.ts` (both cases) | Tests the shared Mutative helper module itself; freeze via `setProp` in `page-model.test.ts` only proves one call path uses it. |
| `test/page-model.test.ts` → `does not mutate the input model` (setProp **and** insertNode) | Same *property*, different mutation producers — keep both. |
| `test/use-page-model.test.ts` → `writes a prop onto the named node` (`usePageModel — setProp`) | Single wiring smoke that the hook delegates; KEEP rather than drop the only setProp path through the hook. |
| `test/use-page-model.test.ts` → undo / redo / historyTick / coalesce / history cap / pushCommand / canUndo·canRedo | Hook-owned history semantics; page-model has no undo stack. |
| `test/use-page-model.test.ts` → persistPage / flushSave / setSource / persist on undo·redo | Injected persist scheduling — not in `page-model.test.ts`. |
| `test/use-page-model.test.ts` → `surfaces a moveNode toast through showToast` | Hook edge: toast data → `showToast` spy. |
| `test/use-page-model.test.ts` → `applies suggestedNextId from removeNode…` | Hook selection wiring. |
| `test/use-page-model.test.ts` → `refused removeNode surfaces the error toast and leaves the tree` | Hook edge: error toast + dirty left false (not just pure refusal). |
| `test/use-page-model.test.ts` → `selects the inserted clone` | Selection side effect after `duplicateNode`. |
| `test/use-page-model.test.ts` → `applyMutation` / `dropPageHistory` | Hook API surfaces with no pure-model twin. |

### Explicit non-duplicates (do not delete to “clean up”)

| Target | Rationale |
|--------|-----------|
| `test/popover-dropdown.test.ts`, `test/field-focus.test.ts` (skipped Electron needs) | Placeholders for layout/focus realities jsdom cannot cover — not redundant of jsdom suites. |
| `test/sound.test.ts` vs `test/panel-sound.test.ts` | Synth/graph vs which panels are sound scopes. |
| `test/vars-view.test.ts` / `vars-panel.test.ts` / `css-vars.test.ts` / `ipc-css-vars.test.ts` | Panel UX vs stylesheet reader vs seam Result — three layers. |
| `test/welcome.test.ts` vs `test/app-renders.test.ts` | Welcome cards/refresh vs App hook TDZ smoke. |
| `test/history-panel.test.ts` vs `test/git-history.test.ts` | Copy helpers vs real `git log` parsing. |
| UI pairs (`gap-bands`/`gap-hover`, `opened-class`/`opened-click`, `binding`/`insert-binding`, `focus`/`field-focus`) | Distinct modules or distinct interaction edges. |

---

## Out of scope / not recommended

- Deleting entire `use-page-model.test.ts` or collapsing it into `page-model.test.ts`.
- Dropping capability suites because `ipc-*` exists (or the reverse).
- Aggressive suite rewrites, merging files, or removing skipped Electron tests to improve the green rate.
- Inventing a new `window.avb` ban test here — map #69 already tracks C2 enforcement as a later wave.

## Suggested follow-on (implement, not this ticket)

1. Remove the 14 DELETE rows in `use-page-model.test.ts` `usePageModel — mutations` (keep `refused removeNode…`).
2. Drop only the two preload-existence expects from `close-project.test.ts` `what main does with it`.
3. Re-run `pnpm test` / `npm test`; no other files required for this hygiene pass.
