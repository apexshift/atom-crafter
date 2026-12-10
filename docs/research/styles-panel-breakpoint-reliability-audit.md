# Styles Panel & Breakpoint Manager — Reliability & Honesty Audit

**Engagement framing:** Theoretical next refactor for Atom Crafter — make the Styles Panel and Breakpoint Manager *super reliable and honest*.  
**Audited:** 2026-11-10  
**Audited commit:** `2fc1d55bdcced0f4f1e6d227de13e179b76a8fa9` (`origin/main` at audit time; matches prior claim-path research [#779](https://github.com/apexshift/atom-crafter/issues/779)).  
**Audience:** Product + engineering — this document is intended to be sliced into a parent map issue and child tickets.  
**Method:** Primary-source reading of code, tests, ADRs, `CONTEXT.md`, and related research notes. Findings cite owning files/functions. Recommendations are ticket-shaped; they are **not** locked product decisions.

**Primary sources**

| Area | Paths |
|---|---|
| Style panel host / store | `electron-renderer/panels/StylePanel.tsx`, `src/style-panel/README.md`, `useStyleStore.ts`, ADR-0010 / 0011 / 0012 |
| Style engine | `src/style-panel/lib/style-model.ts`, `lib/css.ts`, `lib/cascade.ts`, `lib/resolved.ts`, `lib/computed-style.ts`, `lib/native-styles.ts`, `lib/embed-sources.ts`, `lib/responsive-indicator.ts` |
| Write path | `useStyleWrites.ts`, `useRuleEdits.ts`, `useStyleContexts.ts`, `useBreakpointDots.ts` |
| Breakpoints | `shared/breakpoints.ts`, `electron-main/style/breakpoints.ts`, `electron-renderer/features/style-panel/breakpoints/*`, `electron-renderer/canvas/activeBreakpoint.ts`, `electron-renderer/canvas/useCanvasStore.ts` |
| Manager UI | `electron-renderer/features/style-panel/BreakpointManagerPopover.tsx`, `PreviewPane.tsx` (canvas chrome) |
| Prior research | issue [#779](https://github.com/apexshift/atom-crafter/issues/779). `docs/research/claim-model-block-paths.md` is not in this repo. Wayfinder prompt `docs/app/wayfinder/phase-2/2.2-responsive-indicator-dots-style-properties.md` |
| Vocabulary | `CONTEXT.md` — Breakpoint / Active / Editing / Responsive control indicator |
| Tests | `test/style-panel/style-model.test.ts`, `native-styles-breakpoints.test.ts`, `run-breakpoint-action.test.ts`, `breakpoint-*.test.*`, `responsive-indicator*.test.*`, `breakpoint-write-sync.test.ts` |

Related shipped work: [#210](https://github.com/apexshift/atom-crafter/issues/210) list, [#211](https://github.com/apexshift/atom-crafter/issues/211) manager, [#212](https://github.com/apexshift/atom-crafter/issues/212) model engine, [#213](https://github.com/apexshift/atom-crafter/issues/213) indicator, [#214](https://github.com/apexshift/atom-crafter/issues/214) base/pause/delete, [#762](https://github.com/apexshift/atom-crafter/issues/762) list undo.

---

## 0. Executive summary

### Verdict

The **domain model is strong**. Breakpoints are project-owned; canvas view is separated from edit target; ordinary styles compile into a deterministic marked CSS model; blue/orange provenance and magenta “differs from here” dots answer distinct questions. That foundation is worth keeping.

The system is **not yet “super reliable and honest”** because three structural debts remain:

1. **Dual write engines** — compiled style model vs direct AST patch; first breakpoint override often bypasses the model (`createRuleInMedia`), and live scrubbing mutates AST without claiming into the model.
2. **Breakpoint definition changes that do not rewrite CSS** — changing `maxWidth` / reorder via the manager updates `.atomcrafter/breakpoints.json` and the canvas pin, but does **not** recompile model `@media` params the way base flip / pause do. Because `readModelFromRoot` attributes media by matching *current* `mediaParamsForBreakpoint`, a width edit can **orphan or drop** previously authored model values on the next read/recompile.
3. **Webflow-era surface area still in the live write path** — `nativeStylingAvailable()` is hard-`false`, yet `useStyleWrites` still routes through native-first / “Saved to Webflow…” / “add an HTML embed” messaging and a large native helper surface. That is cognitive and UX honesty debt even when the dead path is never taken.

### Recommended posture for the refactor

Treat this as a **reliability + honesty program**, not a visual redesign:

| Priority | Theme | Outcome |
|---|---|---|
| **P0** | Integrity of breakpoint ↔ CSS binding | Width / reorder / media identity cannot silently desync or lose model values; engine rewrites fail closed |
| **P0** | Single authoritative write path for ordinary edits | First override + blur commit + live preview agree on ownership |
| **P0** | Edit-target honesty on canvas | All/custom → base and highlight≠active≠edit cannot silently mislead |
| **P1** | Honesty UI | Provenance inherited copy, paused tiers, hand-authored vs model, property-level responsive dots |
| **P1** | Dead Webflow/native path retirement | One vocabulary; no unreachable branches in `setProp` |
| **P2** | Architecture cleanup | Naming, module-level `BREAKPOINTS`, EmbedEditor orchestration, test matrix expansion |

### Ticket map (preview)

See **§8** for full ticket briefs. Suggested parent map: *“Styles Panel & Breakpoint reliability / honesty”* with workstreams **W1–W8**.

---

## 1. Current architecture (as implemented)

### 1.1 Sources of truth

| Concern | Authoritative store | Derived / preview-only |
|---|---|---|
| CSS declarations | Project CSS files and Astro `<style>` regions (hand-authored + `/* atomcrafter:model */` block) | Canvas iframe CSSOM |
| Breakpoint definitions | `.atomcrafter/breakpoints.json` via `electron-main/style/breakpoints.ts` | Canvas button widths, panel context list |
| What the panel is editing | Style store host data + `StylePanelContext` (ADR-0010 / 0011) | — |
| Which breakpoints “differ” | Computed by `differingBreakpointIds` → `differingBreakpoints` in style store | Magenta overlays on canvas buttons |
| “What does it look like when nothing is authored?” | `lib/computed-style.ts` / `computed-color.ts` (canvas `getComputedStyle`) | Explicitly **must not** mark a property as set |

**Honesty rule already intended by the code:** computed styles fill empty controls for display; blue/orange and “set” come only from the resolved authored model (`computed-style.ts` header comment).

### 1.2 Style model

```
selector → `${breakpoint}|${state}` → prop → { value, important }
```

Compiled by `compileStyleModel` / `applyModelToRoot` into real postcss nodes between markers (`style-model.ts`). Claiming moves one hand-authored declaration into the model; document order places the model block after hand-authored CSS (same specificity, so the model wins). The longer note `docs/research/claim-model-block-paths.md` is not in this repo. See issue #779.

**In scope for model:** simple tag/class/attr selector, ≤1 state pseudo, root-level or project-breakpoint `@media`.  
**Out of scope (AST fallback forever by design today):** nested CSS, custom queries, grouped/complex selectors, multi-pseudo chains.

### 1.3 Breakpoints

- Shape: `Breakpoint` in `shared/breakpoints.ts` — `id`, `label`, `maxWidth`, optional `base` / `icon` / `paused`.
- Defaults: desktop (base, fills) → tablet 991 → mobile-landscape 767 → mobile-portrait 479.
- Validation: exactly one `base`; reserved ids `canvas` / `custom` rejected.
- Media direction (`native-styles.ts` `mediaForBreakpoint`): base → unqualified; narrower → `max-width`; wider → `min-width: nextNarrower.maxWidth + 1`.
- Cascade chain: `breakpointCascade(target)` = `[base, …, target]` walking list order away from base.
- Pause: serialize under `(atomcrafter-paused: <id>)` so values survive without matching in browsers.
- Active vs editing: `ActiveBreakpoint` may be a project id or view-mode; `editingBreakpointFor` maps All/custom → **base** (`activeBreakpoint.ts`).

### 1.4 Read / write paths (Styles Panel)

**Read:** CSS → EmbedDoc / postcss → `cascade.ts` RuleModel → `resolved.ts` for context+state+picked selector → section `read` (blue = picked sets it; orange = other contributor).

**Commit write (`setProp`):**  
`useStyleWrites.writeEmbedProp` → if selected rule’s breakpoint ≠ editing breakpoint → `createSelectedRule` (often `createRuleInMedia`) → else `useRuleEdits.onSetProp` → box-shorthand gate → `writeModelValue` **or** AST patch.

**Live write (`liveSetProp`):** mutates AST / shorthand, `writeEmbedDoc(..., true)`, **no** model claim; blur runs authoritative `onSetProp`. If selected rule is a different breakpoint than context → **silent no-op** (`useStyleWrites.ts` ~387–388).

### 1.5 Breakpoint Manager

`BreakpointManagerPopover` (#211/#214): add, rename label, edit width, icon, reorder, set base, pause, delete. Engine-backed actions (base / pause / delete) go through `useCanvasStore.*Action` → `runBreakpointAction.ts` (multi-file model rewrite + undo). List-only edits go through `updateBreakpoints` (JSON + undo coalescing #762) **without** model recompile.

---

## 2. Honesty audit — where the product can mislead

Honesty = the UI’s claim about *what is authored, where, and what an edit will change* matches reality.

| ID | Severity | Symptom | Mechanism | Evidence |
|---|---|---|---|---|
| **H1** | **P0** | Changing a breakpoint’s width in the manager appears to redefine that band; canvas pin follows; existing model CSS may keep the **old** `@media` query. Next model read that matches by current media params can **fail to attribute** those rules → values look gone / get dropped on recompile. | `updateBreakpoints` writes JSON only; `runSetBase` / `runPauseToggle` recompile, width change does not. `readModelFromRoot` uses `breakpointForAtContext` against **live** `mediaParamsForBreakpoint`. | `useCanvasStore.updateBreakpoints`; `style-model.ts` `readModelFromRoot`; contrast `runBreakpointAction.ts` |
| **H2** | **P0** | First override at Tablet (when only Base rule exists) creates hand-authored `@media` via `createRuleInMedia`, **not** the model. Later ordinary edits may claim into the model. User sees one “style system”; disk has two. Base flip / pause / delete **ignore** that hand-authored media. | Dual engines; create path uses `lib/css` helpers. | `useStyleWrites.createSelectedRule`; issue #779 |
| **H3** | **P1** | Live scrubbing on a non-matching breakpoint context does nothing (safe) but **gives no feedback** — scrub appears broken. | `liveSetProp` early `return` when `ruleBp !== currentContext.breakpoint`. | `useStyleWrites.ts` |
| **H4** | **P0** | All / custom canvas modes silently edit **base**. Vocabulary exists in CONTEXT.md; UI does not surface “editing Desktop (base) while viewing All”. | `editingBreakpointFor` | `activeBreakpoint.ts`, `useStyleContexts.ts` |
| **H4b** | **P0** | Canvas **highlight band ≠ activeBreakpoint ≠ editing target**. Drag to a width that falls in Tablet sets `activeBreakpoint = 'custom'` → edits **Base**, while the sliding highlight sits on **Tablet**. Click Tablet then squeeze the window: highlight moves to Phone; edits still go to Tablet. | `highlightedBreakpoint` from `breakpointForWidth(shownWidth)`; editing from `activeBreakpoint` | `PreviewPane.tsx` (~762–767 comment intentional for layout; write path does not follow highlight) |
| **H5** | **P1** | Status / fallback copy still says Webflow / HTML embed after the Astro port. | Dead native path + old strings. | `useStyleWrites.ts` status strings; `nativeStylingAvailable(): false`; StyleCard aria still mentions Webflow class |
| **H6** | **P1** | Magenta dots answer “breakpoint differs” at button level only; property rows cannot show the same honesty cue (deferred). Dots are `aria-hidden` with no tooltip teaching the rule. | Indicator implemented for buttons only. | `responsive-indicator.ts`; wayfinder 2.2; `PreviewPane.tsx` |
| **H7** | **P1** | After a claim, the property moves to the trailing model block (document-order win). Cascade *result* usually matches intent; source view / raw CSS can surprise authors who expected in-place edit. | `applyModelToRoot` always appends. | `style-model.ts`; claim-path research |
| **H8** | **P1** | Shorthand vs longhand can split across hand-authored zone and model (`margin` vs `margin-top`). Panel longhand editing is intentional via `box-shorthand.ts`, but disk honesty is subtle. | Exact-prop claim only. | issue #779 |
| **H9** | **P2** | Delete confirmation quotes impact on **compiled model** files only. Hand-authored `@media` for that width remains; user may think “all styles for this breakpoint” are gone. | `measureDeleteImpact` / `listModelFiles` marker scan. | `electron-main/style/breakpoints.ts` `listModelFiles`; delete dialog copy in `useCanvasStore.deleteBreakpointAction` |
| **H10** | **P2** | Pause visually dims the manager row; canvas buttons have **no** paused affordance. Magenta dots can still light for paused tiers. Paused values remain under never-matching media — correct engine behavior, easy to misread. | Pause encoding; dots do not filter `paused`. | `BreakpointManagerPopover` `is-paused`; `pausedMediaParams`; `useBreakpointDots.ts` |
| **H11** | **P2** | Blue/orange is selector provenance at the **editing** breakpoint; magenta is cross-breakpoint. Easy to conflate if not taught in-product. | By design, documented. | `CONTEXT.md`; README “Gotchas” |
| **H12** | **P2** | `propLayer` / native-first logic still exists though native is unavailable — dead branches imply a second styling system. | Port residue. | `useStyleWrites.propLayer`, `useNativeModel` |
| **H13** | **P1** | Orange provenance **wording** always says “Set through another selector” even when the contributor is **inherited from a wider breakpoint / base context** (same color, wrong sentence). Color semantics are fine; copy lies. | `ProvenanceLabel` default note | `components/PropertyLabelTip.tsx`; `resolved.ts` inherited contributors |
| **H14** | **P2** | Computed-option **highlight** can briefly remain while the label is still dim after clear (`useHighlight` holds previous while pending) — not a “set” claim, but can feel authored. | Display-hold in `useHighlight` | `lib/computed-style.ts` |

### What is already honest (preserve)

- Computed styles do **not** claim “set” (`computed-style.ts`).
- Non-base commit path refuses to mutate an inherited Base rule (`writeEmbedProp` creates override).
- Blue = picked selector sets it; orange = other contributor (`resolved.ts`).
- Magenta = authored values that would **display differently**, not mere inheritance (`responsive-indicator.ts` `hasOwnAuthoredValues` + `sameDisplayed`).
- Pause is lossless for **model-owned** values (`(atomcrafter-paused: id)`).

---

## 3. Reliability audit — where the product can break or silently lose work

| ID | Severity | Failure mode | Notes / evidence |
|---|---|---|---|
| **R1** | **P0** | **Model value loss after width edit** | Same root cause as H1. Sequence: author tablet styles → change tablet `maxWidth` in manager → any later `readModelFromRoot` + `applyModelToRoot` that cannot match old media params drops those rules. No automated test found for “width change rewrites media”. |
| **R2** | **P0** | **Dual representation races** | Live path appends/patches AST; blur commits via model claim. Grouped-splittable live edits are deferred (`onLiveSetProp` returns early) — good — but non-grouped live writes can leave decls that claim later must reconcile. |
| **R3** | **P1** | **Hand-authored breakpoint CSS invisible to engine actions** | Base flip / pause / delete only touch marker files (`listModelFiles`). Projects with only hand-authored `@media` (including first overrides never claimed) do not get rewritten; delete impact can report “0 files”. |
| **R4** | **P1** | **Module-level live `BREAKPOINTS`** | `native-styles.setBreakpoints` is process global; StylePanel sets it during render; tests must `afterEach` reset. Concurrent host updates / ordering bugs are possible if something reads before StylePanel renders. |
| **R5** | **P1** | **Reorder changes cascade math without rewriting CSS** | List order drives `breakpointCascade`. Reorder via manager updates JSON + live list, but existing `@media` pixel bands do not move. Inheritance display vs CSS application can diverge until a recompile that still won’t fix hand-authored media. |
| **R6** | **P1** | **Undo asymmetry** | List edits: coalesce undo of JSON only (`updateBreakpoints`). Engine actions: multi-file CSS + JSON undo (`commandFromPatch`). Width change that *should* rewrite CSS currently has no CSS undo because no CSS write occurs — after a fix, undo must cover both. |
| **R7** | **P1** | **Write path skips list validation** | `breakpoints:read` runs `isValidBreakpointList`; `breakpoints:write` only checks “array present” (`isBreakpointsWriteRequest`). Invalid lists (0/2 bases, reserved ids) can be persisted; next read errors / falls back. | `electron-main/style/breakpoints.ts` |
| **R8** | **P0** | **Engine rewrite fail-open** | `listModelFiles` failure → `loadModelFiles` returns `[]` → base flip / pause can toast success after **zero** CSS rewrites while JSON already changed. Per-file read skips are silent partial applies. Persist-before-rewrite order on base/pause worsens rollback. | `runBreakpointAction.ts` `loadModelFiles`; `useCanvasStore` actions |
| **R9** | **P1** | **Duplicate `maxWidth` values** | Two breakpoints sharing a width: `breakpointForAtContext` returns the **first** media match — second BP’s model rules mis-attribute / collide. No manager warning. | `native-styles.ts` `breakpointForAtContext`; manager |
| **R10** | **P1** | **`createSelectedRule` / `writeEmptyContext` not cancelled on reselect** | Async create captures `doc` at start; late completion can write after selection change. | `useStyleWrites.ts` |
| **R11** | **P2** | **Invalid breakpoints file on read** | Malformed / reserved ids / missing base → read error and in-memory fallback to defaults (`isValidBreakpointList`). No toast; disk may still hold the bad file until next write. | `useCanvasStoreEffects`; CONTEXT.md reject-not-rename rationale |
| **R12** | **P2** | **Busy / live interleave** | Live writes do not set `busy`; background embed refresh can interleave with scrub. Panel model can lag canvas until blur (`onLiveSetProp` skips `refreshDerived`). | `useRuleEdits.ts`, `useEmbedScan.ts` |
| **R13** | **P2** | **Parse failures** | Region `parseError` can leave panel unable to write; recovery UX not audited deeply here — recommend inventory ticket. | `lib/css.ts` / embed regions |
| **R14** | **P2** | **Id immutability** | `updateBreakpoint` never changes `id` (good for style keys). Renaming label does not rename id — correct, but manager does not show id; support/debug honesty gap. | `breakpointEditing.ts` |
| **R15** | **P2** | **VariableConnect shared cache** | Module-level `sharedVars` can show wrong chips across project switches until remount. | `VariableConnect.tsx` |
| **R16** | **P2** | **`updateBreakpoints` IPC fire-and-forget** | `ipc.breakpoints.write` not awaited / no error surfacing on list-only edits. | `useCanvasStore.updateBreakpoints` |

### Engine actions that *are* reliable (preserve)

- Base flip preserves models by id, then recompiles media direction (`runSetBase` captures models before flipping `BREAKPOINTS`).
- Pause/unpause lossless for model values.
- Delete strips model tier only; confirmation with impact counts; switches active breakpoint away if deleted was active.
- Canvas → panel context sync tested (`breakpoint-write-sync.test.ts`).

---

## 4. Breakpoint Manager UI audit

**File:** `electron-renderer/features/style-panel/BreakpointManagerPopover.tsx` (+ CSS).  
**Entry:** canvas breakpoint-manager button in `PreviewPane` (not Framework-gated — correct per header comment).

| Capability | Present? | Reliability / honesty notes |
|---|---|---|
| Add | Yes | Appends narrowest; id from label via `uniqueBreakpointId`; focuses label. Default width 320 / icon phone — fine. |
| Rename label | Yes | Blur commits; id stable. |
| Edit width | Yes | Draft state avoids NaN snap-back — good UX. **Does not recompile CSS (H1/R1).** “Fills” for `maxWidth: null` is display-only; no way to convert fills ↔ fixed in UI except by editing another row’s semantics. |
| Icon picker | Yes | Catalog-backed. |
| Reorder | Yes | HTML5 drag on grip. **Cascade order changes without media rewrite (R5).** |
| Set as base | Yes | Engine path when `onSetBase` provided. Badge explains “Cascade root”. |
| Pause | Yes | Disabled on base. Engine path. |
| Delete | Yes | Disabled on base / last entry; confirm + impact in store action. Impact ignores hand-authored media (H9). |
| Show id | No | Debug/support honesty gap (R10). |
| Warn on width change impact | No | Needed once W1 lands. |
| Explain All/custom editing | No | Belongs on canvas chrome more than manager (H4). |
| a11y | Partial | `role="dialog"`, aria-labels on actions; drag reorder is mouse-first. |

**Manager local state:** `list` mirrors props via `useEffect` — acceptable; engine actions update parent then flow back. Risk: rapid local edits vs slow engine confirm — watch for stale `list` if delete cancelled (delete does not mutate until confirm — good).

---

## 5. Styles Panel reliability surface (orchestration)

`EmbedEditor.tsx` is a thin host (~173 lines) composing many hooks — better than the old monolith, but the **write brain** is still split across `useStyleWrites` + `useRuleEdits` + `style-model` + `css` + residual native hooks.

### 5.1 Naming debt (reliability of human reasoning)

| Term in code | Actual meaning today |
|---|---|
| `embed` / `EmbedDoc` | Any CSS region (stylesheet file or `<style>` node) |
| `webflowApi` | Host selection/breakpoint subscription façade |
| `native` / `NativeStyle` | Webflow class Style API — **disabled** |
| `moden` (comments) | Predecessor tool |
| `device-btns` (CSS) | Legacy class; vocabulary is breakpoint |

Until naming is cleaned, every new contributor re-learns the port. That is a tax on reliability reviews.

### 5.2 Indicator completeness

| Indicator | Shipped? | Honest question it answers |
|---|---|---|
| Blue / orange property labels | Yes | Does the **picked selector** set this (here)? |
| Magenta canvas breakpoint dots | Yes | Does another breakpoint **author different displayed values**? |
| Magenta property-row dots | No (wayfinder 2.2) | Does **this property** differ across breakpoints? |
| “Editing base while All” badge | No | What will my next edit mutate? |
| Model vs hand-authored badge | No | Will engine actions see this rule? |

---

## 6. Test coverage matrix (gap-oriented)

| Area | Existing coverage (approx.) | Gaps for reliability program |
|---|---|---|
| Style model claim/compile/pause | `style-model.test.ts` (~37) | Width-change recompile; orphaned media after maxWidth edit; createRuleInMedia → claim migration |
| Media / cascade math | `native-styles-breakpoints.test.ts` (~12) | Reorder vs cascade vs unchanged CSS params |
| Engine actions | `run-breakpoint-action.test.ts`, `breakpoint-actions.test.ts` | Width/reorder as engine actions; undo of CSS+JSON together |
| Panel ↔ canvas sync | `breakpoint-write-sync.test.ts` (~6) | All/custom → base editing; liveSetProp no-op feedback |
| Indicator | `responsive-indicator.test.ts`, buttons test | Per-property dots (when built) |
| Manager UI | `breakpoint-manager-popover.test.tsx` (~14) | Width edit triggers recompile hook; impact copy |
| List undo | `update-breakpoints-undo.test.ts` | Must expand when width writes CSS |
| Write path integration | Partial | First tablet override lands in model (desired after W2); live then blur no dual decls; cancel-on-reselect |
| `resolveStyle` / inherited orange | Thin / none direct | Table-driven selected / other / inherited / overridden (`W3.3`) |
| Engine fail-closed | Weak | `listModelFiles` fail / partial write rollback (`W1.5`) |
| IPC write validation | Read-only validated | Invalid write reject; duplicate maxWidth (`W1.6`) |
| Highlight vs edit target | Untested in UI | Custom-drag / squeeze mismatch labeling (`W3.1`) |

**Testing rule (repo):** during implementation run one targeted file; full suite once before commit (`CLAUDE.md`).

---

## 7. What should *not* be “fixed”

Keep these unless a ticket explicitly revisits product intent:

1. **CSS files as ultimate SoT** (not a proprietary style DB). The model block is a *compiled projection* inside CSS — correct for an Astro file editor.
2. **Computed styles as display-only** — do not promote CSSOM into authorship.
3. **Simple-selector model scope** — complex/nested/custom query AST fallback is a deliberate boundary; unify writes *inside* that boundary first.
4. **Pause lossless encoding** via never-matching media — clever and tested.
5. **Id immutability on rename** — prevents silent orphaning; show id instead of auto-renaming.
6. **Rejecting invalid breakpoint JSON** rather than renaming reserved ids — CONTEXT.md rationale (avoid orphaning styles).
7. **Blue/orange vs magenta as distinct questions** — do not merge the indicators.

---

## 8. Recommended workstreams → ticket briefs

Each brief is sized for one focused PR / agent context window where possible. Parent map suggested title: **Styles Panel & Breakpoint Manager — reliability & honesty**.

### W1 — Breakpoint definition ↔ CSS integrity (P0)

#### Ticket W1.1 — Recompile model media when `maxWidth` changes
- **Problem:** H1 / R1 — width edit desyncs canvas pin from authored `@media`; model read can drop values.
- **Approach sketch:** Treat width changes like pause/base: after updating the list, run a `recompile` transform across `listModelFiles` (read model by **id** — may require reading with *previous* BREAKPOINTS or encoding id more explicitly in paused-style form; see W1.2). Group undo: JSON + file texts.
- **Acceptance:**
  - Change tablet 991 → 800; model CSS `@media` updates to `(max-width: 800px)` (and wider-tier min-widths that depend on neighbors).
  - Values keyed by tablet id survive; no silent drop.
  - Undo restores both JSON and CSS.
  - Targeted tests in `run-breakpoint-action` / `style-model`.
- **Files:** `useCanvasStore.updateBreakpoints` or new `runUpdateBreakpointWidths`, `runBreakpointAction.ts`, `breakpointActions.ts`, `style-model.ts`, tests.

#### Ticket W1.2 — Stable breakpoint attribution in the model block
- **Problem:** Attribution today is “match current media params” (fragile). Pause already encodes id; live media does not.
- **Approach sketch (pick one in ticket grilling):**
  - **A.** On read, also accept near-miss / historical params via last-known map; or
  - **B.** Emit a non-matching marker comment / custom media feature carrying id beside real `@media` (heavier); or
  - **C.** Always recompile immediately on any list field that affects `mediaForBreakpoint` (width, reorder relative to base, base flag already done) so disk params never lag — still needs safe read during the transition.
- **Acceptance:** Changing widths or neighbor widths cannot orphan model entries; round-trip read → recompile preserves values by id.
- **Depends on:** Clarifies W1.1 design.

#### Ticket W1.3 — Reorder / neighbor-dependent min-width recompile
- **Problem:** R5 — reorder and neighbor `maxWidth` affect min-width media for wider-than-base tiers.
- **Acceptance:** Any list mutation that changes any breakpoint’s computed `media` string triggers the same recompile path as W1.1; tests cover wider-than-base projects (`native-styles-breakpoints` already has min-width cases).

#### Ticket W1.4 — Manager honesty copy for structural edits
- **Problem:** Users do not know width/reorder rewrite project CSS.
- **Acceptance:** Confirm or toast when a change will touch N model files; delete-style impact measurement reused or extended.

#### Ticket W1.5 — Fail closed on incomplete engine rewrites
- **Problem:** R8 — `listModelFiles` / partial file failures can yield success toast with zero or partial CSS rewrites after JSON already changed.
- **Acceptance:** Listing or any write failure rolls back breakpoints (or never persists first); error toast; no success toast; tests with mocked failures in `run-breakpoint-action.test.ts`.

#### Ticket W1.6 — Validate on `breakpoints:write` + duplicate maxWidth policy
- **Problem:** R7 / R9 — write skips `isValidBreakpointList`; duplicate widths mis-attribute media.
- **Acceptance:** Write rejects invalid lists; manager or validator warns/refuses duplicate `maxWidth`; attribution remains deterministic and tested.

---

### W2 — Unify ordinary write path (P0)

#### Ticket W2.1 — First breakpoint override writes through the model
- **Problem:** H2 — `createRuleInMedia` / `createRuleAtRoot` bypass model.
- **Acceptance:** Creating a property at a project breakpoint for a simple selector ends in `/* atomcrafter:model */` with correct media; no orphan hand-authored twin for that prop; `writeModelValue` is the single commit path for in-scope edits.
- **Files:** `useStyleWrites.createSelectedRule`, `lib/css.ts` vs `style-model.ts`, tests.

#### Ticket W2.2 — Live preview must not diverge ownership
- **Problem:** R2 / R12 — live AST mutation vs blur model commit; grouped-splittable and BP-mismatch live paths silently no-op (H3).
- **Acceptance options (choose one):**
  - Live preview paints canvas without persisting dual ownership (e.g. ephemeral overlay / single-flight), **or**
  - Live writes go through a model-aware path that still coalesces to one undo on blur.
- **Also:** When live is no-op due to breakpoint mismatch or grouped selectors, show transient status or disable scrub affordance.
- **Files:** `useRuleEdits.onLiveSetProp`, `useStyleWrites.liveSetProp`, live-color path.

#### Ticket W2.3 — Cancel in-flight creates on reselect
- **Problem:** R10 — late `createSelectedRule` / `writeEmptyContext` can write after selection change.
- **Acceptance:** Generation token or abort; stale completions no-op; test with overlapping selects.

#### Ticket W2.4 — Claim leftover / migration pass (optional follow-on)
- **Problem:** Existing projects already have hand-authored `@media` matching project breakpoints.
- **Acceptance:** Documented migration command or lazy claim-on-edit continues; engine actions optionally offer “Include matching hand-authored @media” (product call). Minimum: delete/base impact copy states model-only clearly (H9).

---

### W3 — Honesty UI (P0/P1)

#### Ticket W3.1 — Surface editing target; fix highlight/edit mismatch
- **Problem:** H4 / H4b — All/custom edit base; highlight band can imply a different write target than `activeBreakpoint`.
- **Acceptance:** Canvas or style panel always shows the **editing** breakpoint label when view-mode or when highlight ≠ edit target (e.g. “Viewing Phone · Editing Tablet”). Product choice: either highlight follows `activeBreakpoint`, or dual-state labeling is mandatory. CONTEXT vocabulary in UI strings. Tests for custom-drag and squeeze cases.

#### Ticket W3.2 — Property-level responsive indicator dots
- **Problem:** H6; wayfinder 2.2.
- **Acceptance:** Magenta dot on property labels when that property’s displayed value differs at another authored breakpoint; matches button token/size; does not conflate with blue/orange. Button tooltips teach magenta meaning (today `aria-hidden`).
- **Files:** `responsive-indicator.ts` (extend), `FieldLabel` / section labels, `PreviewPane.tsx`, wayfinder 2.2 discovery outcomes.

#### Ticket W3.3 — Inherited vs other-selector provenance copy
- **Problem:** H13 — orange note always says “another selector.”
- **Acceptance:** Inherited contributors get distinct copy (“Inherited from Base / …”); optional tone difference; `resolveStyle` table-driven unit tests for selected / other / inherited / overridden.
- **Files:** `PropertyLabelTip.tsx`, `ProvenanceList.tsx`, `resolved.ts`, new `test/resolved-style.test.ts`.

#### Ticket W3.4 — In-product legend (short)
- **Problem:** H11.
- **Acceptance:** One help popover / docs chip explaining blue vs orange vs magenta; links to CONTEXT terms.

---

### W4 — Retire dead native / Webflow path (P1)

#### Ticket W4.1 — Collapse `setProp` to embed/CSS-only
- **Problem:** H5 / H12 — unreachable native branches and Webflow strings.
- **Acceptance:** `nativeStylingAvailable` gate removed or inverted out of write path; no user-visible “Webflow” / “HTML embed” copy; status strings say stylesheet / style block; dead exports deleted or moved behind `legacy/` with a kill date.
- **Files:** `useStyleWrites.ts`, `useNativeModel.ts`, `embed-sources.ts` native section, tests updating stubs.

#### Ticket W4.2 — Naming pass (embed → style source)
- **Problem:** Cognitive reliability.
- **Acceptance:** ADR or CONTEXT aliases; rename hot path symbols in a series of mechanical PRs (`EmbedDoc` → `StyleDoc` etc.) without behavior change; README updated.

---

### W5 — Manager & canvas chrome polish (P1/P2)

#### Ticket W5.1 — Show stable id + “fills” conversion rules
- **Problem:** R10; fills vs width clarity.
- **Acceptance:** Secondary id display; explicit control or validation so at most one `maxWidth: null` fills band remains true to cascade assumptions.

#### Ticket W5.2 — Pause visibility on canvas buttons
- **Problem:** H10.
- **Acceptance:** Paused breakpoints visually distinct on the canvas strip; decide whether magenta dots omit paused tiers or tooltip says “paused — values unused.”

#### Ticket W5.3 — Delete / structural action copy accuracy
- **Problem:** H9.
- **Acceptance:** Dialog states “compiled Atom Crafter styles only”; optional count of matching hand-authored `@media` if detectable cheaply.

#### Ticket W5.4 — Manager validation feedback
- **Problem:** Empty labels / invalid widths fail silently on blur; no duplicate-width warning (R9).
- **Acceptance:** Inline errors; refuse non-positive / empty commits with message.

---

### W6 — Test hardening matrix (P1, parallel)

#### Ticket W6.1 — Integrity regression pack
- Add tests enumerated in §6 gaps; make W1/W2 fail closed.
- **Acceptance:** CI covers width change, first override → model, live no-op feedback hook, All→base editing, highlight≠edit labeling, `resolveStyle` blue/orange/inherited, engine rewrite failure rollback, invalid write reject.

#### Ticket W6.2 — Dual-engine corpus fixtures
- Checked-in CSS fixtures: partial claim, shorthand leftover, hand-authored media twin, paused tier — used by engine action tests.

#### Ticket W6.3 — `nativeStylingAvailable` forever-false guard
- **Problem:** Accidental re-enable of dead native path.
- **Acceptance:** Test + comment linking this audit / host decision; `canNative` always false in production host.

---

### W7 — Architecture cleanup (P2)

#### Ticket W7.1 — Replace module-global `BREAKPOINTS` with explicit context
- Pass breakpoint list into pure functions; keep a single store subscription at the host. Removes test reset footgun (R4).

#### Ticket W7.2 — Style write façade
- One module documenting: commit vs live vs create vs clear; sections only call the façade. Reduces EmbedEditor hook soup.

#### Ticket W7.3 — Parse-error recovery inventory
- Catalogue region parse failures and user recovery; ticket follow-ons as needed (R13).

#### Ticket W7.4 — VariableConnect project-scoped cache
- **Problem:** R15 — shared module cache across projects.
- **Acceptance:** Cache keyed by `projectPath`; switches invalidate.

---

### W8 — Explicit non-goals for this program

Document on the parent map so tickets stay focused:

- Not rebuilding the style panel visual design system.
- Not adopting Webflow’s proprietary Style DB as SoT.
- Not auto-merging deleted breakpoint styles into another tier (current destructive delete is intentional).
- Not expanding model scope to nested/complex selectors in the same program (separate initiative).

---

## 9. Suggested sequencing

```text
W1.2 (attribution design) ─┬─► W1.1 width recompile ─► W1.3 reorder/neighbors ─► W1.4 manager copy
                           ├─► W1.5 fail closed
                           └─► W1.6 write validation / duplicate widths
W6.1 tests parallel ───────┘

W2.1 model-first create ─► W2.2 live ownership ─► W2.3 cancel-on-reselect ─► W2.4 migration/copy

W3.1 editing-target / highlight mismatch (P0 — can parallel W1)
W3.3 provenance inherited copy + resolveStyle tests (P1)

W4.1 dead path removal (can parallel after W2.1 starts; avoid conflicting write-path edits)

W3.2 / W3.4 / W5 / W7 polish after integrity lands
```

**Critical path to “super reliable”:** W1 + W2 + W6.  
**Critical path to “super honest”:** W3.1 + W1.4 + W3.3 + W4.1 + W5.2/W5.3.

---

## 10. Traceability appendix — key symbols

| Symbol | Path | Role |
|---|---|---|
| `StyleModel` / `writeModelValue` / `readModelFromRoot` / `claimDeclaration` | `src/style-panel/lib/style-model.ts` | Compiled authorship engine |
| `setBreakpoints` / `mediaForBreakpoint` / `breakpointCascade` | `src/style-panel/lib/native-styles.ts` | Live breakpoint math |
| `differingBreakpointIds` | `src/style-panel/lib/responsive-indicator.ts` | Magenta button data |
| `createSelectedRule` / `writeEmbedProp` / `liveSetProp` | `src/style-panel/useStyleWrites.ts` | Panel write router |
| `onSetProp` / `onLiveSetProp` | `src/style-panel/useRuleEdits.ts` | Existing-rule edits |
| `useEditingBreakpoint` | `src/style-panel/useStyleContexts.ts` | Canvas → panel context |
| `editingBreakpointFor` | `electron-renderer/canvas/activeBreakpoint.ts` | View-mode → base |
| `updateBreakpoints` / `*BreakpointAction` | `electron-renderer/canvas/useCanvasStore.ts` | List vs engine mutations |
| `runSetBase` / `runPauseToggle` / `runDeleteBreakpoint` | `electron-renderer/features/style-panel/breakpoints/runBreakpointAction.ts` | Multi-file engine actions |
| `listModelFiles` | `electron-main/style/breakpoints.ts` | Marker-only file scan |
| `BreakpointManagerPopover` | `electron-renderer/features/style-panel/BreakpointManagerPopover.tsx` | Manager UI |
| `nativeStylingAvailable` | `src/style-panel/lib/embed-sources.ts` | Always `false` |

---

## 11. Open questions for ticket grilling (not decided here)

1. Should breakpoint id be encoded in compiled CSS explicitly (W1.2-B), or is “always recompile on media-affecting edits” enough (W1.2-C)?
2. Should first-create and live-preview persist through the model, or is an ephemeral canvas overlay acceptable for live?
3. Should engine actions ever rewrite *matching* hand-authored `@media`, or remain model-only forever with clearer copy?
4. Is per-property magenta (W3.2) required for the reliability program MVP, or honesty-phase 2?
5. How aggressive should W4 naming renames be in one release train?
6. For H4b: should canvas highlight follow `activeBreakpoint`, or is dual-state labeling (“Viewing · Editing”) preferred?
7. Should paused breakpoints be omitted from magenta dots, or kept with an explicit “paused” tooltip?

---

## 12. Document maintenance

- Findings-only relative to commit `2fc1d55…`. Re-audit after W1/W2 land.
- The sibling note `docs/research/claim-model-block-paths.md` is not in this repo. See issue #779. Do not duplicate the claim mechanics.
- Deep-dive passes that fed this doc: [Styles Panel reliability](ec52885e-8430-4bcc-a663-44e1a01e5752), [Breakpoint Manager](dde5ef16-1212-40f6-ba84-0ca757cb7e31) — merged into §§2–8 on 2026-11-10 (added H4b/H13/H14, R7–R16 renumber, tickets W1.5–W1.6, W2.3, W3.1 expand, W3.3, W5.4, W6.3, W7.4).
- When converting to GitHub issues: one parent map + children matching **W1.1…** ids above; paste Acceptance blocks verbatim into tickets.
