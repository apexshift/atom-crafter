# Atom Crafter props UX deltas vs Stacki gate and panel

Research for [#382](https://github.com/apexshift/atom-crafter/issues/382), part of map [#379](https://github.com/apexshift/atom-crafter/issues/379).  
Branch: `research/atom-crafter-props-deltas`  
Audited commit: current `main` tip at branch creation.

Findings only; no product decisions.

**Upstream notes (do not duplicate):**

- Gate / surface split: [`docs/research/stacki-props-gate.md`](https://github.com/apexshift/atom-crafter/blob/research/stacki-props-gate/docs/research/stacki-props-gate.md) on `research/stacki-props-gate` ([#380](https://github.com/apexshift/atom-crafter/issues/380))
- Panel behaviour checklist: [`docs/research/stacki-component-properties-parity.md`](https://github.com/apexshift/atom-crafter/blob/research/stacki-component-properties-parity/docs/research/stacki-component-properties-parity.md) on `research/stacki-component-properties-parity` ([#381](https://github.com/apexshift/atom-crafter/issues/381))

Stacki surveyed there at `039dc5b` (v0.1.35). This note cites Atom Crafter source against those inventories.

## Question

Where does Atom Crafter’s current props UX diverge from Stacki’s gate and panel behaviours?

## Short answer

Atom Crafter co-locates **schema authoring** and **instance values** under the right **Settings** tab via a Props \| Content mode switch ([#261](https://github.com/apexshift/atom-crafter/issues/261) / `SettingsPane`). Stacki keeps them on opposite rails: left **Properties (`K`)** for schema (only while a component/layout file is open), right **Settings** for instance `PropsPanel` always. Schema is reachable on a **page-selected** component or layout without drill-in in Atom Crafter; Stacki requires drill-in. The Atom Crafter `ComponentPropertiesPanel` implements a thinner list/editor (add/reorder/save/rename/advanced degrade, external refresh) and lacks most of Stacki’s type catalogue, braces toggles, literal-union Options UI, expression-bound defaults, per-prop override/restricted chrome, left-rail gate, and saving overlay described in the #381 checklist.

---

## 1. `SettingsPane` Props \| Content (#261)

### What it is

`electron-renderer/panels/SettingsPane.tsx` — one right-tab shell, two modes:

| Mode | Renders | Copy |
|---|---|---|
| **Props** | `ComponentPropertiesPanel` for `propsFile` | “Define the props this component accepts…” |
| **Content** | `children` (`PropsPanel`) | “Set the values passed to this component on the current page.” |

The mode bar is omitted when `propsFile` is null (plain elements / non-definition selections). Documented in `electron-renderer/panels/README.md` as “Variant E, #261”. Covered by `test/settings-pane.test.tsx`.

### When `propsFile` / authoring are set (`electron-renderer/app/App.tsx`)

```text
authoringComponent = currentPage?.kind === "component" && !!currentPage.path

propsFile =
  authoringComponent ? currentPage.path
  : selectedId === "layout" ? scan.layouts.find(currentLayoutName)?.path
  : selected component instance ? definitionOf(...).path
  : null
```

| Situation | Toggle? | Default mode | Schema file |
|---|---|---|---|
| Page, plain HTML / other node | No | Content only (`PropsPanel`) | — |
| Page, selected component instance | Yes | **Content** | Instance’s definition path (no drill-in) |
| Page, selected layout node | Yes | **Content** | Layout file from scan |
| Drilled into component/layout (`kind: 'component'`) | Yes | **Props** | Open file path |
| Nested selection while drilled into `A` | Yes | Stays on `A`’s file for Props; Content edits selection in `A`’s model | Still `A` until further `openComponent` |

Context key `${propsFile}:${authoring|usage}` resets mode when the file or authoring/usage flips (`SettingsPane.tsx`).

### Delta vs Stacki gate (#380)

Stacki has **no** Props \| Content switch. Schema availability is structural (left tab present only when `currentPage.kind === 'component'`). Atom Crafter’s toggle is the entire schema↔instance UX; Stacki’s equivalent is left vs right surface, not a mode inside Settings.

---

## 2. Where `ComponentPropertiesPanel` mounts

| | Atom Crafter | Stacki (#380 / #381) |
|---|---|---|
| Mount | Inside right Settings → `SettingsPane` Props mode (`App.tsx` ~L5149–L5249) | Left rail when `leftTab === 'properties'` |
| Left rail | `PanelRail` tabs: pages, navigator, layouts, components, templates, framework, variables, assets, cms, history — **no Properties** (`electron-renderer/ui/PanelRail.tsx`) | Properties tab + shortcut **`K`**, filtered by `componentOpen` |
| Gate | Toggle appears whenever `propsFile` resolves (page selection **or** drill-in) | Tab exists only while open file is component/layout |
| Auto-open | Selecting component/layout forces right tab to **settings** (`App.tsx` ~L3504–L3508); does **not** force Props mode | Drill-in unlocks Properties; does not auto-select it |
| Schema without drill-in | **Yes** (page instance / layout selection) | **No** |

---

## 3. Instance path: `PropsPanel` / Content (no drill-in)

Right Settings always hosts `PropsPanel` as `SettingsPane` children when mode is Content (or when there is no toggle). Same mount condition as Stacki’s right panel: `pageState?.editable && !previewRef`.

Without drilling in, Content mode edits:

- Component instance attributes via schema from `insertables` / Astro assets (`selectedSchema` in `App.tsx` ~L3644–L3659)
- Layout node (`selectedId === 'layout'`) with layout schema + layout picker
- Elements (tag, class, attributes, inline Content / rich text when `isInlineOnly` / empty holdable)
- Other node kinds (frontmatter → code dock CTA, map/expr/comment/raw, etc.)

`PropsPanel` also exposes a **Content** rich-text field (and a collapsible Settings subgroup for class/attrs/comment/slot) — a field, not the #261 mode. Matches Stacki’s “Content inside Settings is a field” observation (#380).

Writes go through `onSetProp` / `onSetProps` / content helpers into the **open file’s** page model (page or drilled definition), same structural pattern as Stacki.

---

## 4. Behavioural deltas vs #381 parity checklist

Status key: **match** ≈ present with comparable UX · **diverge** ≈ present but different · **missing** ≈ Stacki behaviour not found · **unclear** ≈ needs runtime confirmation beyond static read.

### Gate and chrome

| # | Stacki checklist item | AC status | Atom Crafter note |
|---:|---|---|---|
| 1 | Schema only while component/layout file open | **diverge** | Also available for page-selected component/layout via Props mode |
| 2 | Left-rail Properties + **`K`** | **missing** | No left Properties; Settings shown with **`D`** (`showSettingsPanel` in `shared/shortcuts/registry.ts`) |
| 3 | Leave file hides Properties; no stranded tab | **diverge** | No Properties tab to strand; mode resets via `contextKey` |
| 4 | Heading Properties + component name | **diverge** | Head “Props”; subject chip is filename / `<Tag>` from SettingsPane |
| 5 | Global “Saving component properties…” overlay | **missing** | Per-panel `busy` disables controls; no app-wide saving overlay |

### List surface

| # | Item | AC status | Note |
|---:|---|---|---|
| 6 | Empty state explains add customizes instances | **diverge** | Copy is “No props yet.” only (`PropertyList.tsx`) |
| 7 | Loading + load-failure alert | **match** | `Loading props…` / error role=alert (`ComponentPropertiesPanel.tsx`) |
| 8 | Row: type icon, name, required `*` | **match** | `PropertyTypeIcon` + name + `*` |
| 9 | Row click → inline settings, not raw TS | **match** | Opens `PropertyEditor` under the list |
| 10 | Trash only when locally editable | **diverge** | Trash gated by `advanced \|\| busy` only; `editing` kinds not consulted in list UI |
| 11 | Drag reorder via grip (≥2, contract allows) | **match** | Whole-row drag via `useListReorder`; grip is visual |
| 12 | ArrowUp/Down on grip | **missing** | Grip has no keyboard handlers (`PropertyGrip.tsx`) |
| 13 | Advanced disables add/reorder with source help | **match** | Advanced note + disabled add/list (`PropertyPanelContent.tsx`) |
| 14 | Operation errors as visible alerts | **match** | `error` alert region; IPC messages (e.g. in-use delete) |

### Add property

| # | Item | AC status | Note |
|---:|---|---|---|
| 15 | `+` → New property draft, default `string` | **match** | `EMPTY_PROPERTY` |
| 16 | Add hidden while draft open; disabled when busy/advanced | **diverge** | `+` stays visible; editor sits below list |
| 17 | Client-side invalid identifier guidance | **missing** | Empty name blocks Save; no identifier regex/message in editor |
| 18 | Duplicate / field-count errors visible | **match** | Server/IPC (e.g. `MAX_PROP_COUNT` / limit message in `electron-main/properties/propertyDefinitions.ts`) |

### Property settings (editable)

| # | Item | AC status | Note |
|---:|---|---|---|
| 19 | Titles “Property settings” / “New property”; close | **diverge** | No titled chrome; Cancel button only |
| 20 | Name, type, options, required, readonly, default, tooltip | **diverge** | Name/type/required/default/description; **no** options UI, **no** readonly checkbox |
| 21 | Required independent of default | **match** | Separate checkbox + default field |
| 22 | Readonly first-class checkbox | **missing** | `readonly` props open view-only (cannot round-trip modifier) |
| 23 | Multiline tooltip/description | **diverge** | Single-line input, “Optional JSDoc description” |
| 24 | Primary Save commits; closes settings | **match** | Label “Save” / “Rename…” |
| 25 | Delete from settings for removable | **missing** | Delete only on list row trash |
| 26 | Rename help (site-wide) | **match** | Confirm step copy in `PropertyEditor.tsx` (#274) |
| 27 | Declaration details tooltip | **missing** | No declaration-info control |
| 28 | Variant rules summary | **missing** | No variant UI |
| 29 | Override (inherited HTML) partial edit | **missing** | `getPropertyEditing` is only `advanced → restricted` else `editable` (`electron-main/properties/propertyContracts.ts`) |
| 30 | Restricted opens read-only settings with reason | **diverge** | Whole-panel advanced: row click does not open editor; no per-prop restricted settings chrome |

### Types and unions

| # | Item | AC status | Note |
|---:|---|---|---|
| 31–35 | Searchable type catalogue + braces toggle + hover commit rules | **missing** / **diverge** | Free-text + short prefix suggestions (`COMMON_PROPERTY_TYPES` in `PropertyType.tsx`) |
| 36–42 | Literal-union Options list UX | **missing** | `PropertyChange` has `kind: 'options'` and `saveDefinitionOptions` exists; **no** renderer Options panel |

### Defaults and expression binding

| # | Item | AC status | Note |
|---:|---|---|---|
| 43–48 | Braces / expression defaults, bind chips, scoped picker | **missing** / **diverge** | Boolean true/false chips or plain text input (`PropertyDefault.tsx`); no expression/bind surface in schema editor |

### External refresh and concurrency

| # | Item | AC status | Note |
|---:|---|---|---|
| 49 | Auto-refresh on external file change | **match** | `onFilesChanged` → `load` |
| 50 | Self-save updates from result | **match** | `mutate` applies `result.value` |
| 51 | Coalesce external change during save | **match** | `savingRef` / `coalescedRef` in `useComponentProperties.ts` |
| 52 | Changed source discards open draft; unchanged preserves | **unclear** | List data refreshes; `PropertyEditor` local draft keyed by selection name may persist across reload |
| 53 | Disk conflict error + reconcile | **match** | `conflict` → reload + error message |
| 54 | Stale / post-unmount ignored | **match** | `seqRef` generation guard |
| 55 | Flush pending page/code saves before read/write | **diverge** | Hook supports `flushPendingWrites`; App/`SettingsPane` do not pass it; `openFile` flushes page save on navigation only |

### Rename / delete error contract

| # | Item | AC status | Note |
|---:|---|---|---|
| 56 | In-use delete refused with guidance | **match** | Message in `electron-main/properties/propertyDefinitions.ts` |
| 57 | Ambiguous rename consumers refused with actionable messages | **match** / **unclear** | Rename IPC + `propertyConsumers` / `propertyRename` present; full message parity with Stacki not exhaustively re-audited here |
| 58 | Default-binding / name-collision refusals | **unclear** | `validatePropertyCode` on save; user-facing matrix vs Stacki not fully mapped |
| 59 | Inherited HTML refuse delete/rename | **missing** | No override contract in AC `propertyContracts.ts` |

---

## 5. Edge cases unique to Atom Crafter

### Edit stack and `drilled-in`

- Page open seeds `editStack` with one `kind: 'page'` entry; `openComponent` pushes `kind: 'component'` (`App.tsx`).
- `appMode.drilledIn = editStack.length > 1` (`App.tsx` ~L2591–L2597).
- Escape → `backOutOfComponent` only when `drilled-in` (and not preview/modal/code-fullscreen/text-field) — `shared/shortcuts/registry.ts`.
- Titlebar swaps PageSwitcher for back-chip while drilled.
- Nested drill keeps outermost `focusPath` / `focusOcc` for canvas dimming (same idea as Stacki).
- `hostFile = editStack[0]` feeds instance-prop samples while drilled (`instanceProps` path ~L3705+).

### Left tabs vs Stacki Properties

Atom Crafter left rail never gains a Properties entry on drill-in. Schema authoring always competes with instance editing inside Settings via the mode switch.

### Shortcuts

| Intent | Atom Crafter | Stacki |
|---|---|---|
| Show instance/settings surface | **`D`** → Settings tab | Settings tab (Style \| Settings) |
| Show schema surface | Props mode inside Settings (no dedicated key) | **`K`** → left Properties |
| Style | **`S`** | Style tab |
| Back out of drill | **Escape** (`backOutOfComponent`) | Escape / close component |

### Props without drill-in (AC-only gate behaviour)

Selecting `<Button>` on a page sets `propsFile` to Button’s definition and shows Props \| Content. User can author `interface Props` without `openComponent`. Stacki’s gate research explicitly notes pages never show schema UI.

### Mutual exclusion

Props mode unmounts/hides `PropsPanel`; Content mode unmounts `ComponentPropertiesPanel`. Stacki can show left schema and right instance **simultaneously** while drilled.

### Layouts

Both products treat layouts like components for open/drill (`openComponent` → `kind: 'component'`). Atom Crafter additionally exposes layout schema on the page layout node via the Settings toggle without opening the layout file.

### Shared types ahead of UI

`shared/componentProperties.ts` already names `PropertyEditing` (`editable` \| `override` \| `restricted`) and `PropertyChange` `options`, but renderer contracts collapse advanced → whole-panel restricted, and no Options editor is mounted — partial port relative to Stacki’s per-prop editing modes.

---

## Compact checklist roll-up

Counts against the 59 #381 checklist lines (static audit):

| Status | Count (approx.) | Theme |
|---|---:|---|
| **match** | ~18 | List basics, advanced degrade, load/save/refresh/conflict, rename confirm, in-use delete |
| **diverge** | ~16 | Gate location, chrome copy, add visibility, description, restricted handling, flush wiring, empty copy |
| **missing** | ~20 | Left `K`, saving overlay, ArrowUp/Down, type catalogue/braces, Options UI, expression defaults, readonly checkbox, declaration/variant/override, client identifier message |
| **unclear** | ~5 | Draft discard on external refresh; full rename/collision message parity |

Highest-impact structural deltas for later map tickets (#383+): (1) right-rail Props \| Content vs left/right split, (2) schema without drill-in, (3) mutual exclusion of schema vs instance, (4) thin type/default/options/expression surface, (5) no Properties/`K` left entry.

---

## Primary Atom Crafter sources

| Path | Relevance |
|---|---|
| `electron-renderer/panels/SettingsPane.tsx` | Props \| Content shell (#261) |
| `electron-renderer/app/App.tsx` | `propsFile` / `authoringComponent`, Settings mount, edit stack, `drilledIn`, `selectedSchema` |
| `electron-renderer/ui/PanelRail.tsx` | Left tabs (no Properties) |
| `electron-renderer/panels/ComponentPropertiesPanel.tsx` | Schema panel chrome |
| `electron-renderer/panels/PropertyPanelContent.tsx`, `PropertyList.tsx`, `PropertyEditor.tsx`, `PropertyType.tsx`, `PropertyDefault.tsx`, `PropertyGrip.tsx` | List/editor behaviour |
| `electron-renderer/panels/useComponentProperties.ts` | Load/save/refresh/busy |
| `electron-renderer/panels/PropsPanel.tsx` | Instance Content path |
| `shared/componentProperties.ts`, `electron-main/properties/propertyContracts.ts`, `electron-main/properties/propertyDefinitions.ts` | Types, editing kinds, IPC errors |
| `shared/shortcuts/registry.ts` | `D` / Escape / left-rail letters |
| `test/settings-pane.test.tsx`, `test/panels/component-properties-panel.test.tsx` | Observed toggle and panel contracts |

Stacki citations: notes on `research/stacki-props-gate` and `research/stacki-component-properties-parity` (map #379).
