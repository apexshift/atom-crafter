# Research: style-block edits → preview and styles panel

Ticket: [#94](https://github.com/apexshift/atom-crafter/issues/94) · Parent: [#92 Integrated code dock](https://github.com/apexshift/atom-crafter/issues/92)  
Branch: `research/style-block-reactivity`  
Scope: raw `<style>` node inner CSS edited via `CodeWindow` / `setNodeText` today — not the future code dock.

## Short answer

- **Live preview:** updates after a **debounced page save** (typically ~300 ms of typing idle). Path is model → disk → Astro/Vite HMR (plus an Astro-specific double-write nudge). No iframe `src` reload is required for a healthy canvas.
- **Styles panel:** **does not** re-parse that node’s CSS on every `setNodeText`. It keeps an in-memory PostCSS cache and only force-refreshes on **undo/redo** (`historyTick`) or after a **throttled background rescan** (poll 1.5 s, throttle 4 s). Panel-authored edits stay consistent because they mutate that cache first; **CodeWindow / dock-style raw edits can leave the panel stale and even overwrite the new CSS on the next panel write.**

“CSS edits update everywhere” is **not** accurate for today’s `CodeWindow` path without calling out those panel gaps.

## Entry points (today)

| Surface | What it writes | Save immediacy |
| --- | --- | --- |
| Floating `CodeWindow` on a selected `raw` `<style>` | `setNodeText(codeWin.targetId, value)` | Default debounce **300 ms** (`immediate` omitted) |
| Props / settings “text” for the same node | `onSetText` → `setNodeText(selectedId, value, …)` | Same default |
| Styles panel property edits | `writeEmbedDoc` → host `writeStyleNode` → `setNodeText(…, immediate \|\| 'live')` | **`live` ≈ 120 ms** while scrubbing; **immediate** on commit |

`openCodeWindow` only opens CSS mode when `selectedNode.kind === 'raw'` and `name === 'style'` (`App.jsx`).

## Propagation path (symbols)

### 1. Model mutation

```
CodeWindow.onChange
  → App setNodeText(targetId, value)
    → usePageModel.setNodeText
      → applyMutation(setNodeTextModel, { coalesceKey: `text:${nodeId}`, immediate? })
        → pageModel.setNodeText: for kind === 'raw', draft.inner = value
        → setPageState({ model, dirty: true })
        → scheduleSave(immediate ?? false)
```

Sources: `src/ui/CodeWindow.jsx`, `src/App.jsx` (`codeWin` / `onChange`), `src/usePageModel.ts` (`setNodeText`, `applyMutation`, `SAVE_DELAY`), `src/pageModel.ts` (`setNodeText`).

`applyMutation` pushes undo history (coalesced under `text:${nodeId}`) and updates React `pageState.model` **synchronously**. It does **not** bump `historyTick` (that counter is only incremented in `undo` / `redo`).

### 2. Persist to disk

```
scheduleSave → flushSave → persistPage(path, model)
  → ipc.page.write → electron/pages.js page:write
    → writePageText(abs, serializePage(model))
```

`serializePage` / `serializeNode` emit the raw `<style…>…inner…</style>` from the model (`electron/astroParser.js`).

`writePageText` (`electron/pages.js`):

1. `markSelfWrite` + `fs.writeFileSync` the `.astro` file.
2. If the file text contains `<style`, schedule a **second identical write ~150 ms later** (`STYLE_NUDGE_MS`). Comment in-file: Astro’s dev transform for `?astro&type=style` can serve **one edit behind**; the nudge flushes the stale module so the canvas is not stuck showing the previous CSS.

### 3. Live preview / canvas

Healthy canvas path (no full iframe remount):

1. Disk change → Vite/Astro HMR.
2. Injected morph client listens for `import.meta.hot.on('avb:page-changed', update)` and `postMessage` `avb:patch-now` (`electron/morphClient.js`).
3. App also listens `ipc.page.onMaybeChanged` to poke preview-recovery probes; **app’s own** writes are stamped self-writes so the FS watcher does not treat them as `external` (external changes additionally force `avb:patch-now` when HMR may be quiet) — `App.jsx` + `electron/watch.js`.

`PreviewPane` keeps a stable iframe `src` (`devUrl + route`); `refreshKey` is for recovery/manual refresh, not per keystroke.

**What already updates reactively (preview):** after save + HMR/nudge, rendered CSS on the canvas tracks the new `<style>` inner text. Latency ≈ typing debounce (300 ms from CodeWindow) + write + Astro transform (+ optional 150 ms nudge). Style-panel live writes use the shorter `live` delay (120 ms).

### 4. Styles panel host bridge

```
StylePanel (src/panels/StylePanel.jsx)
  → setHost({ nodes: model.nodes, writeStyleNode, historyTick, … })
  → EmbedEditor (style-panel) reads getHost() via webflow.ts adapters
```

`styleSources()` walks `host.nodes` for `kind === 'raw' && name === 'style'` and builds origins `{ kind: 'node', nodeId }` (`src/style-panel/lib/webflow.ts`).

`readSource` for a node origin returns **live** `nodeById(…)?.inner` from the host. `loadEmbedDocs` / `rebuildAndStore` re-parse that text into PostCSS regions held in `docsRef` / `persistedScan`.

Panel **writes** go the other way:

```
writeEmbedDoc(doc, live?)
  → serializeDoc(doc)          // from in-memory PostCSS AST, not from CodeWindow
  → host.writeStyleNode(nodeId, code, !live)
    → App onWriteStyleNode → setNodeText(nodeId, css, undefined, immediate || 'live')
```

Committed panel edits then `refreshDerived()` (rebuild rules from `docsRef`). Live scrub writes skip that refresh (value-only).

## What already updates reactively

| Consumer | On `CodeWindow` / `setNodeText` for `<style>` |
| --- | --- |
| React page model / navigator selection of that node | Immediate (`inner` on the new model root) |
| CodeWindow value | Immediate (controlled from `codeWinNode.inner`) |
| Disk / undo stack | Debounced save; coalesced history under `text:${id}` |
| Preview iframe CSS | After save + HMR (+ Astro style nudge) — **yes**, without remounting |
| Styles panel field values / matched rules / selector chips driven by **cached** `docsRef` | **Not immediately** |
| Styles panel after undo/redo of the same edit | **Yes** — `historyTick` → `backgroundRefresh({ now: true })` |
| Styles panel eventually (no undo) | Only via interval `backgroundRefresh` (see gaps) |

Host `onHostChange` **does** fire when `StylePanel` pushes a new `model.nodes` reference, but EmbedEditor’s listeners only act on:

- stylesheet **file list** signature changes,
- `historyTick` changes,
- authored/rendered **class** signature changes (re-resolve selectors; does **not** re-read CSS source),

not on “`<style>` inner text changed.”

## Gaps the code-dock spec must call out

1. **No dedicated invalidation for raw CSS text edits**  
   `historyTick` is documented and wired as the “something rewrote files/model under the panel” signal, but only undo/redo bump it. A dock that only calls `setNodeText` inherits the same hole as `CodeWindow`.

2. **Stale PostCSS cache (correctness, not just UI lag)**  
   Panel edits serialize **`docsRef`**, not a fresh read of `node.inner`. If the dock/CodeWindow changes CSS and the user then edits a property in the styles panel **before** a successful `rebuildAndStore`, `writeEmbedDoc` can **write the old AST back** over the dock’s text. Polling is not a guarantee: `backgroundRefresh` no-ops unless `now`, or `Date.now() - lastScanAtRef >= BG_REFRESH_THROTTLE_MS` (**4000 ms**), and the designer sync interval is **1500 ms** (`EmbedEditor.tsx`).

3. **“Update everywhere” needs an explicit sync contract**  
   Spec options (pick one in `/to-spec`; research does not decide):
   - After dock CSS `onChange` (or on idle), bump the same signal as undo (`historyTick` or a dedicated `cssTick`) so EmbedEditor runs `backgroundRefresh({ now: true })`.
   - Or route dock CSS through the panel write/read pipeline (`writeEmbedDoc` / invalidate `docsRef` / `refreshDerived`) so AST and model stay one source of truth.
   - Or block/disable styles-panel writes to a node whose dock doc is dirty until rescan completes.

4. **Preview already depends on save, not on in-memory model alone**  
   Saying “live through the page model” is true for state, but the **canvas** only moves after `persistPage` + HMR/nudge. Dock should keep the existing save delay semantics (`false` / `live` / `true` in `SAVE_DELAY`) and not assume iframe remount. Astro’s style double-write remains part of the preview story for in-file `<style>` blocks.

5. **Asymmetry with panel-originated CSS**  
   Panel → model → preview is already consistent (AST updated, then `setNodeText`, then save). Dock/CodeWindow → model → preview is fine; dock/CodeWindow → **panel UI** is the weak link. Map note “styles panel (CSS) … all update” overstates current behavior unless the sync contract above is in the dock spec.

6. **Out of scope reminders (related but not this path)**  
   - Editing a **linked `.css` file** via `CodeWindow` `kind: 'file'` uses `setAssetFileText` / `ipc.style.writeFile`, not `setNodeText`; panel refresh for files is also poll/undo-driven except `onDocsReloaded` after panel undo of stylesheet commands.
   - Other components’ `<style is:global>` come from `host.astroFiles` disk reads, not the open file’s model.

## Spec wording suggestion

> CSS pane edits must update the page model via `setNodeText` (same as today’s `CodeWindow`) so preview continues to follow debounced `persistPage` + HMR/Astro style nudge. Separately, the styles panel’s embed document cache must be invalidated or refreshed on those edits (today only undo/redo force an immediate rescan); without that, panel fields can lag by seconds and panel writes can clobber dock CSS from a stale PostCSS AST.

## Primary sources

| Path | Role |
| --- | --- |
| `src/ui/CodeWindow.jsx` | Floating editor UI |
| `src/App.jsx` | `openCodeWindow`, `CodeWindow` `onChange` → `setNodeText`; `onWriteStyleNode`; `StylePanel` host props; preview recovery / `onMaybeChanged` |
| `src/usePageModel.ts` | `setNodeText`, `applyMutation`, `scheduleSave` / `SAVE_DELAY`, `historyTick` on undo/redo only |
| `src/pageModel.ts` | `setNodeText` → `raw.inner` |
| `src/panels/StylePanel.jsx` | `setHost({ nodes, writeStyleNode, historyTick, … })` |
| `src/style-panel/lib/host.ts` | Host state + `onHostChange` |
| `src/style-panel/lib/webflow.ts` | `styleSources`, `readSource`, `writeEmbedDoc`, `loadEmbedDocs` |
| `src/style-panel/EmbedEditor.tsx` | `docsRef`, `backgroundRefresh`, `BG_REFRESH_THROTTLE_MS`, `historyTick` listener, poll |
| `electron/pages.js` | `page:write`, `writePageText` + Astro style nudge |
| `electron/astroParser.js` | `serializePage` / raw `<style>` emit |
| `electron/morphClient.js` | HMR / `avb:patch-now` canvas patch |
| `electron/watch.js` | `markSelfWrite`, `page:maybe-changed` |
