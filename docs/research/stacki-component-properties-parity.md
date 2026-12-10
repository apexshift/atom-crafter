# Stacki ComponentPropertiesPanel: behavioural UX parity inventory

Ticket: [#381](https://github.com/apexshift/atom-crafter/issues/381) · Map: [#379](https://github.com/apexshift/atom-crafter/issues/379)  
Branch: `research/stacki-component-properties-parity`  
Upstream surveyed: [flowtricks/stacki](https://github.com/flowtricks/stacki) at `039dc5b` (v0.1.35, 2026-09-28), cloned to `/tmp/stacki-research-381`.  
Prior pointer only: [#256](https://github.com/apexshift/atom-crafter/issues/256) (parsing/IPC); this note re-verifies **user-visible** behaviour.

Findings only; no product decisions.

## Question

What is the full behavioural UX surface of Stacki’s ComponentPropertiesPanel that Atom Crafter should match for parity?

## Short answer

Stacki’s Properties panel is a **left-rail schema editor** gated to an open Astro component/layout file (`K` / Properties tab). It lists props from authored `Props` + `Astro.props`, opens an inline **Property settings** draft for add/edit, supports type/default expression toggles, literal-union options, required/readonly/tooltip, drag and arrow-key reorder, trash remove, project-wide rename with actionable errors, and auto-refresh on external disk changes — without ever opening a raw TypeScript source editor from a prop click. Composite/inherited contracts degrade to per-prop editable / override / restricted modes rather than a separate schema store.

## Method

Static read of Stacki docs + panel/renderer/main sources and the panel lifecycle test:

| Source | Role |
|---|---|
| `docs/component-properties.md` | Product-facing behaviour contract |
| `electron-renderer/panels/ComponentPropertiesPanel.tsx` | List, add, empty/loading/error chrome |
| `electron-renderer/panels/PropertyEditor.tsx` (+ Type/Default/Options/Reorder/DeclarationInfo/ReadOnly) | Settings draft UX |
| `electron-renderer/panels/useComponentProperties.ts` | Load/save, busy, external refresh |
| `electron-renderer/ui/LeftRail.tsx`, `electron-renderer/app/App.tsx` | Gate, shortcut, mount, saving overlay |
| `shared/component-properties.ts`, `electron-main/property*.ts` | Limits and user-visible error strings |
| `test/component-properties-panel.test.js` | Exercised interactions and edge cases |

---

## 1. Where the panel appears (gate)

Observed in `App.tsx` / `LeftRail.tsx` / docs:

- Properties is a **left rail tab** labelled **Properties**, shortcut **`K`** (`aria-label="Properties (K)"`).
- The tab is **absent** unless `currentPage?.kind === 'component'`. Opening a layout still uses `kind: 'component'` (layouts live under `src/layouts` but open as components), matching the doc claim that Properties is available for **component or layout**.
- Leaving a component file while Properties is active forces the left tab back to **navigator**.
- `K` is ignored with meta/ctrl/alt/shift, and while focus is in `INPUT` / `TEXTAREA` / `SELECT` / contentEditable.
- Panel chrome: heading **Properties**, component chip with icon + **name**, absolute **`+`** add control top-right.

The panel edits the **authored declaration**, not a parallel schema (`docs/component-properties.md`).

---

## 2. Adding / removing / reordering props

### Add

- `+` (`aria-label="Add property"`) is shown only when no property settings draft is open.
- Disabled when `data.advanced` or `busy`. Advanced title: **“Add declarations to this combined type in source”**; otherwise **“Add property”**.
- Click opens selection with empty `EMPTY_PROPERTY` (`name: ''`, `type: 'string'`, flags false, empty default/description). Editor title: **“New property”**.
- Save validates identifier client-side: `/^[A-Za-z_$][\w$]*$/`; failure alert: **“Use a name such as title, imageUrl, or isVisible.”** (no IPC).
- Server-side duplicates / limits surface as alerts (e.g. **“A property named X already exists.”**, **“The component property limit has been reached.”**).

### Remove

- List row trash (`aria-label="Delete {name}"`, title **Remove**) and editor danger trash (`aria-label="Delete {originalName}"`, title **Delete property**).
- List remove disabled when `busy` or prop is not `editing.kind === 'editable'` (advanced/restricted/override cannot trash from the list).
- Editor trash omitted for **override** (inherited HTML) props; name field disabled for those.
- In-use refusal: **“This property is still referenced. Remove its component usages before deleting it.”**
- Inherited delete refusal: **“Inherited HTML attributes cannot be deleted.”**
- Docs: unused props deletable; props still referenced by component or consumers must be disconnected first.

### Reorder

- Drag via grip (`aria-label="Reorder {name}"`, title **“Drag to reorder (or use arrow keys)”**).
- Grip disabled when `busy`, `advanced`, or fewer than two props.
- Keyboard: **ArrowUp** / **ArrowDown** on the grip move by one gap (Down uses gap `index + 2` in the shared gap model).
- Drop indicators: `.drop-before` / `.drop-after` inset accent lines.
- Persist as `{ kind: 'order', names }` after flush; advanced contracts refuse add/reorder with **“Add or reorder declarations in this combined type in source.”**

---

## 3. Types, defaults, required/readonly, descriptions, options/unions

### Settings draft fields (editable)

| Control | UX |
|---|---|
| **Name** | Text input, autofocus unless inherited override; max `nameCharsMax` (128). |
| **Type expression** | Searchable dropdown of curated types **or** braces-toggle plain input (see §4). |
| **Options** | Shown only for literal unions; ListField add/edit/remove/reorder (see below). |
| **Required** / **Readonly** | Independent checkboxes; required does not imply/clear default. |
| **Default value** | Literal control or expression binding (see §4). |
| **Tooltip** | Textarea (JSDoc description), placeholder **“Describe how to use this property…”**, 5 rows, max `textCharsMax`. |
| **Save property** | Primary commit of draft (`kind: 'save'`). |

### Type dropdown catalogue (`PropertyType.tsx`)

Curated values (labels/hints as shown): `string` (Text / link), `number`, `boolean` (Switch), Options (union) seed `"Option 1" | "Option 2"`, Array `readonly string[]`, Tuple `readonly [string, number]`, Record `Record<string, unknown>`, `object`, Function `(value: string) => void`, `Date`, Promise `Promise<string>`, `bigint`, `symbol`, `null`, `undefined`, `unknown`, `never`, `void`, `any` (Unchecked value). Search placeholder **“Search types…”**. `livePreview={false}` — hovering a choice does not change the prop.

### Literal union options (`PropertyOptions` + `ListField`)

- Rows share ListFieldRow chrome with property rows (grip, text, hover trash).
- **Add item**, drag-and-drop reorder, click-to-edit popover; clicking the open option again closes and commits.
- Enter in the option editor commits/closes; Escape closes the option popover (and can leave a draft value applied per test).
- Option list scrolls after ~six rows (`max-height: min(180px, 30vh)`); **Add item** stays outside the scroll region.
- Minimum one option (`itemsMin={1}`): last remove disabled.
- Adapter preserves string vs non-string literals that share a visible label (`true` vs `"true"`, `1` vs `"1"`).
- Renaming an option that is the current default updates the default expression with it.
- Immediate reorder of options on an existing prop commits via `{ kind: 'options' }` without waiting for Save; failed commit rolls the draft type back.

### Icons in the list

- boolean → switch icon; number → number icon; string → **T**; literal union → properties icon; else **{}**.
- Required marker: purple `*` with title **Required**.

---

## 4. Expression vs literal toggles and unsupported-type fallbacks

### Type braces toggle

- Always available on Type expression.
- Labels: **“Write a type expression”** / **“Use the type dropdown”**; `aria-pressed` when in expression mode.
- Unsupported / custom types (**not** in the catalogue and not a parseable literal union) **open directly in input mode**.
- Switching modes preserves the current type string and union options; custom expressions appear as a “Custom type” choice when returning to the dropdown.

### Default braces toggle

- Shown only when type is `string` | `number` | `boolean` or a literal union (“simple”).
- Labels: **“Write a default expression”** / **“Use the default value control”**.
- Initial mode: literal if the stored default parses as a simple literal for that type; otherwise expression.
- Literal controls:
  - boolean / union → searchable dropdown with **No default** + choices (search **“Search defaults…”**); hover does not preview-change.
  - number → `<input type="number" step="any">`.
  - string → text input; stored as JSON-stringified; single-quoted Astro defaults decode for display.
- Expression mode: `ExpressionBindingField` (ExprInput + bind handle + scoped DataPicker chips). Placeholder `'"Hello", 42, true, [], {…}'`. Defaults that name another frontmatter identifier show as chips and can be repointed via the picker.

### Unsupported / restricted presentation

- Clicking a prop **never** opens a full TypeScript source editor (`aria-label="Component TypeScript source"` absent in tests).
- Restricted props open **Property settings** with read-only fields + reason text (see §6).

---

## 5. Rename flows and user-visible errors

### In the settings draft

- Editing Name away from `originalName` shows help: **“Renaming updates this component’s prop references and its instances across the website.”**
- Save carries `originalName` + new `property` (+ optional `optionRenames`).
- Inherited override: name input **disabled**; rename attempt refused server-side: **“Inherited HTML attributes cannot be renamed.”**

### Project-wide rename outcomes (surfaced as panel `role="alert"` errors)

Observed message strings from `electron-main/properties/propertyRename.ts` / `propertyConsumers.ts` / `propertyDefinitions.ts` (non-exhaustive of codes, exhaustive of user copy found):

| Situation | Message (as authored) |
|---|---|
| Dynamic prop spread on instance | `An instance uses a dynamic prop spread. Make its props explicit before renaming this option.` / similar for prop rename |
| Consumer JS/outside Astro·MDX, dynamic import, re-export, MD layout frontmatter | `{file} {reason}. Update that consumer explicitly before changing the prop name.` |
| Symlinked sources | `Project sources contain a symbolic link. Resolve it before a project-wide rename.` |
| Collision on instance | `An instance already passes {to}.` |
| Spread already has target key | `A spread already contains {to}.` |
| Computed `Astro.props[...]` | `Astro.props has a computed key. Make that access explicit before editing this property.` |
| Forwarded/aliased `Astro.props` | `Astro.props is forwarded or aliased. Update that code explicitly before editing this property.` |
| Default read before binding | `A prop read precedes its default. Move the Astro.props binding before that read in source.` |
| Local name collision for new default binding | `The name {name} is already in scope. Add an aliased default in TypeScript source.` |
| Disk conflict (optimistic lock) | message from result (test uses `Changed on disk`); panel auto-reconciles |
| Generic write failure | e.g. `Write failed. Try again.` — draft stays open |

Docs add: renames follow imports/aliases; update explicit attrs, shorthand, inline object spreads, direct `Astro.props` accesses; preserve destructure local aliases; leave CSS/text/comments alone. Multi-file renames validate then batch-write with restore on OS error.

Client validation errors stay in the editor; IPC failures also render under the panel as `.property-error`.

---

## 6. External file-change refresh (as experienced)

From `useComponentProperties.ts` + docs + tests:

1. Panel subscribes to project file changes for the **open component path** only (other files ignored).
2. Stacki self-writes are filtered by the project watcher before IPC; successful saves **accept the returned model** (no extra disk read).
3. External change while **idle**: re-read; if `source` text changed → bump `revision`, remount list content, **discard open property draft**; if source unchanged → **keep draft**.
4. External change while **saving**: coalesced; one refresh after save completes (`flushExternal`).
5. Conflict on save (`code: 'conflict'`): show error, **requestRefresh**, editor closes when snapshot replaces data (test: reconciled list, no editor).
6. Stale/out-of-order reads ignored via version token; responses after unmount ignored.
7. Initial load flushes pending page/code saves before read; edits flush again before write.
8. Read failure shows panel error state (e.g. **File missing**); a later successful external notify recovers the list.
9. No manual **Reload** control in the panel UI (explicitly asserted absent).

---

## 7. Empty, loading, read-only, composite/inherited states

| State | What the user sees |
|---|---|
| **Loading** | `Loading properties…` |
| **Load error** | `role="alert"` with message |
| **Empty list** | `No properties yet. Add a property to define what each instance can customize.` |
| **Busy / saving** | List/add disabled; settings fieldset disabled; close disabled while `access === 'saving'`; app-wide overlay **“Saving component properties…”** (`role="status"`, cursor progress) |
| **Save/op error** | `.property-error` alert under panel; settings may remain open |
| **`advanced` composite** | Add/reorder disabled with source-oriented titles; per-prop `editing` still drives row trash / editor mode |
| **`editing: editable`** | Full settings; list trash enabled |
| **`editing: override`** | Help reason (e.g. **“This HTML attribute will be declared locally when you save it.”**); name disabled; no delete; other fields editable |
| **`editing: restricted`** | Read-only fields + reason (fallback **“Edit this prop’s declaration in source.”**); still dismissible settings |
| **Variant conditions** | **Variant rules** list of condition strings above the fields |
| **Declaration info** | Help-circle button `aria-label="Declaration details"`; `title` tooltip with `Label (line N): expression` (+ default line); click does **not** navigate/open source |
| **Aliases** | Local aliases for primitives/unions resolve to visual controls; editing options writes the union on that field alone; shared alias types elsewhere preserved |

Restricted reason strings observed in contracts/definitions:

- `This prop uses complex destructuring. Edit it in source.`
- `This prop uses a quoted name. Edit it in source.`
- `This inherited prop has no unambiguous local declaration to update.`
- `This prop has variant rules. Edit its declaration in source to preserve those rules.`
- `This prop combines multiple declarations. Edit those declarations in source.`
- `This prop depends on a shared or computed type that must be edited in source.`
- `This prop has a separate runtime type. Edit both declarations together in source.`
- `This prop is inherited or imported. Edit its declaration in source.`
- `Duplicate type declarations require editing in source.`

---

## 8. Keyboard and pointer interactions (panel contract)

- **Left rail `K`**: toggle Properties when a component/layout file is open (see §1).
- **Open prop**: click row main button → Property settings draft (replaces list chrome for that selection; add hidden).
- **Close settings**: × (`aria-label="Close property settings"`); outside `mousedown`; window blur into an **iframe** (canvas); `postMessage` `avb:click-node` / `avb:open-node`. Nested option popovers and type/default dropdowns count as inside the editor (do not dismiss parent).
- **Dismiss while saving**: listeners inactive (`access === 'saving'`).
- **Reorder**: pointer drag on grip; ArrowUp/ArrowDown on focused grip.
- **Options**: click row to open popover (focus + select all); Enter commit; Escape close; click same row toggles closed; drag rows; trash; Add item.
- **Type/default dropdowns**: searchable; Escape closes search without applying hover; click applies; hover never applies (`livePreview={false}`).
- **Braces toggles**: click switches mode; expression type input `autoFocus`.
- **Default chips**: mousedown on chip opens scoped bind menu; pick replaces expression.
- **No** prop click → raw source editor.

Limits that bound the UX (from `PROPERTY_LIMITS`): fields max = schema field limit; name 128; text 32768; source 2 MiB; traversal caps for rename.

---

## Parity checklist

One line per user-visible behaviour for the eventual #379 spec. (Findings inventory — not an Atom Crafter commitment.)

### Gate and chrome

1. Properties schema surface is available only while an Astro **component or layout** file is the open editable page.
2. Entry is a left-rail **Properties** control with shortcut **`K`** (no modifier; ignored while typing in fields).
3. Leaving the component/layout file removes/hides the Properties entry and does not leave the user stranded on that tab.
4. Panel shows heading **Properties** plus the open component’s **name** (with component affordance).
5. Global **saving** overlay/status (**Saving component properties…**) blocks interaction for the duration of a props write/refresh cycle.

### List surface

6. Empty state copy explains there are no properties yet and that adding defines instance customization.
7. Loading state shows a loading message; load failures show an alert message.
8. Each row shows type-kind icon, prop name, and required `*` marker when required.
9. Clicking a row opens inline property settings (does **not** open a raw TS source editor).
10. Rows support trash remove when the prop is locally editable; trash disabled for restricted/override/advanced-non-editable cases.
11. Rows support drag reorder via a grip when ≥2 props and the contract allows reorder.
12. Grip supports **ArrowUp** / **ArrowDown** keyboard reorder with the same semantics as drag gaps.
13. Reorder/add disabled (with source-oriented explanation) for advanced/combined contracts that cannot safely mutate membership/order visually.
14. Operation errors (remove in-use, rename refusal, write failure, etc.) appear as visible alerts without a silent no-op.

### Add property

15. **`+` / Add property** creates a **New property** draft with default type `string` and empty name/default/description.
16. Add is hidden while a settings draft is open; disabled while busy or when advanced contracts forbid visual add.
17. Invalid identifier names are blocked client-side with guidance like **Use a name such as title, imageUrl, or isVisible.**
18. Duplicate names and field-count limits surface as user-visible errors.

### Property settings (editable)

19. Settings title is **Property settings** for existing props and **New property** for adds; close control present.
20. Name, type, options (if union), required, readonly, default, and tooltip (description) are editable in one draft.
21. Required and default are independent (default does not clear required obligation).
22. Readonly is a first-class checkbox distinct from required.
23. Tooltip is a multiline description field with author-oriented placeholder.
24. Primary **Save property** commits the draft; successful save closes settings.
25. Delete from settings available for removable props; omitted/disabled for inherited overrides.
26. Rename-in-progress shows help that rename updates this component and its instances site-wide.
27. Declaration details appear as an info tooltip (label/line/expression), not as runtime binding chips, and do not navigate to source.
28. Variant-dependent props show a **Variant rules** summary when conditions exist.
29. Override (inherited HTML) props show reason help, keep non-name fields editable, disable rename/delete.
30. Restricted props open the same settings chrome in **read-only** form with an explanatory reason (never a dead click).

### Types and unions

31. Type uses a searchable catalogue of common TS/React-ish choices (primitives, Options union, array/tuple/record/object, function, Date, Promise, nullish, unknown/never/void/any, …).
32. Braces toggle switches type between catalogue dropdown and free-form type expression input.
33. Unsupported/custom types open in expression/input mode by default.
34. Mode switches preserve the current type text and any literal union options.
35. Hovering type menu choices does not change the draft type until commit/click.
36. Literal unions expose an **Options** list with add, click-to-edit popover, remove, and reorder.
37. Options list scrolls after roughly six visible rows; Add stays outside the scroll region.
38. Options cannot be reduced below one entry via trash.
39. Option edit popover: Enter commits/closes; Escape closes; re-clicking the open row closes/commits.
40. Mixed string/non-string literals with the same visible label stay distinct in storage/display.
41. Renaming an option that is the current default updates that default with the option.
42. Option reorder on an existing prop can commit immediately (without Save); failure restores prior options.

### Defaults and expression binding

43. Simple types offer a braces toggle between literal default control and expression editor.
44. Non-simple types (or non-literal stored defaults) open in expression mode.
45. Boolean/union defaults use a searchable dropdown including **No default**.
46. Number/string literal defaults use appropriate scalar inputs (string values round-trip through quoted expressions).
47. Expression defaults use the shared expression/bind UI (chips + scoped picker) against frontmatter scope.
48. Defaults that reference another identifier display as chips and can be retargeted via the picker.

### External refresh and concurrency

49. External edits to the open component file refresh the panel automatically (no manual Reload control).
50. Self-saves update the panel from the save result without a redundant flicker read.
51. External changes during an in-flight save coalesce into a single post-save refresh.
52. Changed source replaces/discards an open draft; unchanged source preserves the draft.
53. Disk conflict on save surfaces an error and reconciles to the newer revision (editor does not stick on a stale draft).
54. Stale reads and post-unmount responses are ignored.
55. Pending page/code saves flush before property reads (initial) and before property writes.

### Rename / delete error contract (user-facing)

56. In-use delete is refused with guidance to remove component usages first.
57. Ambiguous rename consumers (dynamic spreads, computed access, forwarded props, non-Astro/MDX consumers, dynamic imports, re-exports, symlinks, collisions) refuse **before** writing, with actionable messages naming the problem.
58. Default-binding order and in-scope name collisions for new defaults refuse with source-oriented guidance.
59. Inherited HTML attributes refuse delete/rename explicitly.

---

## Sources (Stacki `039dc5b`)

- `/tmp/stacki-research-381/docs/component-properties.md`
- `/tmp/stacki-research-381/electron-renderer/panels/ComponentPropertiesPanel.tsx`
- `/tmp/stacki-research-381/electron-renderer/panels/PropertyEditor.tsx`
- `/tmp/stacki-research-381/electron-renderer/panels/PropertyType.tsx`
- `/tmp/stacki-research-381/electron-renderer/panels/PropertyDefault.tsx`
- `/tmp/stacki-research-381/electron-renderer/panels/PropertyOptions.tsx`
- `/tmp/stacki-research-381/electron-renderer/panels/PropertyReorder.tsx`
- `/tmp/stacki-research-381/electron-renderer/panels/PropertyDeclarationInfo.tsx`
- `/tmp/stacki-research-381/electron-renderer/panels/PropertyReadOnlyFields.tsx`
- `/tmp/stacki-research-381/electron-renderer/panels/useComponentProperties.ts`
- `/tmp/stacki-research-381/electron-renderer/panels/componentProperties.css`
- `/tmp/stacki-research-381/electron-renderer/panels/ListField.tsx`, `electron-renderer/ui/ListFieldRow.tsx`, `electron-renderer/ui/useDismiss.ts`, `electron-renderer/ui/LeftRail.tsx`
- `/tmp/stacki-research-381/electron-renderer/app/App.tsx`, `src/usePropertySaveGuard.ts`
- `/tmp/stacki-research-381/shared/component-properties.ts`
- `/tmp/stacki-research-381/electron-main/properties/propertyDefinitions.ts`, `propertyContracts.ts`, `propertyRename.ts`, `propertyConsumers.ts`, `propertySyntax.ts`
- `/tmp/stacki-research-381/test/component-properties-panel.test.js`
