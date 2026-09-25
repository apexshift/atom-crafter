# UI component audit: inventory, duplicates, token violations, CSS placement

Research for #320 (parent map #319). Findings only; no decisions or recommendations.

Method: static reading and `grep` counts over the tree at commit `bf977bc` (branch `research/ui-audit`). Primary sources are the repo files cited inline. Counts are line-based (`grep -c`), so a line with two hits counts once; "importers" are distinct files with an `import ... from '.../<Name>'` of that module (a module imported through a barrel or dynamically would be missed). Counts were taken by ad-hoc shell, not by a committed script, so they are reproducible in principle but approximate.

## 1. Inventory of reusable primitives and composite controls

There are two component homes with no cross-reference between them: `src/ui/` (generic building blocks; `src/ui/README.md` says nothing in it may import from `src/panels` or `App.tsx`) and `src/style-panel/components/` (style-panel-specific primitives). A third set of shared controls sits loose in `src/panels/` and `src/style-panel/`.

Importer counts (distinct files importing the module, excluding itself):

### `src/style-panel/components/`

| Component | Importers | Notes |
|---|---|---|
| SegmentedControl | 13 | exports `HoverTooltip`, also used by PropTip |
| FieldLabel | 11 | |
| PropTip (style-panel) | 11 | |
| Select | 10 | |
| SegmentPill | 8 | |
| CodeEditor (style-panel) | 8 | CSS-only CodeMirror wrapper |
| ColorSwatch | 7 | |
| LiveInput | 3 | |
| DragSlider | 3 | |
| PositionGrid | 2 | |
| ClassPicker | 2 | |
| IconButton | 1 | has own CSS |
| ColorPicker | 1 | |
| HelpPopover | 0 | has own CSS; only `HelpPopover.tsx` itself matches a grep for the name among `.tsx` imports |
| useScrub (hook) | not counted | |

### `src/ui/`

| Component | Importers |
|---|---|
| PropTip (ui) | 11 |
| Dropdown | 9 |
| CodeEditor (ui) | 8 |
| ExprInput | 6 |
| AssetThumb | 5 |
| AssetField | 5 |
| MoreMenu | 4 |
| AutoTextarea | 4 |
| soundScope | 3 |
| DataPicker | 3 |
| ConfirmDialog | 3 |
| StyleEditor, LinkField, FileStatus, FileBrowser, CustomValueEditor, BranchActions | 2 each |
| WelcomeBackground, SectionBlock, RichContent, FluidBadge, Code, ClassInput, BindInput | 1 each |
| PanelRail, PageSwitcher, InsertSearch, DynamicPicker, CodeWindow | 0 by the pattern, but `App.tsx` imports PanelRail (line 40) and InsertSearch (line 48) with double-quoted specifiers the pattern missed; PageSwitcher, DynamicPicker, CodeWindow not re-checked |

`src/ui/README.md` itself says PanelRail, PageSwitcher, WelcomeBackground, BranchActions and FileStatus are "specific bits of chrome", not generic.

### Loose shared controls outside both folders

| File | Importers | Notes |
|---|---|---|
| `src/panels/PropField.tsx` (42 KB) | 1 (`PropsPanel.tsx`) | exports `PropField`, `assetImportOf`, `FieldSpec` |
| `src/panels/ListField.tsx` | 1 (imported by panels/PropField.tsx) | |
| `src/style-panel/PropField.tsx` (3.6 KB) | 0 (a grep for `PropField` across `src/**/*.tsx` finds no importer; `SizeSection.tsx` line 104 defines its own local `LivePropField` instead) | |
| `src/style-panel/SegmentedField.tsx` | 1 | |
| `src/style-panel/ProvenanceList.tsx` | 8 | |
| `src/panels/Property{Editor,List,Grip,Type,TypeIcon,Default,PanelContent}.tsx` | 0 each by pattern | component-props panel pieces |

The `src/panels/README.md`, `src/ui/README.md`, `src/style-panel/README.md` describe components in prose. There is no machine-readable component list anywhere (no registry, no story files, no `import.meta.glob` catalogue). `docs/design-system.md` "Component layer" lists component *token* groups by component name (PanelRail, Dropdown, ConfirmDialog, ...), which is a different set from the folders above.

Sections (not primitives, not counted above): `style-panel/*Section.tsx` (Background, Borders, Effects, Layout, Position, Size, Spacing, Typography, FlexChild), plus `EmbedEditor.tsx` (224 KB) and `GridSettings.tsx`, `SpacingBox.tsx`, `VariableConnect.tsx` (large bespoke composites).

## 2. Near-duplicates and re-implementations

Same-named or same-role modules found:

| Pair | Evidence |
|---|---|
| `PropField` in `src/panels/` vs `src/style-panel/` | Different components under one name. panels: 42 KB, renders props of a component instance (imports Dropdown, AutoTextarea, PropTip, ClassInput, ListField, StyleEditor, ExprInput, AssetField, LinkField, bindings). style-panel: 3.6 KB, a labeled text field bound to one CSS property on a `ParsedRule` (imports FieldLabel, useScrub, `lib/prop-read`). Shared name, no shared code, different props. |
| `PropTip` in `src/ui/` vs `src/style-panel/components/` | Both 11 importers. ui: 27 lines, "?" showing a prop's doc comment via `shortcuts/Tooltip`. style-panel: 119 lines, hover tooltip naming which CSS property a label writes, via `HoverTooltip` from `SegmentedControl`. Same name, different behaviour. |
| `CodeEditor` in `src/ui/` vs `src/style-panel/components/` | Both wrap CodeMirror with their own highlight style. ui: 8.9 KB, multi-language (css/html/js/markdown), imports `codemirror` basicSetup. style-panel: 5.7 KB, css only, `@uiw/react-codemirror`, token highlight decorations, own `CodeEditor.css`. Both 8 importers. Two separate CodeMirror integrations. |
| `Dropdown` (`src/ui/`, 9 importers) vs `Select` (`src/style-panel/components/`, 10 importers) | Both are custom replacements for native `<select>`, both import `endDragNotes, hoverNote` from `ui/sound` and `CheckIcon, ChevronDownIcon`. `Dropdown` positions with its own `POPUP_GAP`/popup-box helper; `Select` uses `../lib/panel-box` `panelBounds`. `Dropdown` has a `livePreview` and `searchable` mode; `Select` has option `icon`, `marked`, `heading`, `indent`, `triggerLabel`. |
| `SegmentedControl` / `SegmentPill` / `SegmentedField` (style-panel) vs the "display" segmented bar | `SegmentPill.tsx` header comment: "Eight controls in this panel are the same bar" (Display, Direction, Overflow, Position, Size's two, Borders, Typography's, flex-child) sharing the `embed-editor_display` track and `embed-editor_display-seg` CSS classes. `SegmentedField.tsx` header says it "mirrors DisplayControl's bar/menu/custom pattern (and reuses its CSS)". So the pattern is partly shared via CSS class names rather than a single component. |
| Icon buttons | `style-panel/components/IconButton.tsx` (1 importer) versus many ad-hoc button classes in `className` strings: `titlebar-btn` (7 uses, plus 2 compound), `framework-scale-end-btn` (4), `vars-add-btn`, `u-select-chevron-btn`, `term-scroll-btn`, `section-block-chevron-btn`, `page-switch-btn`, `device-manage-btn`. No single shared button component exists in `src/ui/`. |
| `HoverTooltip` / `shortcuts/Tooltip` / rail tooltip | Three tooltip implementations are visible: `shortcuts/Tooltip.tsx` (used by ui/PropTip), `HoverTooltip` in `SegmentedControl.tsx` (used by style-panel PropTip), and `--rail-tooltip-*` tokens for the rail. Not compared in depth. |
| Popover positioning | `Dropdown` exports its own popup-box/`POPUP_GAP`; `Select` uses `lib/panel-box.panelBounds`. Two positioning helpers for the same job. |

Within `src/styles.css`, several BEM-like roots are defined many times as separate rule blocks (top-level class occurrences: `.structure-node` 34, `.list-item` 28, `.cm-editor` 20, `.props-field` 19, `.welcome` 16). This counts selector lines, including modifiers and states, so it indicates size of style surface rather than duplicate definitions.

## 3. Token violations

Reference: `docs/design-system.md` (locked three-tier spec, #236). Relevant rules quoted from it:

- "A component's stylesheet references only its own component tokens. No semantic token or primitive appears below the component-token block in a component file."
- Alpha tokens are "never inline `rgba()` literals in semantic or component files."
- Component-layer values "must reference a semantic token ... Never `var(--primitive-*)` or a raw literal."
- Non-colour scales exist at semantic layer: `--space-*`, `--font-size-*`, `--radius-*`, `--size-*`, `--shadow-*`, `--transition-*`, `--z-*`.

### What `tokenLint.ts` catches

`src/tokens/tokenLint.ts` (run by `test/token-lint-repo.test.ts` over every `src/**/*.css`; fixtures in `test/token-lint.test.ts`) has three rules: `no-old-tokens` (`var(--bg*|--text-*|--border*|--accent*)` outside `semantic.css`), `no-raw-primitives` (`var(--primitive-*)` outside `semantic.css`), and `light-coverage` (every `--color-*` in `semantic.css` `:root` needs a light override). The repo test currently expects zero problems.

Not covered by the lint: raw hex, `rgb()/rgba()`, raw `px` values, semantic `--color-*` tokens referenced from component CSS (the spec's "component tokens only" rule), non-colour semantic tokens, and anything in `.tsx` files (inline `style={{}}`, CodeMirror theme objects, xterm theme). `tokens/README.md` notes the lint is regex/line-based, not a CSS parser.

### CSS counts (lines matching, per file)

| File | hex lines | rgb(a) lines | `px` lines | old-layer tokens | primitive tokens | `var(--color-*)` lines |
|---|---|---|---|---|---|---|
| `src/styles.css` (8,821 lines) | 27 | 48 | 1,580 | 0 | 0 | 898 |
| `src/style-panel/embed-editor.css` (4,606) | 41 | 6 | 209 | 0 | 0 | 421 |
| `src/style-panel/utilities.css` (1,270) | 6 | 3 | 61 | 0 | 0 | 145 |
| `src/style-panel/clip-path/clip-path.css` (852) | 11 | 2 | 29 | 0 | 0 | 71 |
| `src/base.css` | 1 | 0 | 13 | 0 | 0 | 15 |
| `src/panels/BreakpointManagerPopover.css` | 0 | 0 | 47 | 0 | 0 | 23 |
| `src/panels/ComponentPropertiesPanel.css` | 0 | 0 | 25 | 0 | 0 | 16 |
| `src/panels/SettingsPane.css` | 0 | 1 | 20 | 0 | 0 | 15 |
| `src/style-panel/components/{ClassPicker,CodeEditor,HelpPopover,IconButton}.css` | 0 | 0 | 2 total | 0 | 0 | 15 total |
| `src/prototypes/*/prototype.css` (3 files) | 26 total | 12 total | 304 total | 0 | 0 | 177 total |

Old-layer and primitive violations: zero everywhere, consistent with the lint test passing. (A separate grep for `var(--green|--red|--amber|--collection-purple)` in `styles.css` also returned 0.)

Sample of `styles.css` raw literals: `color: #fff` on lines 279, 359, 424, 529, 544 (recurring), and hard-coded `#202020` gradient stops on lines 1247 and 1432. Some hex hits are inside comments (line 1290).

### Semantic tokens referenced from component files vs component tokens

`src/styles.css` references `var(--color-*)` on 898 lines but component tokens (prefixes from `src/tokens/components/*.css`: `--rail`, `--dropdown`, `--nav`, `--git`, `--code`, `--embed`, `--welcome`, `--page`, `--more`, `--list`, `--file`, `--class`, `--bp`, `--asset`, `--shortcuts`, `--modal`, `--history`, `--fluid`, `--cms`, `--confirm`, `--cpp`, `--recent`, `--ctx`) on 53. `embed-editor.css`: 421 semantic-colour lines vs 17 component-token references. `utilities.css`, the three `src/panels/*.css` and `HelpPopover.css`/`IconButton.css`: 0 component-token references. Component-token definitions total 36 (panels.css), 17 (shell.css), 9 (style-panel.css), 18 (ui.css). By this measure Phase 3 of the migration ("update each component's stylesheet to reference only `--<component>-*` tokens") in `docs/design-system.md` is largely not applied; Phase 4 (retire the `styles.css` `:root` block) shows no old-layer names remaining.

Non-colour tokens are used, but raw values remain heavily: in `styles.css`, `--space-*` on 31 lines vs 588 lines with raw `px` in `padding|margin|gap`; `--font-size-*`/`--font-*` on 44 lines vs 269 lines with a raw `font-size: Npx`; `--radius-*` on 7 lines; `--size-*` on 0 and `--shadow-*` on 0. `embed-editor.css` uses the scales far more (`--space-*` 270, `--font-*` 149, `--radius-*` 79, `--size-*` 35). `tokens/README.md` notes `--radius-*` is currently flat at 4px and `--shadow-*` are all `none` except `--shadow-focus`.

### TSX files

- 12 non-prototype `.tsx` files contain hex or `rgba(` literals. Highest: `panels/TerminalPane.tsx` (21, xterm theme object, e.g. background `#111111`, foreground `#f5f5f5`), `style-panel/components/ColorPicker.tsx` (5), `ui/InsertSearch.tsx` (4; icon colours `#79e09c`, `#c4afff`), `ui/CodeEditor.tsx` (3; e.g. selection text `#ffffff`), `style-panel/BackgroundSection.tsx` (3), `panels/propNodeEditors.tsx` (2; `#79e09c`), `panels/CmsView.tsx` (2), and single hits in ShadowFields, GradientEditor, EmbedEditor, style-panel CodeEditor, FrameworkColorsTab. Some of these are user-data colours (default colour input values), not chrome.
- `style={{` appears on 158 lines. Top files: `panels/PropsPanel.tsx` 29, `panels/VariablesView.tsx` 10, `style-panel/components/ColorPicker.tsx` 7, `panels/StructurePanel.tsx` 7, `panels/propNodeEditors.tsx` 6, `panels/propBindings.tsx` 6.
- `var(--color-*)` is referenced from `.tsx` on 53 lines; `var(--primitive-*)` from `.tsx` on 0 lines.
- `src/ui/InsertSearch.tsx` and `panels/propNodeEditors.tsx` duplicate the same green `#79e09c` literal; the Loop and Condition icons use `#c4afff`. `docs/design-system.md` (Phase 2, item 4) names `--color-collection`, `--color-loop-tag`, `--color-loop-tag-bg` as tokens to add; whether these hex values correspond to them was not verified.

## 4. Where component CSS lives

| Location | Size | Loaded from |
|---|---|---|
| `src/styles.css` | 8,821 lines (~206 KB) | `src/main.tsx` (global) |
| `src/base.css` | 89 lines | `src/main.tsx` |
| `src/tokens/{primitive,semantic}.css` and `components/{panels,shell,style-panel,ui}.css` | 161 / 380 / 108 / 52 / 36 / 60 lines | `src/main.tsx` (all six imported in order) |
| `src/style-panel/embed-editor.css` | 4,606 lines (~160 KB) | imported by `panels/StylePanel.tsx`, `style-panel/EmbedEditor.tsx`, `style-panel/VariableConnect.tsx` |
| `src/style-panel/utilities.css` | 1,270 lines | imported by `panels/StylePanel.tsx`, `panels/FrameworkColorsTab.tsx`, `panels/VariablesView.tsx` |
| `src/style-panel/clip-path/clip-path.css` | 852 lines | `clip-path/ClipPath.tsx` |
| Per-component CSS beside the component | ClassPicker 48, CodeEditor 43, HelpPopover 50, IconButton 41 lines (style-panel/components); BreakpointManagerPopover 159, ComponentPropertiesPanel 227, SettingsPane 114 lines (panels) | imported by their own `.tsx` |
| `src/style-panel/tokens.css` | 0 bytes | not imported by any source file |
| `src/prototypes/*/prototype.css` | 84 / 430 / 606 lines | prototype pages |

Details:

- Only 7 component-adjacent CSS files exist; 25+ components under `src/ui/` and most of `src/panels/` have no CSS file of their own and are styled from `styles.css`. The 12 `.tsx`-adjacent CSS imports listed by `grep "import '.*\.css'"` total 15 import statements (including `@xterm/xterm/css/xterm.css`).
- `src/style-panel/tokens.css` is a 0-byte file. `docs/design-system.md` (Semantic layer and Migration phase 2) describes it as the canonical token file being moved to `src/tokens/semantic.css`; `docs/refactors.md` and a comment in `src/style-panel/utilities.css` line 3 ("Every value comes from a token in tokens.css") still refer to it by the old path.
- `embed-editor.css` is named after one component (`EmbedEditor`) but its `embed-editor_*` class prefix (e.g. `embed-editor_display`, `embed-editor_size-label`, `embed-editor_size-input`) is used by the many section controls, `PropField`, `SegmentPill` and `SegmentedField`; the style-panel `PropField` takes `labelClassName`/`inputClassName` defaults of `embed-editor_size-label`/`embed-editor_size-input`.
- `embed-editor.css` is imported from three different modules; because CSS imports are global, load order depends on which chunk imports first.
- Component tokens are declared in `src/tokens/components/*.css` grouped by product area, not by component file; `tokens/README.md` says this and that the "docs generator" referenced by comments (and `pnpm tokens:docs` -> `scripts/tokens-docs.mjs`) is described inconsistently: README states no generator exists, while `package.json` defines `tokens:docs` running `scripts/tokens-docs.mjs`, which is present. This discrepancy was not investigated further.

## 5. Related precedents relevant to a registry or enforcement (facts only)

- Dev gating exists: `import.meta.env.DEV` in `src/shortcuts/shortcutRows.ts` (`devOnly` commands), `src/panels/ShortcutsPanel.tsx`, and `src/page/pageModelProduce.ts`.
- Ratchet enforcement exists for `@ts-nocheck`: `scripts/ts-nocheck-ratchet.mjs` with `ts-nocheck-ratchet.baseline.json`, run from `pnpm lint` (`eslint . && node scripts/ts-nocheck-ratchet.mjs`). One custom ESLint rule exists: `eslint-rules/no-unvalidated-assertion.js`.
- `src/prototypes/` holds throwaway HTML/CSS prototypes (`animations`, `component-props`, `merge-conflict`, `token-stack`; `package.json` has `tokens:proto` opening `token-stack/index.html`).
- `grep -rn import.meta.glob src` returns no matches.

## Limitations

- Importer counts use a single-quote-only filename regex, so double-quoted imports (as in `App.tsx`) are missed and counts are lower bounds; components imported with unusual specifiers, re-exports, or dynamic imports may be undercounted (notably the 0-importer cases).
- Line counts of `px`, hex and `rgba` include comments and legitimate uses (e.g. `1px` borders, `0` values are not counted but `1px` are).
- Behaviour comparisons in section 2 are from file headers and imports, not a runtime comparison.
- No line-level review was done of `EmbedEditor.tsx` (224 KB) or the `*Section.tsx` files for embedded controls that could be primitives.
