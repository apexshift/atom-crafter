# Layout-file vs component-file props gate parity

Research for [#389](https://github.com/apexshift/atom-crafter/issues/389), part of map [#379](https://github.com/apexshift/atom-crafter/issues/379).  
Branch: `research/layout-vs-component-props-gate`

Findings only; no product decisions. Does **not** edit map #379 Decisions.

**Primary sources**

| Product | Revision | Location |
|---|---|---|
| Stacki ([flowtricks/stacki](https://github.com/flowtricks/stacki)) | `039dc5b` (v0.1.35) | read-only clone `/tmp/stacki-research-380` |
| Atom Crafter | workspace HEAD at research branch creation (`beda373` tip ancestry on `prototype/props-gate-385`) | `/Users/aaron/Sites/apex/atom-crafter` |

**Pointers only (not re-audited as authority):**

- [`docs/research/stacki-props-gate.md`](https://github.com/apexshift/atom-crafter/blob/research/stacki-props-gate/docs/research/stacki-props-gate.md) (#380)
- [`docs/research/atom-crafter-props-deltas.md`](https://github.com/apexshift/atom-crafter/blob/research/atom-crafter-props-deltas/docs/research/atom-crafter-props-deltas.md) (#382)
- Map decision [#384](https://github.com/apexshift/atom-crafter/issues/384) — layouts same as components for nested Settings while drilled in

Domain terms: **prop**, **prop schema**, **instance props** (`CONTEXT.md`).

## Question

Do opening a **layout** file and opening a **component** file share the same props gate end-to-end in both Stacki and Atom Crafter — left-rail prop-schema unlock, Settings instance-props-only, nested drill-in behaviour?

## Short answer

**Yes.** In both products, a layout definition opens through the same `openComponent` path as a component and is stored as `kind: 'component'`. There is no separate open-kind or props-gate branch for layouts. Map [#384](https://github.com/apexshift/atom-crafter/issues/384)’s “layouts same as components” claim holds for the gate.

Product-level Stacki ↔ Atom Crafter deltas (left Properties vs Settings Props\|Content, schema without drill-in, etc.) apply **equally** to layout and component files. They are not layout-specific. Adjacent layout UX (canvas `focusWhole`, page `selectedId === 'layout'` chrome, AC Layouts insert-only panel) sits outside the props gate itself; `/to-spec` can ignore those for the gate and only call them out if entry paths / canvas focus are in scope.

---

## 1. Stacki — layout ≡ component for the gate

### Open path and kind

`openComponent` resolves `scan.components` **or** `scan.layouts` (by path or name), then always builds:

```ts
kind: 'component'
```

(`electron-renderer/app/App.tsx` L1195–L1261). `OpenKind` is only `'page' | 'component'` (`src/appTypes.ts` L23–L33) — no `'layout'` kind.

Docs state the schema surface is for “an Astro component **or layout**” (`docs/component-properties.md` L1–L5).

### Left-rail prop-schema unlock

```ts
componentPropertiesOpen = currentPage?.kind === 'component'
```

(`electron-renderer/app/App.tsx` L581). Passed to `LeftRail` as `componentOpen` (L4585–L4588). `LeftRail` filters the Properties tab / `K` unless `componentOpen` (`electron-renderer/ui/LeftRail.tsx` L65, L133–L134). Leaving a non-component file forces left tab off Properties (App L582–L586).

A drilled layout satisfies `kind === 'component'`, so Properties unlocks the same way as for a component file. `ComponentPropertiesPanel` mounts with `file={currentPage.path}` (App L4593–L4602) — path-based; no layout vs component branch in the panel.

### Settings = instance props only

Right Settings hosts `PropsPanel` whenever `pageState?.editable && !previewRef` (App L5068–L5123). No schema-authoring mode inside Settings. Schema field lists on the right are **read-only** descriptors for instance controls (`selectedSchema`, App L3752–L3772), including:

- page layout node `selectedId === 'layout'` → layout scan schema
- component/layout **instances** → `insertables` (`[...scan.components, ...scan.layouts]`, App L646–L648)

Writes go to the **open file’s** model via `onSetProp` / `onSetProps` (App L5161–L5166).

### Nested drill-in while a layout definition is open

While `currentPage` is any `kind: 'component'` file (layout or component):

1. Select nested `<B>` → right `PropsPanel` edits B’s **instance props** in the open parent model; left Properties (if open) still uses `currentPage.path` (parent prop schema).
2. Further `openComponent(B)` → stack push; Properties retargets to B; Settings follows B’s tree.

Same code path for layouts: nested focus keeps outermost `focusPath` / `focusOcc` (App L1249–L1252). No layout-only nest branch.

Canvas: empty-path double-click on layout chrome calls `openComponent(layoutNode.name, pathFor('layout'))` (App L4965–L4972) — still the shared open path.

### Layout-adjacent (not a gate fork)

Opening a layout sets `focusWhole` when the host node id is `'layout'` (App L1252) so canvas dimming does not invert layout vs page-slot ownership (comment L1235–L1241). That is canvas focus behaviour, not a different prop-schema / Settings gate.

---

## 2. Atom Crafter (current product) — same open kind; different surface placement

### Open path and kind

Atom Crafter’s `openComponent` mirrors Stacki: resolve components **or** layouts, then:

```ts
kind: "component"
```

(`electron-renderer/app/App.tsx` L1545–L1627). Comment at L948–L951: “A layout is just a component that lives in `src/layouts`”. `insertables` unions both lists (L953–L956). Canvas empty-path drill opens the layout the same way (L4950–L4958).

### Prop-schema unlock today (not left-rail)

Atom Crafter has **no** left Properties tab (`electron-renderer/ui/PanelRail.tsx` GROUPS — pages/navigator/layouts/components/…; no Properties). Schema authoring lives in right Settings via `SettingsPane` Props \| Content (`electron-renderer/panels/SettingsPane.tsx` L1–L4, L57–L114).

Gate inputs in `App.tsx` L4276–L4290:

```text
authoringComponent = currentPage?.kind === "component" && !!currentPage.path
propsFile =
  authoringComponent ? currentPage.path
  : page layout node / selected instance definition path
  : null
```

When a **layout file** is open, `kind === "component"` ⇒ `authoringComponent` true ⇒ `propsFile` is that layout path — **identical** to opening a component file. Nested selection while drilled sets `selectedDefinition = null` because `authoringComponent` is true, so Props mode stays on the **open parent** file; Content mode renders `PropsPanel` for the selection (instance props in the parent model). Same nesting rule as Stacki / #384, implemented via the mode switch rather than left vs right.

### Settings is not instance-only today (equal for layout and component)

While drilled into either a layout or a component, Settings still exposes Props \| Content. User can author the open file’s prop schema **or** edit selection instance props. That diverges from Stacki’s instance-only Settings, but **does not** diverge layout vs component.

Without drill-in, selecting a page layout node **or** a component instance both set `propsFile` and show the toggle — schema without drill-in applies to **both** (delta vs Stacki from #382), not layout-only.

### Nested drill-in while a layout definition is open

Same as components: further `openComponent` on a child pushes another `kind: "component"` entry; `authoringComponent` / `propsFile` follow the new top of stack. No layout-specific nest handler.

### Layout-adjacent (not a gate fork)

| Adjacent behaviour | Notes |
|---|---|
| `focusWhole` when host is layout node | Same as Stacki (`App.tsx` L1614, L4208–L4209) |
| `selectedId === "layout"` instance chrome | `isLayout` badge / layout picker in `PropsPanel` (`PropsPanel.tsx` ~L904–L975); page-level instance UI |
| `LayoutsPanel` | Insert / drag only — double-click **inserts**, does not drill (`LayoutsPanel.tsx` L71–L88, props L13–L17). Opening a layout for prop-schema authoring uses canvas / navigator / usage→`openComponent`, not the Layouts rail. Stacki has no separate Layouts tab; layouts ride in Components via `insertables` (`stacki` App L4651–L4653). |
| IPC / `ComponentPropertiesPanel` | File-path based; electron property readers do not special-case `/layouts/` for the gate |

---

## 3. Atom Crafter prototype (#385) — gate treats openKind, not folder

`src/prototypes/props-gate/model.js`:

- `schemaGateOpen(scenario) => scenario.openKind === 'component'` (L77–L79)
- Scenarios walk page → Button → nested Icon → Icon (`SCENARIOS` L7–L43)
- Copy / NOTES say “component/layout” (`NOTES.md` L13, L37; `PropsGatePrototype.jsx` L76–L77)

There is **no** dedicated layout-file scenario. The prototype encodes folder-agnostic `openKind === 'component'`, matching production open kind. Explicit layout walkthrough is untested in the prototype; behaviour is assumed identical by construction.

Verdict B+C (`NOTES.md`): Properties unlocks on drill-in (auto-open); Settings stays instance-props-only — again keyed off drill-in / `openKind`, not layout vs component.

---

## 4. End-to-end matrix

| Concern | Stacki layout file | Stacki component file | AC layout file (today) | AC component file (today) |
|---|---|---|---|---|
| Open kind | `component` | `component` | `component` | `component` |
| Prop-schema surface unlock | Left Properties when `kind === 'component'` | Same | Settings Props mode when `authoringComponent` | Same |
| Settings body | Instance `PropsPanel` only | Same | Props\|Content (schema **or** instance) | Same |
| Nested select in open file | Instance props of child; schema stays parent | Same | Content = child instance; Props = parent file | Same |
| Further drill-in for child schema | `openComponent` → new `kind: 'component'` | Same | Same | Same |
| Schema without drill-in (page select) | **No** | **No** | **Yes** (layout node) | **Yes** (instance) |

Layout vs component columns match within each product. Cross-product cells differ (AC Settings toggle / no left Properties / schema on page select) but symmetrically for layouts and components.

---

## 5. What `/to-spec` should call out vs ignore

**Confirm / ignore as layout-specific (gate):**

- Treat layout definition files like component definition files for the entire props gate (unlock, Settings instance-only target, nested drill-in). Aligns with [#384](https://github.com/apexshift/atom-crafter/issues/384).
- Do **not** invent a separate layout open kind or layout-only Properties rule.

**Product deltas already owned by other research (apply to both folders):**

- Move schema off Settings Props\|Content onto a drill-gated left-rail surface (#380 / #382 / #385).
- Stop offering prop-schema authoring for page-selected instances **and** page layout nodes without drill-in.

**Optional adjacent call-outs (only if spec covers entry / canvas):**

1. Canvas `focusWhole` when drilling the page layout wrapper (shared Stacki/AC behaviour).
2. AC `LayoutsPanel` cannot open a layout file for authoring (insert-only); ensure some drill-in path remains documented (canvas chrome, navigator, usage).
3. #385 prototype scenarios omit an explicit layout file walk; implementation tests should still cover a `src/layouts/*.astro` open if gate tests are folder-sensitive.

**Safe to ignore for the gate draft:** folder naming, scan list split (`layouts` vs `components`), layout badge / change-layout picker on the page layout node — those are instance/page chrome, not prop-schema unlock rules.

---

## Primary source index

| Path | Relevance |
|---|---|
| Stacki `docs/component-properties.md` | Properties available for component **or** layout |
| Stacki `src/appTypes.ts` | `OpenKind = 'page' \| 'component'` |
| Stacki `electron-renderer/app/App.tsx` | `openComponent`, `componentPropertiesOpen`, Settings/`PropsPanel`, nest focus |
| Stacki `electron-renderer/ui/LeftRail.tsx` | Properties tab / `K` gated by `componentOpen` |
| AC `electron-renderer/app/App.tsx` | Parallel `openComponent`, `authoringComponent` / `propsFile`, canvas layout drill |
| AC `electron-renderer/panels/SettingsPane.tsx` | Props\|Content shell (applies once `propsFile` set) |
| AC `electron-renderer/ui/PanelRail.tsx` | No Properties tab; separate Layouts tab |
| AC `electron-renderer/features/layouts/LayoutsPanel.tsx` | Insert-only layouts rail |
| AC `src/prototypes/props-gate/*` | Gate keyed by `openKind === 'component'` |
| [#384](https://github.com/apexshift/atom-crafter/issues/384) resolution | Nested Settings + layouts same as components |
