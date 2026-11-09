# Phase F: widget inventory

Research for [#748](https://github.com/apexshift/atom-crafter/issues/748) (F0), part of spec [#690](https://github.com/apexshift/atom-crafter/issues/690).  
Branch: `refactor/f-widgets`  
Audited commit: `999a43c` (`origin/main` at branch creation), **9 Nov 2026**.

This replaces [`widget-duplicates.md`](widget-duplicates.md) (audited at `bf977bc`, 2 Oct 2026) as the map for F1–F5. That note's Dropdown/Select, dual CodeEditor, dual PropTip, HoverTooltip, dead `style-panel/PropField`/HelpPopover/IconButton and SegmentPill rows are **stale**: those files no longer exist (the live `panels/PropField.tsx` remains). Do not copy them.

Findings plus a verdict per row (merge / load-bearing split / keep / new spec), because the spec asks F0 to classify. Docs only. No widget code changed in this slice.

## Method

- **Importers are by resolved path, not basename.** A throwaway Node scan (not committed, ~60 lines) walks every `.ts/.tsx/.js/.jsx/.mjs/.css` under `src/`, `electron/`, `shared/`, `test/` and `scripts/`. It matches relative specifiers after `from`, `import`, `import(`, `require(`, CSS `@import` and `vi.mock(`, resolves each against the importing file (trying the bare path, `.js→.ts/.tsx`, `.ts`, `.tsx`, `.css`, `index.ts(x)`), and records the importer under the **resolved file**.
- Counts split three ways: **prod** (`src/`, `electron/`, `shared/`, excluding `*.examples.tsx`), **examples** (`*.examples.tsx`, the catalogue), **test** (`test/`, `scripts/`). The file itself is not counted.
- Package importers: `grep -E "(from|import|require)\s*\(?\s*['\"]<pkg>(/…)?['\"]"` over `src`, `electron`, `shared` and both Vite configs.
- Behaviour claims come from reading source at the audited commit. Runtime was not exercised.

## 1. Spec-time claims, checked

| Claim (spec #690) | Verdict | Evidence |
|---|---|---|
| One Select | **Confirmed** | Only `src/ui/Select.tsx` (709 lines). No `Dropdown.tsx`, no `style-panel/components/Select.tsx` in `git ls-files`. 22 prod importers across `panels/`, `ui/`, `style-panel/` and `property-editor/` (table 2). |
| One SegmentedControl, in the style-panel folder but used by IDE | **Confirmed** | `src/style-panel/components/SegmentedControl.tsx` (350 lines) is the only implementation file. Its CSS already lives at `src/ui/SegmentedControl.css`. `src/ide/ModeToggle.tsx` imports it: 1 IDE importer + 15 style-panel importers. But see §4: four style-panel controls hand-roll its field pattern. |
| ShortcutTooltip wraps Tooltip | **Confirmed** | `src/shortcuts/ShortcutTooltip.tsx` imports `ui/Tooltip`, takes open/close delay from `tooltipTimings` and `TOOLTIP_STAGE2_DELAY` for the description stage. |
| ClipPath has a private preset listbox | **Confirmed** | `src/style-panel/clip-path/ClipPath.tsx:4110–4170`: own trigger (`aria-haspopup="listbox"`), `role="listbox"` + `aria-activedescendant`, `role="option"` rows with `PresetIcon`. Hand-written keys at `:3053`/`:3093`: Arrow Up/Down, Home/End, Enter/Space, Escape, type-ahead (own timer at `:3039`). It does not import `ui/Select`. Hover only moves the highlight (`onMouseEnter → setActivePresetIndex`), so **there is no canvas preview-on-hover to keep**. No sound calls. |
| Code, CodeEditor, StyleEditor, ExprInput each build an editor view but share one theme | **Confirmed** | Exactly four `new EditorView(` sites: `ui/Code.tsx:103`, `ui/CodeEditor.tsx:252`, `ui/ExprInput.tsx:313`, `ui/StyleEditor.tsx:172`. One `EditorView.theme` (`appTheme`, `CodeEditor.tsx:23`) and one `HighlightStyle.define` (`appHighlight`, `:81–82`). Code, ExprInput and StyleEditor import both from `./CodeEditor.jsx`. No other file imports `@codemirror/*`, `codemirror` or `@uiw/*`. `@uiw/react-codemirror` is gone from `package.json`. |
| `gsap` has no production importer | **Confirmed** | `package.json:52` `"gsap": "^3.15.0"`. Zero `import`/`require` of `gsap` anywhere. The only source mention is `src/prototypes/animations/model.js:56,60`: **strings** of generated code, not imports. That prototype is disconnected: `AnimationsPrototype.jsx` and `boundary.ts` have 0 importers and no HTML entry. |

## 2. Inventory (importer counts by resolved path)

| Widget (resolved path) | Lines | Prod | Ex. | Test | Domains | Verdict | Ticket |
|---|---:|---:|---:|---:|---|---|---|
| `src/ui/Select.tsx` | 709 | 22 | 1 | 3 | panels, ui, style-panel, property-editor | **Done, single.** Do not reopen. Extend only if F4 finds a gap. | — |
| `src/style-panel/components/SegmentedControl.tsx` | 350 | 16 | 1 | 1 | style-panel (15), ide (1: `ModeToggle`) | **Move** to generic UI: two domains. | [F1 #750](https://github.com/apexshift/atom-crafter/issues/750) |
| ↳ hand-rolled segmented fields (§4) | — | — | — | — | style-panel | 3 **merge** into the field variant, 2 **load-bearing split** | F1 #750 |
| `src/ui/Tooltip.tsx` | 279 | 21 | 1 | 2 | ide, panels, shell, shortcuts, style-panel, ui | **Single hover engine.** Delay values leak (§3). | [F2 #751](https://github.com/apexshift/atom-crafter/issues/751) |
| `src/shortcuts/ShortcutTooltip.tsx` | 87 | 11 | 0 | 1 | ide, panels, shell, ui | **Keep as wrapper** (command-id → keys). | — |
| `src/shortcuts/tooltipTimings.ts` | 9 | 6 | 0 | 2 | panels, shell, shortcuts, ui | The timing source. Tooltip itself does not import it (§3). | F2 #751 |
| `src/style-panel/components/PropertyLabelTip.tsx` | — | 9 | 0 | 0 | style-panel | Tooltip **content** + `ProvenanceLabel`; already uses Tooltip. Not a duplicate. | — |
| `src/style-panel/components/FieldLabel.tsx` | — | 10 | 0 | 0 | style-panel | Uses Tooltip (default delay). Not a duplicate. | — |
| `src/ui/PropDocHint.tsx` | — | 3 | 1 | 0 | panels | "?" + Tooltip. Literal `delay={120}` (§3). It is the natural home for ClipPath's CSS help tip. | F2 #751 |
| `src/ui/CodeEditor.tsx` (full surface + `appTheme`/`appHighlight`) | 377 | 8 | 1 | 0 | panels, style-panel, ui | **Keep:** full CodeMirror surface (`<CodeEditor` in CodeDock, ContentView, CodeWindow, StyleCard, ClipPath). Theme already single. | [F3 #752](https://github.com/apexshift/atom-crafter/issues/752) |
| `src/ui/Code.tsx` | 129 | 1 | 1 | 0 | panels (`MergeConflictModal`) | **Load-bearing split:** tiny read-only highlighted field. | F3 #752 (document only) |
| `src/ui/ExprInput.tsx` | 383 | 6 | 1 | 1 | panels | **Load-bearing split:** composes JS + autocomplete extensions on the shared theme. | F3 #752 (document only) |
| `src/ui/StyleEditor.tsx` | 219 | 2 | 1 | 1 | panels | **Load-bearing split:** composes a CSS stream language on the shared theme. | F3 #752 (document only) |
| `src/ide/MonacoEditor.tsx` (Monaco) | 207 | — | — | — | ide | **Keep (deliberate):** Monaco for IDE mode; markers are the Problems source (ADR-0014). CodeMirror stays for inline/CSS/expression/markdown. Two engines is an accepted cost. | — |
| ClipPath preset listbox (in `ClipPath.tsx`) | ~60 + handlers | — | — | — | style-panel | **Merge** into Select (§5). | [F4 #753](https://github.com/apexshift/atom-crafter/issues/753) |
| `src/ui/PopupSurface.tsx` | — | 6 | 1 | 1 | panels, ui | Shared popup skin (formerly `dd-popup`). Not a duplicate. | — |
| `src/ui/MoreMenu.tsx` | — | 4 | 1 | 0 | panels | Menu popover. See §6 for other menus. | — |
| `src/ui/Button.tsx` | — | 13 | 1 | 1 | shell, style-panel, ui | Single button primitive (old `IconButton` row is gone). | — |
| `src/style-panel/lib/panel-box.ts` vs `popupBox` (now in `ui/Select.tsx`) | — | 8 / 3 | — | — | style-panel / ui, panels | **Load-bearing split:** clamp inside the style panel vs flip in the window (header of `panel-box.ts`). Unchanged from the old note. | — |

Markdown pages in the code view use `CodeEditor` with `language="markdown"` (`ContentView.tsx:1426`), so there is no third markdown engine.

## 3. Tooltip leftovers (work list for F2)

No hover-tip component bypasses `Tooltip` except the ClipPath CSS tip. `HoverTooltip`, `useHoverTip`, both `PropTip`s and the `.rail-tooltip` site are gone. Property-label tips (`PropertyLabelTip`/`ProvenanceLabel`), field labels (`FieldLabel`) and prop-doc hints (`PropDocHint`) all render through `ui/Tooltip`. What remains is **timing** leaking out of `tooltipTimings`, plus one CSS tip:

| # | Site | What bypasses | Verdict |
|---|---|---|---|
| T1 | `src/ui/Tooltip.tsx` (defaults: `delay ?? 500`, close `200`) | Tooltip's own default delays are literals. It does not import `tooltipTimings`, so every caller without `delay` (13 prod files: `FieldLabel`, `PropertyLabelTip`, `SegmentedControl`, `SizeSection`, `SpacingBox`, `GridControls`, `TransformSettings`, `IdeFileTree`, `StructurePanel`, `FrameworkPanel`, `FrameworkColorsTab`, `PalettePanel`, `PreviewPane`) runs on an unnamed 500/200. | **Merge:** name the content-tip default in `tooltipTimings` and have Tooltip read it. |
| T2 | `src/ui/PropDocHint.tsx:16` `delay={120}` | literal | **Merge:** use a named constant. |
| T3 | `src/style-panel/GradientEditor.tsx:51` `delay={500}` | literal (same value as the default) | **Merge:** drop it or use the constant. |
| T4 | `src/ui/FluidBadge.tsx:62`, `src/style-panel/SaveIndicator.tsx:32` `delay={0}` | literal instant open | **Merge:** a named "instant / status" constant, or justify inline. No comment states why it is 0. |
| T5 | `src/style-panel/clip-path/ClipPath.tsx:4200–4209` `clip-path_label-help-tip` (+ `clip-path.css:428–451`) | **Pure-CSS** `:hover`/`:focus-visible` tip: no delay, no warm-up, no portal, own skin | **Merge:** replace with `PropDocHint` (same "?" + text job). Coordinate with F4, which edits the same file. |
| T6 | `src/panels/PalettePanel.tsx:207–218` component preview | own 450 ms hover timer and own side-flip placement | **Load-bearing split:** a hover *card* that renders a live component preview, not a text tip. Out of F2. |
| T7 | `src/ui/CoachMark.tsx` | header says it copies Tooltip's placement algorithm | **Load-bearing split:** tour callout, not hover; no delay. |
| T8 | `src/dep-graph/DepGraph.tsx:271` `dg-tooltip` | fixed `role="status"` readout | **Load-bearing split:** dev-only page (`dep-graph.html`), not an anchored tip. |
| T9 | Native `title=` (284 in `.tsx`, e.g. `ClassPicker.tsx:74`) | browser tooltip | **New spec** if wanted. Not a Tooltip reimplementation, so not F2. |

`FloatingDelayGroup` warm-up is already consistent: all five production groups (`Rail`, `EditorTitlebar`, `CodeDock`, `PalettePanel`, `PreviewPane`) pass `TOOLTIP_OPEN_DELAY`/`TOOLTIP_CLOSE_DELAY`/`TOOLTIP_WARMUP_MS`. Only `Tooltip.examples.tsx` uses literals (600/200/400), which is acceptable for a catalogue demo.

## 4. Segmented-control cousins (input to F1)

SegmentedControl already has `variant="field"` (bar + chevron menu + "Custom" free-value input, `important`, `onCommit`/`onLiveCommit`/`onClear`). Ten call sites use it. Five style-panel controls rebuild the same pattern by hand on the shared `u-segmented-*` CSS, each with its own `MenuItem`, indicator measurement (`ResizeObserver`) and chevron menu:

| Control | Location | Extra beyond the field variant | Verdict |
|---|---|---|---|
| `SegBar` | `TypographySection.tsx:491` (with a local `MenuItem` at `:480`) | icon segments. Its props (`segs, current, ariaLabel, prop, busy, onCommit, onLiveCommit, onClear`) mirror `FieldVariantProps` one-for-one. | **Merge** into the field variant (icons are already `label: ReactNode`). |
| `StyleControl` (border style) | `BordersSection.tsx:321` | side-aware `write`/`clear`, which a caller can adapt into `onCommit`/`onClear` | **Merge** into the field variant. |
| `GridContentControl` | `GridControls.tsx:307` | wraps a plain `SegmentedControl` and adds its own chevron menu + input | **Merge** into the field variant. |
| `GridDirectionControl` | `GridControls.tsx:218` | adds a "dense" toggle `Button` beside the bar and builds `grid-auto-flow` from two inputs | **Load-bearing split:** may compose the field variant, but the dense toggle stays local. |
| `SizingControl` (flex) | `FlexChildSection.tsx:225` | a "…" segment that reveals Grow/Shrink/Basis longhand inputs as well as the custom menu | **Load-bearing split.** |

These are style-only, so they stay in the style panel. The three merges belong to [F1 #750](https://github.com/apexshift/atom-crafter/issues/750) ("add missing props from any leftover cousin"). If F1 is kept to the move, open a sibling ticket under #690. Do not defer them to a Phase G.

## 5. ClipPath preset picker vs Select (input to F4)

| Behaviour | ClipPath private listbox | `ui/Select` | Gap? |
|---|---|---|---|
| Option icon | `PresetIcon` per row and in the trigger | `icon`, `triggerIcon` on options | none |
| Keys | Arrows, Home/End, Enter/Space, Escape, type-ahead | Arrows, Home/End, Enter/Space, Escape, Tab, type-ahead | none |
| ARIA | `listbox`/`option`/`aria-activedescendant` | same | none |
| Hover preview | none (highlight only) | `onPreview` opt-in | none: do not add preview to keep parity |
| Sound | none | gated through `soundScope` (`test/panel-sound.test.ts`, `test/sound.test.ts`) | ClipPath gains sound by switching (intended: spec #690 user story 17) |
| Positioning | in-flow CSS | `panel-box` clamp | none |

Expectation: F4 switches to Select **without extending it**. Every behaviour the private listbox has, Select already has. If F4 finds a gap anyway, extend Select with a test and an example, as the spec says.

## 6. Other overlaps found (not Phase F work)

Per the spec, leftover rows become **load-bearing splits** or a **new spec**, never Phase G.

| Overlap | Sites | Verdict |
|---|---|---|
| Combobox suggestion lists (input + `role="listbox"`) | `SelectorPicker.tsx:268` and `QueryForms.tsx:131` (both `embed-editor_selector-suggest`), `DeclarationRows.tsx:231` (`embed-editor_propsuggest`) | **New spec** (shared combobox). Not a Select job: free text plus suggestions. |
| Selection lists (`role="listbox"`) | `ContentView.tsx:1182`, `WpCollectionView.tsx:140` (both `cms-item-list`), `PropertyList.tsx:64` | **Load-bearing split:** persistent lists, not dropdowns. |
| Context / action menus (`role="menu"`) not using `MoreMenu` | `StructurePanel.tsx:503` (`ctx-menu`), `IdeFileTree.tsx:301`, `FieldLabel.tsx:169`, ClipPath label menu (`:4096`) | **New spec** (shared Menu, for "Escape closes every menu the same way" beyond listboxes). |
| Native `<select>` | `ContentView.tsx` ×4, `WpFieldsTab.tsx` ×3 | **New spec** (or fold into a later Select adoption pass). The old note counted 4; WP added 3. |
| Tab strips (`role="tablist"`) | `Rail`, `FrameworkPanel`, `FrameworkScaleEditor`, `IdeShell`, `IdeTabStrip`, `WpCollectionView`, `RegistryBrowser` | **New spec** if a Tabs primitive is wanted. Unchanged in kind from the old note. |

## 7. Dependencies with zero production importers (input to F5)

| Package | Importers | Note |
|---|---|---|
| `gsap` | 0 | Strings in a disconnected prototype only (§1). **Remove.** |
| `@floating-ui/react` | 0 | `Tooltip.tsx:3` says "no floating-ui React hooks"; `test/shortcut-tooltip.test.tsx:280` comment is stale. **Remove candidate.** |
| `@lezer/html` | 0 direct | May be a pinned peer of `@codemirror/lang-html`. Check the lockfile before removing. |
| `postcss-value-parser` | 0 in prod, 1 in `scripts/tokens-docs.mjs` | Build-script only. **Move to `devDependencies`**, do not delete. |

## Limitations

- The scan is static text. Computed specifiers, string-keyed lazy loads and alias paths would be missed; none was seen (no `paths` alias in the tsconfigs).
- The "Domains" column groups by top-level `src/` folder.
- §4 and §5 come from reading source. Pixel parity and keyboard behaviour were not run.
- Line numbers are at `999a43c` and will drift as F1–F5 land.
