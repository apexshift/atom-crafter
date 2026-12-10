# Duplicate and overlapping UI widgets: are the differences load-bearing?

> **Superseded (9 Nov 2026).** This note describes the tree at `bf977bc`. Most of its rows are now stale. The current map is [`phase-f-widget-inventory.md`](phase-f-widget-inventory.md) (#748). Keep this file for history only; do not plan work from it.

Research for #325 (parent map #319). It extended `docs/research/ui-component-audit.md`, which is not in this repo. Findings only. No decisions.

Tree examined: commit `bf977bc`, 479 commits of history.

## Method

- **Importers** come from a Node scan (not committed; about 15 lines) over every `.ts/.tsx/.js/.jsx/.mjs/.css/.html` under `src/`, `test/` and `scripts/`. It matches `from`, `import`, `require`, `import(` and `glob` followed by a single-, double- or back-quoted relative specifier, resolves it against the importing file, strips `.ts/.tsx/.js/.jsx/.css`, and compares to the target path. Double-quoted specifiers (as in `App.tsx`) and `.jsx`-suffixed specifiers that point at `.tsx` files are therefore handled. `import.meta.glob` is absent from `src` (first audit), so no glob-based importer exists.
- The first audit's importer counts matched by **basename**, so two files with the same name were merged. That is why it reported "11 importers" for both `PropTip` files; the real split is 1 versus 10 (section 2.3). Its figures for same-named pairs should not be relied on. Where I quote counts below they are from this scan.
- **Usage counts** (`<Select`, `<button`, etc.) are line-agnostic `grep -o` element counts and include tests only where stated.
- **History** is `git log --follow`, commit bodies, and `git log -S`. History is coarse: the tree begins with a 30 Jul 2026 import ("Stacki", `d44acab`) and most files have 2 to 11 commits, many in large multi-topic commits.
- Deliberate versus accidental is judged only from what the commit messages, file header comments and docs say. Where none says, I write "not stated".

## 1. Summary table

| Pair | Real importers (this scan) | Origin | Difference looks | 
|---|---|---|---|
| `ui/Dropdown` vs `style-panel/components/Select` | Dropdown 9 non-test files + 2 tests; Select 10 non-test files + 1 test | Dropdown: `d44acab` (Stacki import, 30 Jul). Select: `3355ebf` (v0.1.3 style-panel port "moden's, adapted", 30 Jul), same day | Different feature sets; origin split is the port. Reason for two is not stated |
| `ui/CodeEditor` vs `style-panel/components/CodeEditor` | ui 6 files; style-panel 2 files (+ self) | ui: `d44acab`. style-panel: `3355ebf` | Different libraries (raw `codemirror` vs `@uiw/react-codemirror`), different scope. Not stated |
| `ui/PropTip` vs `style-panel/components/PropTip` | ui 1 (`panels/PropField`); style-panel 10 | ui: `c86d089` (v0.1.6). style-panel: `d53776a` file (earlier form in `3355ebf` lineage) | Different jobs behind one name; both survive one another's rewrites |
| Three (four) tooltip implementations | `shortcuts/Tooltip` 16 files (incl. 1 test); `HoverTooltip` 6 files; rail tooltip 1 file | Tooltip: `8b3c98d` 15 Sep (#161). HoverTooltip: `3355ebf` | See 2.4 |
| `panels/PropField` vs `style-panel/PropField` | panels 1 (`PropsPanel`); style-panel **0** | style-panel: `3355ebf`; panels: extracted 22 Sep | style-panel one is dead and superseded by a local copy in `SizeSection` |
| `HelpPopover` | **0** (only its own CSS) | `3355ebf` | Dead; takes `IconButton` with it |
| Ad-hoc buttons vs `IconButton` | `IconButton` only importer is dead `HelpPopover` | `3355ebf` | See 2.7 |
| "display" segmented bar vs `SegmentedControl` | SegmentedControl 12 non-self files; SegmentPill 8; SegmentedField 1 | pill `d53776a`; control and field `3355ebf` | Two CSS class families, both live |
| Two popover-positioning helpers | `popupBox` (Dropdown) 1 file; `panel-box` 6 non-self files + Select | `d44acab` / `3355ebf` (+`840b5bd`) | Different coordinate models |

## 2. Per-pair findings

### 2.1 `Dropdown` vs `Select`

**Files.** `electron-renderer/ui/Dropdown.tsx` (359 lines) and `src/style-panel/components/Select.tsx` (614 lines).

**Consumers.**

- Dropdown (non-test): `features/design-system/FrameworkScaleEditor.tsx`, `PagesPanel.tsx`, `PropField.tsx`, `TerminalDock.tsx`, `VariablesView.tsx`; `ui/CustomValueEditor.tsx`, `DynamicPicker.tsx`, `LinkField.tsx`, `MoreMenu.tsx`. Tests: `test/dropdown.test.ts`, `test/ui/panel-sound.test.ts`. About 9 `<Dropdown` elements in the tree.
- Select (non-test): ten files, all under `src/style-panel/` (`AlignControl`, `BackgroundSection`, `EffectsSection`, `EmbedEditor`, `FilterFields`, `GridControls`, `LayoutSection`, `PositionSection`, `SizeSection`, `TypographySection`). Test: `test/ui/sound.test.ts`. About 20 `<Select` elements.
- The consumer split follows the folder split exactly: no `electron-renderer/panels` or `electron-renderer/ui` file imports `Select`, and no `src/style-panel` file imports `Dropdown` (`ClipPath.tsx` has neither; it has its own preset dropdown, section 3.6).
- Native `<select>`: 4 elements, all in `features/cms/ContentView.tsx` (the 5th grep hit is the comment in `Dropdown.tsx` "replaces native <select>").

**Prop and behaviour diff.**

| Aspect | Dropdown | Select |
|---|---|---|
| Option shape | `{value,label,dim?,hint?,icon?}` | `{value,label,icon?,marked?,heading?,indent?,triggerLabel?,triggerIcon?,tone?,action?}` |
| Generic typing | `string` | `<T extends string>` |
| Live preview | `livePreview` (default **on**, opt out with `false`); hover or arrow applies via `onChange`, closing without pick reverts to committed value | `onPreview(value\|null)` (opt-in); does not call `onChange`; `null` on close-without-pick |
| Search | `searchable`, `searchPlaceholder` | same, plus heading-aware filter (group shows if heading matches) |
| Trigger variants | one | `variant: 'default' \| 'link'`, `customInput` (input plus chevron chip), `hideTriggerIcon` |
| Disabled, id, aria | `className`, `menuClassName`, `placeholder` | `disabled`, `id`, `ariaLabel`, `labelId` |
| Row actions | none | `action` (edit pencil on hovered row) |
| Group headings / indent | none | yes |
| ARIA | popup `role="menu"` | trigger `aria-haspopup="listbox"`, `role="listbox"`, `role="option"`, `aria-activedescendant` |
| Keyboard | Enter/Space/Arrows/Escape | Arrows/Home/End/Enter/Escape/Tab and type-ahead |
| Sound | `useSoundHere()` context gates the notes (`soundScope.tsx`) | imports `endDragNotes, hoverNote` from `ui/sound.js` directly; no `useSoundHere` reference |
| Positioning | `position: fixed`, `popupBox()` below/above by room, capped `maxHeight`; not portaled (no `createPortal` in file) | `panelBounds` from `lib/panel-box`, `dropUp` state, class `is-up` |
| Adopted features | used by `DynamicPicker` for `searchable` + `menuClassName` | features used across the ten style-panel files: `onPreview` (9 files), `customInput` (6), `searchable` (4), `heading` (4), `hideTriggerIcon` (2), `variant`/`action`/`triggerLabel` (`EmbedEditor` only) |

**CSS they depend on.**

- Dropdown: `dd-*` classes, 56 lines in `electron-renderer/app/styles.css` only. `dd-popup` is **reused by other components**: `ui/ClassInput.tsx` (twice), `ui/RichContent.tsx`, `panels/propBindings.tsx` (twice), `panels/propNodeEditors.tsx`. So `.dd-popup` is a shared popup surface independent of the Dropdown component. The `dd-*` block is the only `--dropdown-*` component-token consumer (`docs/design-system.md`).
- Select: `u-select*` classes: 55 lines in `style-panel/utilities.css`, 14 in `style-panel/embed-editor.css`, 1 in `electron-renderer/app/base.css`. So Select lives in the `embed-editor.css` coupling zone (first audit section 4). `u-select-chevron-btn` also appears in the first audit's ad-hoc button list.
- Neither depends on the other's class family.

**History / why.** Dropdown is from the import commit `d44acab`. Select arrived in `3355ebf` ("Adds the style panel (moden's, adapted)"). Its header calls it "modeled on the clip-path preset picker" and "reusable across tools", i.e. it descends from `ClipPath.tsx`'s own dropdown (section 3.6) and from moden, not from Dropdown. `3355ebf` also states "New: hovering a dropdown option previews it live on the canvas, and closing the list without picking restores the original value" (that describes Dropdown's `livePreview`; Select's `onPreview` docs credit "Webflow's hover scrub"). No commit message or doc explains why a second component was written instead of extending Dropdown. `docs/adr/0001` and `0008` list `Dropdown.jsx (.dd-popup)` only, and mention no `Select`.

**Deliberate or accidental.** Origin is a port of another app's code (moden) into a repo that already had Dropdown; the file headers give no reason for keeping two. Some differences are features only one has (headings, customInput, row action, listbox roles); some are the same feature spelled twice (`livePreview` default-on versus `onPreview` opt-in; `useSoundHere` gating versus direct sound calls). Not stated whether the sound-gating difference is intended: `test/ui/panel-sound.test.ts` covers Dropdown, `test/ui/sound.test.ts` covers Select.

### 2.2 The two `CodeEditor`s

**Files.** `electron-renderer/ui/CodeEditor.tsx` (205 lines) and `src/style-panel/components/CodeEditor.tsx` (176 lines) plus `CodeEditor.css` (43 lines).

**Consumers.**

- ui: `panels/CodeDock.tsx`, `features/cms/ContentView.tsx`, `ui/Code.tsx`, `ui/CodeWindow.tsx`, `ui/ExprInput.tsx`, `ui/StyleEditor.tsx` (6 files). Of these, `Code`, `ExprInput` and `StyleEditor` import only the **exports `appTheme` and `appHighlight`** and build their own `EditorView`; only `CodeDock` (line 188), `ContentView` (1288) and `CodeWindow` (111) render `<CodeEditor`.
- style-panel: `style-panel/EmbedEditor.tsx`, `style-panel/clip-path/ClipPath.tsx` (2 files).
- Files in `src` that import `@codemirror/*`, `codemirror` or `@uiw/*`: `ui/Code.tsx`, `ui/CodeEditor.tsx`, `ui/ExprInput.tsx`, `ui/StyleEditor.tsx`, `style-panel/components/CodeEditor.tsx` (5 files).

| Aspect | ui | style-panel |
|---|---|---|
| Library | `codemirror` (basicSetup) plus separate `@codemirror/*` | `@uiw/react-codemirror` |
| Languages | css, html, javascript, markdown (GFM plus fenced-block languages) | css only (`CodeEditorLanguage = 'css'`) |
| Props | `value, language, onChange, revealLine` | `id, value, language, readOnly, ariaLabel, className, minHeight, tokenHighlights, onChange, onSelectionChange` |
| Theme | exported `appTheme`, `appHighlight` (reused by three other modules); includes raw literals (`#ffffff`, `rgba(255,255,255,0.03)`) and `--code-search-*` tokens | private `codeEditorTheme`/`codeEditorHighlightStyle`; colours only via `--color-*` vars; sizing in `CodeEditor.css` (`.code-editor .cm-editor`, tokens `--code-editor-bg`, `--code-editor-focus-ring`) |
| Special features | `indentWithTab`, `search`, `revealLine` | `search`, `tokenHighlights` (decorations), `onSelectionChange`, `readOnly` |
| Syntax colours | app highlight | `--color-info` keywords, `--color-success` numbers, `--color-warning` strings, etc. (different mapping) |

**CSS dependencies.** ui: theme is inline in JS; `.cm-*` rules in `styles.css` (first audit counted `.cm-editor` 20 selector lines). style-panel: its own `CodeEditor.css` plus possible `embed-editor_*` wrappers at call sites (not enumerated).

**Both add `@uiw/react-codemirror`**: `git log -S` places its introduction in `3355ebf`, i.e. the port is the only reason that dependency exists.

**History.** ui: `d44acab` origin, 11 commits (last two: `c86d089`, `c07ec50`). style-panel: `3355ebf` origin, 6 commits. The style-panel one grew `tokenHighlights` and `onSelectionChange` for the CSS-code view of the style panel; nothing states why the ui version was not used.

**Deliberate or accidental.** The `tokenHighlights`/`onSelectionChange`/`readOnly` API is used for a CSS-with-highlighted-property view that the ui version cannot express; that difference is a real need. Library and theme divergence (two independent highlight palettes, two syntax-colour mappings, differing raw-literal use) is not explained anywhere.

### 2.3 The two `PropTip`s

**Files.** `electron-renderer/ui/PropTip.tsx` (27 lines) and `src/style-panel/components/PropTip.tsx` (119 lines).

**They are different components, not versions of one.**

- ui `PropTip({text})`: a `HelpCircleIcon` (13px) wrapped in `shortcuts/Tooltip` (`className="u-segmented-popup"`, `placement="right-start"`, `delay={120}`), showing a prop's own doc comment. **1 importer**: `panels/PropField.tsx`. (The first audit's "11" was the basename merge.)
- style-panel exports three things: `PropTip({props,note})` (a two-line tooltip body listing the CSS property names a label writes), `useHoverTip(content)` (500 ms hover timer, dismissal on pointermove-away/pointerdown/keydown/scroll/blur, renders `HoverTooltip`), and `ProvenanceLabel` (the orange "set through another selector" label button). **10 importers**: `BackgroundSection`, `BordersSection`, `EffectsSection`, `EmbedEditor`, `GridControls`, `PositionSection`, `SizeSection`, `TransformSettings`, `TypographySection`, and `components/FieldLabel` (which uses `useHoverTip`).

**Shared CSS.** ui PropTip depends on `.prop-tip-icon` (`styles.css`) and `.u-segmented-popup` (`style-panel/utilities.css`, 21 lines of `u-segmented*`). style-panel depends on `.u-prop-tip`, `.u-prop-tip-note`, `.u-segmented-popup*`, and `embed-editor_size-label`/`embed-editor_prop-orange` (defaults in `ProvenanceLabel`). So the ui component, which `electron-renderer/ui/README.md` says may not import from panels, reaches into a style-panel stylesheet by class name.

**History.** ui PropTip: `c86d089` (rebuilt props panel, 12 Aug), rewritten onto `Tooltip` in `dff1ed3` (#133, 15 Sep), whose message says it was "hand-rolled positioning + timers" before. style-panel PropTip: 5 commits from `3355ebf`/`270cd15`. `#133` migrated the ui one and five style-panel tooltip sites to `Tooltip` and left `HoverTooltip` and `useHoverTip` in place (see 2.4).

**Deliberate or accidental.** Name collision only; the two do different jobs, so the difference in behaviour is deliberate. Whether the shared name is deliberate is not stated.

### 2.4 Tooltips: `shortcuts/Tooltip`, `HoverTooltip`, rail tooltip

The first audit found "three"; the tree has four mechanisms.

| Mechanism | Where | Positioning | Delay / dismissal | Portal | Consumers |
|---|---|---|---|---|---|
| `shortcuts/Tooltip` (221 lines) | `electron-renderer/shortcuts/Tooltip.tsx` | own `getBoundingClientRect` code, `position: fixed`; placements `right-start`, `right`, `left-start`, `left`, `bottom`, `top`; comment says no floating-ui hooks | `delay` number or `{open,close}`; `FloatingDelayGroup` warm-up; focus opens too; `onOpenChange` | yes | 15 non-test files: `App`, `CodeDock`, `FrameworkColorsTab`, `FrameworkPanel`, `PalettePanel`, `PreviewPane`, `ShortcutTooltip`, `DirectionControl`, `DisplayControl`, `EmbedEditor`, `GradientEditor`, `SizeSection`, `FluidBadge`, `PanelRail`, `ui/PropTip` |
| `HoverTooltip` | `style-panel/components/SegmentedControl.tsx` (exported) | fixed, centred over anchor, above else below, arrow `--tip-arrow-left`, `ResizeObserver` re-measure | driven by caller (`useHoverTip` 500 ms, `SegmentedControl` `TOOLTIP_DELAY_MS` 500) | yes | `GridControls`, `SizeSection`, `SpacingBox`, `PropTip`(style-panel), `SegmentedControl` (5 files besides itself) |
| rail tooltip | `.rail-tooltip` CSS; `--rail-tooltip-*` tokens in `tokens/components/shell.css` | absolute, `style={{left,top}}` | hand-rolled | no | `panels/StructurePanel.tsx:370` (`rail-tooltip below`) |
| native `title` | 262 `title=` attributes across `.tsx` | browser | browser | n/a | widespread |

**CSS.** `Tooltip` defaults to `className="s-tooltip"` (15 lines in `styles.css`) and callers override it with `u-segmented-popup` (`utilities.css`) or `fluid-tip`. `HoverTooltip` hardcodes `u-segmented-popup`. So `Tooltip` and `HoverTooltip` render the same popup skin through two different positioning engines.

**History.**

- `8b3c98d` (15 Sep, #161): "Hand-rolled rail-tooltip replaced by ShortcutTooltip throughout" for the left rail. The first audit's `--rail-tooltip-*` observation is now residual: the left rail no longer uses it; `StructurePanel` still does. Its message describes "@floating-ui/react ... with 8px offset, flip, shift, arrow" while the shipped file's header says "no floating-ui React hooks", so `9e68622`/`d663ca3` changed the approach afterwards (not investigated in detail; `@floating-ui/react ^0.27.20` remains in `package.json`, and I did not check whether anything else imports it).
- `dff1ed3` (#133) states its scope: "migrate hand-rolled content tooltips onto Tooltip primitive". It moved five style-panel sites (DisplayControl, DirectionControl, SizeSection overflow and box-sizing, GradientEditor) plus `FluidBadge` and the save indicator. It left `SegmentedControl`'s own `HoverTooltip` and `useHoverTip` untouched.

**Deliberate or accidental.** The migration in #133 was deliberate and incomplete by construction (its message lists what it moved). Why `HoverTooltip` and the `StructurePanel` rail tooltip were not moved is not stated.

### 2.5 The two `PropField` files

- `electron-renderer/panels/PropField.tsx` (1,123 lines): renders one prop of a component instance (bindings, assets, lists, expressions). Extracted from `PropsPanel.jsx` on 22 Sep (`fc248c5`), then converted to TypeScript. 1 importer: `PropsPanel.tsx`.
- `src/style-panel/PropField.tsx` (107 lines): a labeled text field bound to one CSS property on a `ParsedRule`. **0 importers** by the scan (source and tests). Its header claims "Shared by the bespoke section controls". `SizeSection.tsx:104` defines a local `LivePropField` with the same job, the same `draft`/`focused`/`liveTimer` state and comments, but reads through a `read(prop)` function and `displayOf()` instead of a `rule`, and it is the one actually rendered (`SizeSection.tsx:1071`).

**History.** style-panel `PropField` came in `3355ebf`, gained scrub in `9423771` ("Drag numeric fields to change their value", 4 Aug) and a responsive indicator in `d338570`/`878cb1c` (#213, 17 Sep). So it kept receiving edits after it lost its importers, or lost them afterwards; the commits do not say when the last importer went (not bisected).

**Deliberate or accidental.** The name collision is an artefact of extraction and porting. The dead file is an earlier form of `LivePropField`; the copy in `SizeSection` looks like a fork of it (not stated).

### 2.6 `HelpPopover`

`src/style-panel/components/HelpPopover.tsx` (53 lines, plus `HelpPopover.css` 50 lines): "?" `IconButton` opening a `role="dialog"` popover, closes on outside `mousedown` or Escape. **0 importers** in `src`, `test` and `scripts` (only its own CSS import matches). Only `README.md` prose and its CSS mention it. Introduced `3355ebf`; since then touched by lint (`5334f73` marker sweep) and the icon catalog (`ae05bd4`) only. It is dead, and it is the only consumer of `IconButton` (2.7).

The live "?" affordances are `ui/PropTip` (hover, prop docs) and `clip-path_label-help-button` in `ClipPath.tsx` (click, `role="dialog"`, own CSS). Overlap in role, not in code.

### 2.7 Ad-hoc button classes vs `IconButton`

- `IconButton` (45 lines + `IconButton.css` 41): md 34 px, sm 24 px, renders `class="icon-button"`. Its only importer is the dead `HelpPopover`, so it has **no live consumer**. No `.tsx` uses the `icon-button` class directly.
- `<button` occurs 382 times in `.tsx`. Button-like `className`s on those (exact-match on the attribute; multi-class strings are undercounted): `embed-editor_icon-btn` 13, `titlebar-btn` 9, `u-button` 7, `framework-scale-end-btn` 4, then single uses of `vars-add-btn`, `term-scroll-btn`, `section-block-chevron-btn`, `page-switch-btn`, `device-manage-btn`, `bp-manager_icon-btn`, `embed-editor_add-btn`, `embed-editor_disclosure-btn`, `clip-path_*-button` and others.
- `embed-editor_icon-btn` (13) is the most-used icon-button class and sits in the `embed-editor.css` family, not in `IconButton.css`. `IconButton`'s doc-comment ("Use it anywhere an icon needs to act as a button ... so every icon button matches") describes the opposite of the present state.
- Not compared: pixel sizes, hover or focus states across these classes.

History: `IconButton` `3355ebf`, icons touched in `ae05bd4`; no message explains why the section code kept its own `embed-editor_icon-btn` class.

### 2.8 The segmented "display" bar vs `SegmentedControl` / `SegmentPill` / `SegmentedField`

Two live class families produce visually similar segmented bars:

| | Family A: `u-segmented-*` | Family B: `embed-editor_display*` |
|---|---|---|
| Component | `SegmentedControl` (`role="radiogroup"`, sliding indicator, option `tooltip`, `widthMode`, `disabled`) | hand-written markup per control + `SegmentPill` (pill positioned by `MutationObserver` reading `.embed-editor_display-seg.is-selected`) |
| Files | 12 importers: `BackgroundSection`, `BordersSection`, `EffectsSection`, `EmbedEditor`, `GridControls`, `GridSettings`, `LayoutSection`, `SizeSection`, `SpacingBox`, `TransformSettings`, `TypographySection`, `ClipPath` (+ `PropTip` for `HoverTooltip`) | `DisplayControl`, `DirectionControl`, `PositionSection`, `SizeSection`, `FlexChildSection`, `TypographySection`, `BordersSection`, `SegmentedField` (8 files render `<SegmentPill`; same 8 contain the `display-seg` class) |
| CSS | `utilities.css` 21 `u-segmented*` lines | `embed-editor.css` 27 `embed-editor_display*` lines (72 uses of `embed-editor_display` classes in `.tsx`) |
| ARIA | `radiogroup` / `role="radio"` | `SegmentedField` menu items `role="menuitemradio"`; the bars themselves not checked |

`SegmentPill`'s header states its design: "Eight controls in this panel are the same bar ... sharing the `embed-editor_display` track and `embed-editor_display-seg` buttons ... So this reads the selection off the class they all already set, instead of asking eight components to compute an index. The shared class IS the contract between them." That is a deliberate, documented choice to couple through CSS classes. `SegmentedField`'s header says it "mirrors DisplayControl's bar/menu/custom pattern (and reuses its CSS)". `SizeSection`, `TypographySection` and `BordersSection` use both families.

History: `SegmentedControl` `3355ebf`; `SegmentPill` created in `d53776a` (19 Aug) with the eight-controls comment; `SegmentedField` `3355ebf` (1 importer: `EffectsSection`). Why A and B coexist beyond the file comments is not stated. The two indicator implementations differ: A measures the active button and animates; B measures via `offsetLeft` and observers (its comment notes CSS `zoom` correctness).

**CSS coupling.** Everything in family B, plus `Select`'s `u-select` block and `PropField` defaults `embed-editor_size-label`/`-input`, means `embed-editor.css` (4,606 lines, three importing modules) is a dependency of controls that are not the embed editor.

### 2.9 The two popover-positioning helpers

| | `popupBox` in `ui/Dropdown.tsx` | `lib/panel-box.ts` (`panelBox`, `panelBounds`, `panelSpan`) |
|---|---|---|
| Frame of reference | the window (`winH`, trigger rect) | the style-panel box (`.app_body` else `.embed-editor_root`), CSS vars `--style-panel-left`/`-width` as fallback |
| Output | `top`/`bottom` + `maxHeight` (flip up when it does not fit) | clamp bounds and left/width span |
| Importers | `Dropdown` itself (exported constants `POPUP_GAP`) | `EmbedEditor`, `GridSettings`, `LayerPopover`, `TypographySection`, `VariableConnect`, `components/FieldLabel`, `components/Select` |

`panel-box.ts`' own header states the reason it exists: popovers were "written against moden, where `.app_body` is both the visible panel and the scroll container, and this app has neither ... Falling back to `document.documentElement` there was the bug: the menus were clamped to the WINDOW". Created in `3355ebf`, revised in `840b5bd` ("style-panel fixes"). So the two helpers answer different questions (flip vertically in the window versus stay horizontally inside a panel that clips overflow-x); a popup in the style panel needs the second and a popup in the app shell needs the first. Nothing shows any component using both.

There are further placement implementations: `HoverTooltip.place`, `Tooltip`'s own placement, `ColorPicker` (`pos`), `LayerPopover`, `BreakpointManagerPopover`, `EasingEditor`, `MoreMenu`, `VariablesView`, `ClipPath`. Sixteen `.tsx` files call `createPortal`; positioning in them was not diffed.

## 3. Dead-code candidates, verified with the importer scan

| Candidate | Result | Evidence |
|---|---|---|
| `style-panel/PropField.tsx` | **Dead.** 0 importers in `src`, `test`, `scripts` | scan; superseded by `SizeSection` `LivePropField` (2.5) |
| `style-panel/components/HelpPopover.tsx` (+ `.css`) | **Dead.** 0 importers | scan (2.6) |
| `style-panel/components/IconButton.tsx` (+ `.css`) | **Dead transitively.** Sole importer is `HelpPopover` | scan (2.7) |
| `ui/PageSwitcher.tsx` | **Live.** Imported and rendered by `App.tsx` (`import` line 42, `<PageSwitcher` line 4320) | first audit's zero was the double-quote miss |
| `ui/DynamicPicker.tsx` | **Live.** `App.tsx` line 43, `<DynamicPicker` line 4379; also `test/dropdown.test.ts` | same |
| `ui/CodeWindow.tsx` | **Live.** `App.tsx` line 41, `<CodeWindow` line 5347 | same |
| `panels/Property{Editor,List,Grip,Type,TypeIcon,Default,PanelContent}.tsx` | **Live** as a chain: `PropertyGrip`/`PropertyType`/`PropertyDefault` -> `PropertyList`/`PropertyEditor` -> `PropertyPanelContent` -> `ComponentPropertiesPanel` -> `SettingsPane` -> `App.tsx` (also `test/panels/component-properties-panel.test.tsx`, `test/settings-pane.test.tsx`). Each has 1-2 direct importers. | scan; first audit's "0 each" counted direct importers by a pattern that cannot see the chain root |
| `ui/PanelRail`, `ui/InsertSearch` | **Live.** `App.tsx` lines 40, 48 (and 65 for `InsertSearch`) | scan |
| `src/style-panel/tokens.css` (0 bytes) | unchanged from first audit (no importer) | first audit |

Limits: the scan is static-text based. A component referenced only via a string, a `lazy(() => import(variable))` or a build-tool alias would be missed; none was seen. Whether the JSX-rendered `PageSwitcher`/`DynamicPicker`/`CodeWindow` are behind a feature gate was not checked (rendered at `App.tsx` lines above; conditions not read).

## 4. Overlaps the first audit did not look for

Counts are from `grep` on `.tsx` and are indicative.

### 4.1 Modals and dialogs

- `role="dialog"`/`alertdialog` occurs in 26 places. Two visual families:
  - App-level `.modal` (`styles.css` `.modal-overlay`, `.modal`, `.modal-header/-body/-footer`, around lines 4853-4890): `ConfirmDialog` (`alertdialog`), `StarterWizard`, `PalettePanel`, `CmsView`, `SwitchBranchModal`, `NewProjectWizard`, `PublishModal`, `PagesPanel`, `MergeConflictModal` (9 sites use `className="modal ..."` with `aria-modal="true"`).
  - Style-panel modals with their own classes and `u-surface-*` skins: `embed-editor_clip-modal`, `embed-editor_bg-modal`, `embed-editor_pos-modal`, `embed-editor_grid-modal` (`EffectsSection`, `SizeSection`, `BackgroundSection`, `GridSettings`), plus `GridSettings`/`EasingEditor`/`LayerPopover`/`EmbedEditor` dialogs (18 `embed-editor_*modal*` selector lines in `embed-editor.css`).
- Also `ui/CodeWindow` (floating, `role="dialog"`), `ui/InsertSearch` (`insert-palette`), `panels/ShortcutsPanel`, `features/style-panel/BreakpointManagerPopover` and non-modal popovers marked `role="dialog"` (`HelpPopover`, `TypographySection` more-popover, `VariableConnect` varpicker, `ClipPath` menus).
- `ADR-0008` ("modal query = role plus aria-modal") and `ADR-0001` (Escape precedence by role) document how these are recognised by the keyboard layer; nothing in `docs/` compares their visuals. `ADR-0008` lists Dropdown popup `menu` as "stays outside modal set".

### 4.2 Text inputs and textareas

- 156 `<input` and 8 `<textarea` elements. Named wrappers: `style-panel/components/LiveInput` (3 importers), `DragSlider` (3), `ui/ExprInput` (6), `BindInput`, `ClassInput`, `LinkField`, `AutoTextarea` (4), `AssetField`, plus the style-panel `PropField`/`LivePropField` (2.5). Raw `<textarea>` outside `AutoTextarea`: `ContentView`, `CmsView`, `propNodeEditors`, `GridSettings`, `VariableConnect`, `EmbedEditor` and others (10 files include either a textarea or `AutoTextarea`).
- `docs/design-system.md` has a global `input, select, textarea` reset and `--size-input`, so raw inputs share a base skin.
- Two independent "draft / focused / debounced live write / commit on blur" implementations exist: `LiveInput` and the `LivePropField`/dead `PropField` code (the latter with scrub). Not diffed line by line.

### 4.3 Toggles and checkboxes

- 14 `type="checkbox"` inputs across 10 files (`ConfirmDialog`, `FileBrowser` x2, `FrameworkColorsTab`, `PalettePanel`, `PublishModal`, `NewProjectWizard` x3, `PropertyEditor`, `EmbedEditor`, `GradientEditor`, `GridSettings` x2), 1 `role="switch"`, and class-only toggles: `check-row` (5), `cms-toggle-label`/`cms-toggle-knob`, `settings-mode-toggle`, `section-block-toggle`, `git-pick-toggle`. No shared toggle or checkbox component; each is styled by its own class or `check-row`.

### 4.4 Tabs

- `role="tablist"` in `FrameworkPanel` (`framework-tabs`) and `FrameworkScaleEditor` (`framework-scale-mode`); `SettingsPane` has `settings-mode-toggle`; `role="tab"` appears only once. Segmented bars (2.8) are also used as tab-like switchers. No shared tab component.

### 4.5 List rows

- Row-like classes with no shared component: `list-item` (28 `styles.css` selector lines; used in `StructurePanel`, `HistoryPanel`, `PagesPanel`, `MergeConflictModal`, `GitChip`, `ListField`), `vars-row` (5), `s-tooltip-row` (5), `prop-expr-row` (4), `dropdown-row` (3), `palette-item`, `insert-search-row`, `shortcuts-row`, `instances-row`, `framework-scale-*-row`, `embed-editor_varpicker-item`. Not compared for shared behaviour (selection, hover, drag reorder). One shared behaviour hook exists: `ui/useListReorder.ts`.

### 4.6 Popovers and menus, dismissal

- Dismissal helpers `ui/useDismiss.ts` (users: `MoreMenu`, `PalettePanel`, `VariablesView`, `GitChip`) and `ui/usePopupOpen.ts` (`StylePanel`) exist, alongside `ui/iframeDismissBridge.ts`. Elsewhere: 62 `'mousedown'` and 49 `addEventListener('keydown'` sites in `.tsx`, which include hand-rolled outside-click and Escape handlers (e.g. `HelpPopover`, `HoverTooltip`/`useHoverTip`). Whether each is a dismissal duplicate was not checked.
- `ui/MoreMenu` (menu popover), `Dropdown`, `Select`, `ClassInput` (`dd-popup class-suggest`), `propBindings`/`RichContent`/`propNodeEditors` (`dd-popup bind-menu`) and `ClipPath`'s menus are separate menu implementations; only the `dd-popup` class is shared (2.1).

### 4.7 Icons

- `electron-renderer/icons/` has a barrel `index.ts` (311 `export` lines), `wrapIcon.tsx`, folders `ui`, `elements`, `brand`, and a README. The catalog pipeline arrived in `ae05bd4` (#186/#192), whose message says "the existing inline catalog is untouched" at that point.
- Inline `<svg` remains in `style-panel/clip-path/ClipPath.tsx` (3), `EasingEditor` (2), `SpacingBox` (1), `EffectsSection` (1). Hard-coded icon colours in `InsertSearch`/`propNodeEditors` are in the first audit.

## 5. Load-bearing versus accidental (evidence only)

Differences with a stated reason or a functional need that exists only on one side:

- `panel-box` versus `popupBox`: `panel-box.ts` documents a bug that motivated it (window-clamped menus clipped by the panel's `overflow-x`).
- `SegmentPill`: header explains why it reads the shared class instead of taking props.
- style-panel `PropTip` (`useHoverTip`, `ProvenanceLabel`) has no ui counterpart; ui `PropTip` has no style-panel counterpart.
- `Select`-only options (`heading`, `indent`, `customInput`, `action`, `variant`, `triggerLabel`) are each used by at least one caller.
- style-panel `CodeEditor` `tokenHighlights`/`onSelectionChange`/`readOnly` are used by the CSS-code view and `ClipPath`.
- `#133` explicitly scoped its tooltip migration.

Differences with no stated reason and an origin in the moden port (`3355ebf`) or in separate authorship:

- `Dropdown` and `Select` are two copies of the custom-select job with opposite `livePreview`/`onPreview` defaults and different sound wiring.
- Two CodeMirror integrations with different highlight palettes and libraries.
- Same file names for different components (`PropTip`, `PropField`, `CodeEditor` in two folders).
- `HoverTooltip` and `useHoverTip` versus `Tooltip`, left over after a migration whose scope excluded them.
- `IconButton` and `HelpPopover` were ported in and never picked up; ad-hoc button classes cover the same ground.
- The `embed-editor_*` family carries controls that are not the embed editor.
- A native `<select>` still appears 4 times in `ContentView`.

## Limitations

- Deliberate-versus-accidental is inferred from comments and commit bodies only; there are no ADRs or issues (none searched beyond commit text) for these pairs. History is dominated by a few large commits, so "why" is often unrecoverable.
- Importer scan is static; it does not run the TypeScript compiler, so a component reached only through re-exports under a different name (none found) or a computed specifier would be missed. The `electron-renderer/ui/README.md` sentence that `ui` must not import from `panels` was not audited against `ui/PropTip`'s use of style-panel CSS.
- CSS class counts are line-based (`grep -c`) and include comments; they show coupling, not exact selector counts. CSS for ad-hoc button classes, list rows and modals was not diffed for visual equivalence.
- Runtime behaviour (keyboard, focus, screen-reader output) was not exercised. The behaviour tables come from reading source; `ContentView`/`CodeDock`/`CodeWindow` use of the ui `CodeEditor` component versus only its theme exports was inferred from the import lines.
- Section 4 is a survey (counts and class names), not a diff.
