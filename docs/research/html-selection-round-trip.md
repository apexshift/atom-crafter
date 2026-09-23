# Research: page-model HTML round-trip for a navigator selection

Ticket: [Research: page-model HTML round-trip for a navigator selection](https://github.com/apexshift/atom-crafter/issues/93)  
Parent: [Integrated code dock (Frontmatter / HTML / CSS / JS)](https://github.com/apexshift/atom-crafter/issues/92)  
Branch: `research/html-selection-round-trip`

## Question

For the integrated code dock’s **HTML** pane: how does AtomCrafter today turn a **selected navigator node** into editable HTML markup, and how can edited markup be parsed back into model nodes so preview, navigator, and the **settings panel** update reactively?

## Short answer

There is **no dedicated “selection ↔ HTML” API in the renderer today**. The real round-trip lives in the main-process parser:

1. **Out:** `serializeNodes([selectedNode])` in `electron/astroParser.js` turns a model subtree into markup.
2. **In:** `parseTemplate(markup)` returns `{ nodes, clean }`. Only `clean === true` is writable.
3. **Commit:** replace the selected node in the live `PageModel`, then go through the existing `usePageModel` → `persistPage` → `page:write` → `serializePage(model)` path so preview / navigator / settings all refresh from the same model.

Adjacent but **not** the HTML pane: settings-panel Content (`RichContent` / `setNodeInline`), CodeWindow for `raw`/`frontmatter` text (`setNodeText`), and `locateSelection` (disk line ranges for agents).

---

## Architecture today

```
navigator selection (selectedId)
        │
        ▼
 live PageModel node  ──serializeNodes([node])──►  markup string  (HTML pane)
        ▲                                              │
        │                                         parseTemplate
        │                                              │
        └── replace node in model ◄── {nodes, clean} ─┘
                    │
                    ▼
         usePageModel.applyMutation → dirty → scheduleSave
                    │
                    ▼
         ipc.page.write({ pagePath, model })
                    │
                    ▼
         serializePage(model) (+ writeChunks) → disk → preview reload
```

### Where the pieces live

| Concern | Symbol / path | Notes |
|---|---|---|
| Live tree types + mutations | `PageModel`, `Node`, `setProp`, `setNodeInline`, … in [`src/pageModel.ts`](../../src/pageModel.ts) | Pure; no serialize/parse |
| History + save scheduling | `usePageModel` / `applyMutation` / `flushSave` in [`src/usePageModel.ts`](../../src/usePageModel.ts) | Persist via injected `persistPage` |
| Persist IPC | `page:write` in [`electron/pages.js`](../../electron/pages.js); `writePage` in [`electron/preload.js`](../../electron/preload.js) | Serializes **whole** model |
| Template parse / serialize | `parseTemplate`, `serializeNodes`, `parsePage`, `serializePage` in [`electron/astroParser.js`](../../electron/astroParser.js) | CJS; used by main + tests |
| Text entities | `decodeEntities`, `encodeText` in [`electron/htmlText.js`](../../electron/htmlText.js) | Used by parser text nodes |
| Inline Content field only | `nodesToHtml` / `domToNodes` / `isInlineOnly` in [`src/ui/RichContent.jsx`](../../src/ui/RichContent.jsx) | DOM round-trip, not Astro template parse |
| Selection → disk lines | `locateSelection` in [`electron/astroParser.js`](../../electron/astroParser.js) | Fresh disk parse; not live dock editing |

**Gap:** `src/` never imports `serializeNodes` / `parseTemplate` / `htmlText`. Those stay in Electron main (and Vitest via `createRequire`). The HTML pane needs a **bridge** (IPC helper, or shared module the renderer can call) before it can use them. They are already exported from `astroParser` (`module.exports` includes `parseTemplate`, `serializeNodes`, `parseAttrs`, `serializeAttrs`).

---

## Outbound: selected node → markup

### Canonical path (what the dock should use)

```js
const markup = serializeNodes([selectedNode]);
```

Defined in [`electron/astroParser.js`](../../electron/astroParser.js) as:

```2804:2808:electron/astroParser.js
// Serializes a plain node list (used for standalone HTML chunk files).
function serializeNodes(nodes) {
  const lines = [];
  for (const node of nodes) serializeNode(node, '', lines);
  return lines.join('\n') + '\n';
}
```

`serializeNode` covers every model kind the navigator can hold (see node-kind table below). Chunk files already use this exact helper when writing edited `set:html` subtrees ([`electron/pages.js` `writeChunks`](../../electron/pages.js)).

**Not** byte-identical to the original source slice for that node: the serializer re-indents and may drop `source` / `attrSource` preservation once the subtree has been edited. That matches how the rest of the editor works — identity is a **full-page** `parsePage` → `serializePage` contract ([`test/roundtrip.test.ts`](../../test/roundtrip.test.ts)), not a per-selection one.

### What already exists that is *not* this path

1. **Settings Content field** — for elements/components whose children are “inline only”, [`PropsPanel`](../../src/panels/PropsPanel.jsx) mounts `RichContent`, which uses `nodesToHtml` / `domToNodes` and commits via `setNodeInline` ([`src/pageModel.ts`](../../src/pageModel.ts)). That round-trips **children of** the selection as a restricted inline subset (`INLINE_TAGS`), not the selection’s own outer tag/attributes.
2. **CodeWindow** — [`App.jsx` `openCodeWindow`](../../src/App.jsx) only opens for `frontmatter` or `kind === 'raw'` (`<style>` / `<script>`). Edits call `setFrontmatter` or `setNodeText` (raw → `node.inner`). That is the CSS/JS pane story, not structural HTML.
3. **`setNodeContent`** — replaces/updates a single text child; not markup parse.
4. **`locateSelection(absPath, indexPath)`** — re-reads disk with `parsePage(..., { locs: true })` and returns line ranges. Useful for “reveal in file”, not for live model-gated editing.

---

## Inbound: markup → model nodes

### Canonical path

```js
const { nodes, clean } = parseTemplate(editedMarkup);
if (!clean) { /* don’t write; show inline error */ }
```

`parseTemplate` ([`electron/astroParser.js`](../../electron/astroParser.js)):

- Returns `{ nodes, clean, trailingBlank? }`.
- `clean: false` means unrepresentable markup (`bail(...)`); partial `nodes` must not be trusted for write-back.
- On success, nodes get fresh ids (`makeId()` → `n1`, `n2`, …), decoded text values, typed `props` (`string` | `expr` | `bare` | `spread`), and kind-specific fields (`inner` for raw, `test`/`op` for cond, `head` for map, …).

`parsePage` wraps `parseTemplate` for a full `.astro` file (frontmatter + layout tagging + `editable: false` reason string). The HTML pane should parse a **fragment**, so `parseTemplate` is the right entry — not `parsePage`.

### Bail / failure modes (`clean: false`)

From `bail` call sites in `parseTemplate` / tag scanning:

| Failure | Bail “what” (when recorded) |
|---|---|
| Unclosed `{ … }` | `an unclosed { … } expression` |
| Unclosed `<!--` | `an unclosed <!-- comment` |
| Unclosed doctype | `an unclosed <!doctype>` |
| Stray `<` / `<>` fragment | `a stray < or a <> fragment` |
| Attrs with deeply nested `{ }` | `an attribute with deeply nested { } braces` |
| Unclosed `<style>` / `<script>` | `an unclosed <style|script> block` |
| Unclosed element/component | `an unclosed <Name> tag` |
| Nested parse failed | propagates `clean: false` |

**Dock implication:** treat `!clean` as **don’t write + inline error**.

**Caveat for UX copy:** `lastBail` (`what` / `near`) is module-private. `parsePage` surfaces it in `reason` / `bail`; `parseTemplate` alone only returns `clean: false`. A dock that wants “Found an unclosed `<div>`…” either needs a thin wrapper that exposes the bail (new small API), or falls back to a generic “markup the page model can’t represent” message.

### Additional write gates the dock should apply

These are not enforced by `parseTemplate` today; they are selection-semantics constraints for a single navigator row:

1. **Root arity** — prefer exactly **one** root node to replace the selection. `parseTemplate('<p>a</p><p>b</p>')` is `clean: true` with two roots; writing that into one slot is ambiguous (would need multi-replace or wrap). Empty/`whitespace-only` → `nodes: []`, `clean: true` — also reject for a single-node replace unless the product explicitly allows delete-via-empty.
2. **Id stability** — parsed nodes mint new ids. Preview markers and `selectedId` key off ids. On replace, **keep the selection’s id** on the new root (same pattern as `replaceWithComponent` assigning `id` / `newNodeId` in [`src/pageModel.ts`](../../src/pageModel.ts)). Decide whether descendants keep new ids (usually yes) or attempt to match by path (not implemented today).
3. **Kind / shape surprises** — e.g. selecting a `branch` serializes as **its children only** (`serializeNode` case `'branch'` writes contents with no wrapper). Parsing that markup back cannot recreate a `branch` node. Selecting `chunk-group` serializes as nothing; a `chunkFile` component serializes **self-closing without children**. Those selections need empty/disabled HTML-pane states (map #92 already flags HTML behavior per selection kind as fog).
4. **New component names** — a capitalized tag parses as `kind: 'component'`, but **does not** add imports. `changeNodeKind` / `pasteSubtree` / `replaceWithComponent` are the existing import-aware paths. HTML-pane writes that introduce unknown components will look like `dynamicTag` after a full re-read unless imports are handled.
5. **`applyMutation` error toast** — if a future mutation returns `{ toast: { kind: 'error', … } }`, [`usePageModel.applyMutation`](../../src/usePageModel.ts) shows the toast and **skips** applying the model. That is the existing “don’t write” hook for model-level refusals (used today by remove/duplicate on chunk sections).

### Committing into the live model (reactivity)

There is **no** `replaceSubtree(model, nodeId, nextNode)` export today. Closest patterns:

- `replaceWithComponent` — splices `found.list[found.index] = { … }` via private `findParentList`.
- `setNodeInline` — replaces **children** only (Content field).
- `applyMutation((model) => …)` — accepts any `(PageModel) => { model, toast? }` result.

Practical approach for the dock (implementation later, not this ticket):

1. `parseTemplate` → validate `clean` + single root.
2. Assign `root.id = selectedId` (and clear stale `source` / `attrSource` / `start`/`end` if any).
3. `applyMutation` that finds the parent list and replaces the node (new `pageModel` helper recommended so `findParentList` stays encapsulated).
4. `scheduleSave` runs → `persistPage` → `serializePage` → disk; preview, navigator, and PropsPanel all read the updated `model` / `selectedNode`.

Settings panel reactivity then falls out of existing wiring: `PropsPanel` receives `node={selectedNode}` from the model; attribute fields go through `setProp` / `setProps`. After an HTML-pane structural replace with the **same** `selectedId`, the panel shows the new tag/attrs/children without a separate sync channel.

---

## What round-trips cleanly (by kind)

Node kinds documented at the top of [`electron/astroParser.js`](../../electron/astroParser.js); exercised via `serializeNodes` ↔ `parseTemplate` in probing and by page-level tests.

| Kind | Serialize | Parse back | Notes |
|---|---|---|---|
| `element` | Yes — tag, attrs, children / void | Yes | Attr types: string / bare / expr / spread (`parseAttrs` / `serializeAttrs`). Void → `children: null`. |
| `component` | Yes — capitalized tag | Yes | Same attr model. Slot children supported. Imports **not** auto-managed on fragment parse. |
| `raw` (`style`/`script`) | Yes — attrs + `inner` verbatim | Yes | Inner is not parsed as markup. Settings can already edit attrs ([`test/raw-attrs.test.ts`](../../test/raw-attrs.test.ts)); CodeWindow edits `inner` via `setNodeText`. HTML pane would re-parse the whole tag. |
| `text` | Yes — via `textOut` / `htmlText` | Yes — `decodeEntities` into `value`; may keep `source` for entity spelling | Untouched entity spelling preserved only while `source` still matches; edits write characters + `encodeText` for `& < >` and special spaces ([`test/html-text.test.ts`](../../test/html-text.test.ts)). Navigator rarely selects pure text (Content field covers content-only children — [`src/treeSelection.js`](../../src/treeSelection.js)). |
| `comment` | `<!--…-->` or `{/*…*/}` | Yes | |
| `expr` | Verbatim `{…}` | Yes (non-map/non-cond) | |
| `map` | Structural `.map` form | Yes when recognized | |
| `cond` | Ternary / `&&` form | Yes when recognized | Children are `branch` nodes. |
| `branch` | **Contents only** | N/A as own construct | Poor HTML-pane target. |
| `raw-line` (doctype) | Yes | Yes | |
| `chunk-group` | **No-op** (synthetic) | N/A | Don’t offer HTML editing. |
| Chunk host (`chunkFile`) | Self-closing **without** children | Children live in external `.html` | Editing should target chunk contents via existing chunk write path, not the host tag alone. |

### Attributes

`parseAttrs` / `serializeAttrs` round-trip:

- `class="x"` → `{ type: 'string', value: 'x' }`
- `hidden` → `{ type: 'bare' }`
- `data-x={foo}` → `{ type: 'expr', value: 'foo' }`
- `{...rest}` → `{ type: 'spread', value: 'rest' }`

Deeply nested expression braces in attributes bail (see failures). Multi-line `attrSource` is preserved only until props are edited (`attrsAsWritten`).

### Children

Nested elements/components/text/expr/comments/maps/conds serialize recursively. Inline runs (`isInlineRun` — text + simple expr + `INLINE_TAGS`) may serialize on one line; hand-wrapped runs keep `node.source` until edited (`inlineRunUnchanged`).

---

## Save path (why preview / navigator / settings update)

1. Mutation updates `pageState.model` and sets `dirty` ([`usePageModel.applyMutation`](../../src/usePageModel.ts)).
2. `scheduleSave` (0 / 120 / 300 ms) → `persistPage(path, model)`.
3. App wires `persistPage` to `ipc.page.write` ([`src/App.jsx`](../../src/App.jsx)).
4. Main: `serializePage(model)` then `writeChunks(model)` ([`electron/pages.js`](../../electron/pages.js)).
5. Dev preview reloads from the written files; navigator rows walk `model.nodes`; settings read `selectedNode` from that model.

No separate “notify settings panel” channel is required if the HTML pane writes **through the page model** like every other edit.

Contrast: non-editable pages use `setSource` + `page:writeRaw` and skip the tree — wrong for model-gated HTML pane edits.

---

## Implications for the code-dock spec

1. **HTML pane binding** = navigator selection’s model node, serialized with `serializeNodes([node])`, not a disk slice and not `RichContent`’s HTML.
2. **Model-gated writes** = `parseTemplate` + `clean` (+ single-root + id preserve) before `applyMutation`; failures stay in the editor buffer with an inline error (mirror `applyMutation`’s error-toast short-circuit).
3. **Missing productized API** = renderer cannot call `parseTemplate`/`serializeNodes` today; spec/implementation must add a bridge (and likely `replaceSubtree` / `setNodeFromMarkup` on `pageModel`).
4. **Bail messages** = improve fragment parse error surfacing if the dock should quote `lastBail.what`.
5. **Per-kind empty states** (already fog on map #92): at least `frontmatter`, `branch`, `chunk-group`, chunk hosts, and possibly pure `text` / `expr` rows hidden from the navigator.
6. **Do not** reuse CodeWindow’s `setNodeText` for element/component markup — that only knows `raw.inner`, map head, cond test, text/expr/comment values.
7. **Settings panel** stays truthful if HTML edits update the same node id’s `name` / `props` / `children`; tag renames and attr edits in the pane are just another model write, same as `changeElementTag` / `setProp`.
8. **CSS/JS panes** remain `raw` inner text via existing `setNodeText`; HTML pane must not pretend `<style>` body is structural children (parser stores them as `kind: 'raw'`).

---

## Primary sources (checklist)

- [`electron/astroParser.js`](../../electron/astroParser.js) — `parseTemplate`, `serializeNodes`, `serializeNode`, `parseAttrs`, `serializeAttrs`, `parsePage`, `serializePage`, `locateSelection`, `bail`
- [`electron/htmlText.js`](../../electron/htmlText.js) — `decodeEntities`, `encodeText`
- [`electron/pages.js`](../../electron/pages.js) — `page:write`, `writeChunks`
- [`src/pageModel.ts`](../../src/pageModel.ts) — mutations (`setProp`, `setNodeInline`, `setNodeText`, `replaceWithComponent`, …)
- [`src/usePageModel.ts`](../../src/usePageModel.ts) — `applyMutation`, save scheduling
- [`src/ui/RichContent.jsx`](../../src/ui/RichContent.jsx) — inline-only parallel path
- [`src/App.jsx`](../../src/App.jsx) — `openCodeWindow`, PropsPanel wiring, `persistPage`
- [`src/treeSelection.js`](../../src/treeSelection.js) — which children appear as navigator rows
- Tests: [`test/roundtrip.test.ts`](../../test/roundtrip.test.ts), [`test/html-text.test.ts`](../../test/html-text.test.ts), [`test/raw-attrs.test.ts`](../../test/raw-attrs.test.ts), [`test/page-model.test.ts`](../../test/page-model.test.ts) (`setNodeContent` / `setNodeInline`)
