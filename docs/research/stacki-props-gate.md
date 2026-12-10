# Stacki: when schema properties UI vs instance values appear

Research for [#380](https://github.com/apexshift/atom-crafter/issues/380), part of map [#379](https://github.com/apexshift/atom-crafter/issues/379). Findings only; no decisions.

**Upstream:** [flowtricks/stacki](https://github.com/flowtricks/stacki) at `039dc5b` (v0.1.35), cloned read-only to `/tmp/stacki-research-380`. Prior Atom Crafter survey [#256](https://github.com/apexshift/atom-crafter/issues/256) covers panel IPC/parsing; this note re-verifies the **UX gate** only.

## Short answer

Stacki does **not** toggle schema editing vs instance values inside one right-hand Settings surface. The gate is structural:

| Concern | Surface | Gate |
|---|---|---|
| Schema / `interface Props` authoring | Left rail **Properties** (`K`) → `ComponentPropertiesPanel` | Only while the open editor file is a drilled component or layout (`currentPage.kind === 'component'`) |
| Instance prop / attribute / content values | Right panel **Settings** → `PropsPanel` | Whenever an editable page/model is open (`pageState?.editable`), for the current selection |

There is no Stacki equivalent of Atom Crafter’s Props \| Content mode switch ([#261](https://github.com/apexshift/atom-crafter/issues/261) / `SettingsPane`).

---

## 1. Schema editing surface (`ComponentPropertiesPanel` / left Properties)

### What it is

- Docs: “Properties (K) is available while editing an Astro component or layout. The panel edits the component's authored `Props` declaration and `Astro.props` defaults.” (`docs/component-properties.md` L1–L5)
- UI: left panel when `leftTab === 'properties'`, rendering `ComponentPropertiesPanel` with `file={currentPage.path}` (`electron-renderer/app/App.tsx` L4593–L4602)
- Panel itself is a dedicated “Properties” section headed by the component name (`electron-renderer/panels/ComponentPropertiesPanel.tsx` L30–L58)

### When the surface exists

1. `componentPropertiesOpen = currentPage?.kind === 'component'` (`electron-renderer/app/App.tsx` L581).
2. That flag is passed to `LeftRail` as `componentOpen` (`electron-renderer/app/App.tsx` L4585–L4588).
3. `LeftRail` **filters the Properties tab out of the rail** unless `componentOpen` is true (`electron-renderer/ui/LeftRail.tsx` L65). Shortcut `K` is likewise gated (`electron-renderer/ui/LeftRail.tsx` L133–L134).
4. Leaving a component file forces the left tab off Properties: if `!componentPropertiesOpen` and `leftTab === 'properties'`, App resets to `'navigator'` (`electron-renderer/app/App.tsx` L582–L586).

### When it opens

Drill-in alone does **not** auto-select Properties. The tab becomes available; the user opens it via the rail button or `K`. Default left tab remains `'navigator'` (`electron-renderer/app/App.tsx` L575).

### Layouts share the same gate

`openComponent` resolves both `scan.components` and `scan.layouts`, then always builds an `OpenFile` with `kind: 'component'` (`electron-renderer/app/App.tsx` L1196–L1261). So a drilled layout satisfies `currentPage.kind === 'component'` and unlocks Properties the same way a component does — matching the docs’ “component or layout” wording.

`OpenKind` is only `'page' | 'component'` (`src/appTypes.ts` L23–L33); there is no separate `'layout'` open kind.

---

## 2. Instance values surface (`PropsPanel` / right Settings)

### What it is

- Right chrome tabs are only **Style** and **Settings** (`src/appTypes.ts` L105; `electron-renderer/app/App.tsx` L5072–L5086).
- Settings hosts lazy `PropsPanel` (`electron-renderer/app/App.tsx` L196, L5122–L5131).
- Comment on the panel: “Edits the props of the selected node. Fields come from the component's prop schema … plus any props already set on the node that aren't in the schema.” (`electron-renderer/panels/PropsPanel.tsx` L97–L99)

### When it exists

The whole right panel mounts when `pageState?.editable && !previewRef` (`electron-renderer/app/App.tsx` L5068–L5069). That covers editable pages **and** drilled component/layout files (both load an editable model via `openFile` / `readPage`).

Visibility of the Settings **body** is `display: rightTab === 'settings' ? 'contents' : 'none'` (`electron-renderer/app/App.tsx` L5122); Style and Settings share the panel shell.

### What “schema” means here

`PropsPanel` receives a **read-only field schema** for controls (`schema={selectedSchema}`), not an authoring UI:

- Layout node (`selectedId === 'layout'`): schema from the scanned layout (`electron-renderer/app/App.tsx` L3756–L3757)
- HTML element: built-in element schema + `class` (`electron-renderer/app/App.tsx` L3759–L3760)
- Component instance: schema from `insertables` (components ∪ layouts) or Astro asset def (`electron-renderer/app/App.tsx` L3762–L3772, insertables at L646–L648)

Writes go through `onSetProp` / `onSetProps` into the **open file’s page model** (`electron-renderer/app/App.tsx` L5161–L5166) — instance attributes on the selected node, not `interface Props` text.

Empty selection shows “Select a component to edit its props.” (`electron-renderer/panels/PropsPanel.tsx` L353–L363). A component with no declared props shows a help empty state (`electron-renderer/panels/PropsPanel.tsx` L280–L290).

### “Content” inside Settings is a field, not a mode

`PropsPanel` may show a **Content** rich-text field when children are inline-only (or empty and can hold text / default slot) (`electron-renderer/panels/PropsPanel.tsx` L712–L724). Class / attributes / comment / slot sit in a collapsible “Settings” subgroup remembered in a module-level `settingsGroupOpen` (`electron-renderer/panels/PropsPanel.tsx` L111–L113, L274–L279). Neither is a schema-vs-instance toggle.

---

## 3. How drill-into a component/layout file changes the surfaces

`openFile` makes `currentPage` whatever is being edited so “saving, undo, the navigator, and the props panel all follow without special cases” (`electron-renderer/app/App.tsx` L1018–L1020).

`openComponent` (canvas double-click, navigator, palette usage, etc.):

1. Resolves the `.astro` file (import path, then name match in components/layouts).
2. Pushes an entry onto `editStack` with `kind: 'component'`, `focusPath` / `focusOcc` for canvas dimming, and `hostKey` for return selection (`electron-renderer/app/App.tsx` L1178–L1268).
3. Nested drill keeps the **outermost** page focus path so deeper internals are not re-addressed on the page canvas (`electron-renderer/app/App.tsx` L1225–L1252).

Effects on surfaces:

| Surface | On page | After drill-in |
|---|---|---|
| Left Properties tab | Hidden | Available (`componentOpen`); still user-opened |
| `ComponentPropertiesPanel` file | N/A | `currentPage.path` (the definition being authored) |
| Right Settings / `PropsPanel` | Instance values on page model | Instance values on **definition file** model (selected child nodes) |
| Escape / close | — | `closeComponent` pops stack (`electron-renderer/app/App.tsx` L1273–L1286) |

Canvas double-click drills components; empty path over layout chrome opens the layout file (`electron-renderer/app/App.tsx` L4965–L4982).

---

## 4. Page-selected component instances and page layouts (instance values only)

On a page (`kind: 'page'`):

- Left Properties tab is absent (`componentPropertiesOpen` false).
- Selecting a component instance → `PropsPanel` + `selectedSchema` from that component’s scanned schema; values are attributes on the page node.
- Selecting the page layout node (`selectedId === 'layout'`) → same panel with layout schema and a “layout” badge (`electron-renderer/app/App.tsx` L3756–L3757; `electron-renderer/panels/PropsPanel.tsx` L263–L264).
- To author the layout’s `interface Props`, the user must drill into the layout file (`openComponent`), not flip a Settings mode.

Palette “open usage” opens pages via `selectPage`, or drills components/layouts via `openComponent` — “the same as opening one from the canvas” (`electron-renderer/app/App.tsx` L4667–L4681).

---

## 5. Nested components while already drilled into a parent definition

While `currentPage` is parent definition file `A.astro`:

1. **Select** nested instance `<B>` inside `A`’s tree → right `PropsPanel` edits **B’s instance attributes as written in A** (A’s model). Left Properties (if open) still edits **A’s** `interface Props` (`file={currentPage.path}`).
2. **Double-click / open** `B` → `openComponent` pushes B onto `editStack` with `kind: 'component'`. Left Properties now targets **B’s** file. Right `PropsPanel` edits B’s internal tree.
3. Focus path for canvas highlighting stays the outermost host instance (`electron-renderer/app/App.tsx` L1249–L1252).

`instanceProps` / `propsSample` only enrich data-picker samples for the file opened from a host instance (`electron-renderer/app/App.tsx` L3804–L3850, L4395–L4399; `src/instanceProps.ts` L1–L16). They do not open schema editing.

---

## 6. Toggle / mode switch comparable to Atom Crafter Props \| Content (#261)?

**No.** Observed gates and switches:

| Mechanism | Role | Schema vs instance? |
|---|---|---|
| Left Properties tab presence (`componentOpen` / `kind === 'component'`) | Unlocks `ComponentPropertiesPanel` | **Yes — structural gate** |
| Right Style \| Settings tabs | Style vs instance inspector | No (Settings is always instance/`PropsPanel`) |
| PropsPanel “Content” field | Inline text / default slot content | No |
| PropsPanel collapsible Settings subgroup | class / attrs / comment / slot | No |
| CMS `cmsSettings` | Collection field schema vs entries | Unrelated CMS surface |

Atom Crafter today co-locates definition and instance under right Settings via `SettingsPane` Props \| Content (`electron-renderer/panels/SettingsPane.tsx` L1–L4, L18–L24; `electron-renderer/panels/README.md` L63–L68; `electron-renderer/app/App.tsx` L4276–L4290). Stacki keeps definition authoring on the **left** and only while drilled in; instance editing stays on the **right** regardless of page vs drill-in.

---

## Parity-relevant summary (for map #379)

Facts useful to later tickets (not recommendations):

1. **Drill-in is the schema gate.** Schema UI exists only when the open editor file is a component/layout (`kind: 'component'`). Pages never show it.
2. **Layouts use the same open kind and gate as components** (`openComponent` → `kind: 'component'`).
3. **Surfaces are split left/right**, not toggled in one panel: left Properties = schema; right Settings = instance values (plus Style).
4. **Schema field lists on the right are read-only descriptors** driving instance controls; they are not the authoring UI.
5. **Nested selection inside a definition** edits nested *instance* attrs in the parent file; nested *schema* authoring requires a further drill-in.
6. **No Props \| Content toggle** exists upstream; removing Atom Crafter’s `#261` bar would move toward this structural split, not toward a Stacki mode switch that isn’t there.
7. **Properties does not auto-open on drill**; availability ≠ selection. Shortcut `K` is the documented entry (`docs/component-properties.md` L1–L3; `LeftRail.tsx` L18, L133–L134).

### Primary source index

| Path | Relevance |
|---|---|
| `docs/component-properties.md` | Product description of Properties (K) |
| `src/appTypes.ts` | `OpenKind`, `LeftTab`, `RightTab` |
| `electron-renderer/ui/LeftRail.tsx` | Properties tab filter + `K` |
| `electron-renderer/app/App.tsx` | `componentPropertiesOpen`, `openComponent`, `selectedSchema`, panel mount |
| `electron-renderer/panels/ComponentPropertiesPanel.tsx` | Schema authoring UI |
| `electron-renderer/panels/PropsPanel.tsx` | Instance Settings UI |
| `src/instanceProps.ts` | Host-instance sample values while drilled |
