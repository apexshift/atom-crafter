# Phase 4: `styles.css` ownership map (Manager, Inspector/Style, Code dock, Canvas chrome)

Research for [#505](https://github.com/apexshift/atom-crafter/issues/505), part of map [#504](https://github.com/apexshift/atom-crafter/issues/504).  
Branch: `research/phase4-styles-css-ownership`  
Audited commit: `7409752` (`origin/main` at branch creation).  
Primary sources: `src/styles.css` (8,738 lines); co-located CSS under `src/panels/`, `src/style-panel/`, `src/ui/`; beachhead components under `src/panels/`, `src/ui/`, `src/canvas/`; dead-zone findings from [#474](https://github.com/apexshift/atom-crafter/issues/474) comment.

Findings only; no product decisions. Do **not** treat this note as license to re-home [#474] dead rules — delete those first (or skip them in migrate tickets).

## Question

Which rules and class prefixes in `src/styles.css` belong to Manager, Inspector/Style, Code dock, and Canvas chrome — so each beachhead co-location ticket knows exactly what to move?

## Short answer

| Beachhead | Primary prefixes / sections in `styles.css` | Approx. live lines to migrate | Suggested target(s) |
|---|---|---|---|
| **Shared Panel chrome** (both Manager + Inspector) | `.rail*`, `.panel`, `.panel__*`, `.inspector-slot`, `.inspector-anim-overlay`, `.settings-nested-*`, `.section-block*` | ~270–320 | `src/ui/Panel.css` (+ keep `SectionBlock` rules with `src/ui/SectionBlock.tsx` or the same file) |
| **Manager** (rail views) | `.framework-*`, `.structure-*`, `.palette-*`, `.asset-*` (not dead picker), `.cms-*`, `.content-*`, `.vars-*` / sheet `var-*`, `.history-*`, `.insert-*`, `.instances-*`, `.comp-preview*`, navigator `.ctx-*`, pages `.list-*` | ~3,000+ | Co-locate per view (`AssetsPanel.css`, `StructurePanel.css`, …) or one `src/panels/manager-views.css` beachhead extract |
| **Inspector / Style** | Props/attr/bind/expr/rich/bool/num (`.props-*`, `.attr-*`, `.bind-*`, …), `.style-panel` / `.app_body` shell hooks, `.class-input*` / `.class-tag*`, data-picker `.dp-*`, remaining `body > .embed-editor_*` portal hooks | ~1,500–2,000 | `src/panels/PropsPanel.css` + `src/panels/StylePanel.css` (do **not** re-extract `embed-editor.css` / `utilities.css`) |
| **Code dock** | `.code-dock*` (live subset), `.term-*`, floating `.code-window` / `.cw-*`, shared `.cm-host` dock rules | ~400–500 live | `src/panels/CodeDock.css`, `src/panels/TerminalDock.css`; optional `src/ui/CodeWindow.css` |
| **Canvas chrome** | `.preview-toolbar`, `.crumbs`/toolbar `.crumb*`, `.device-*`, `.wh-*`, `.frame-*`, `.canvas-*`, `.rz-*`, `.node-outline*`, `.spacing-band*`, `.node-focus`, offline preview chrome | ~550–650 | `src/panels/PreviewPane.css` and/or `src/canvas/canvas-chrome.css` |
| **Shell (stay)** | `.app`, `.titlebar*`, `.page-switch*`, `.page-menu*`, `.main`, `.preview-mode`, confirm/conflict/modal/welcome/git/file-browser/keycap/shortcut-tooltip, utility `.ghost` | ~1,800+ | Remain in `styles.css` (or a future `shell.css`); out of Phase 4 beachhead scope |

Already co-located Style/Inspector CSS (`src/style-panel/embed-editor.css` ~4.4k lines, `utilities.css`, clip-path, ClassPicker, `ComponentPropertiesPanel.css`, `BreakpointManagerPopover.css`) must **not** be re-extracted.

---

## 1. Ownership table (prefix / section → beachhead or shell)

Line ranges cite `src/styles.css` at `7409752`. Ranges are the contiguous homes of the family; a few selectors appear elsewhere as overrides (called out under Ambiguous).

### 1.1 Shared Panel chrome — Manager **and** Inspector

Used by `src/ui/Panel.tsx` / `src/ui/Rail.tsx` and every `Panel.View` body (`panel__body__view` appears in Assets, CMS, Framework, History, Layouts, Pages, Palette, Props, Structure, Style, Variables, ComponentProperties).

| Prefix / section | Lines | Notes |
|---|---|---|
| `.rail`, `.rail-spacer`, `.rail-btn-foot`, `.rail-divider`, `.rail .ui-button` | 1664–1710 | Comment: “Left icon rail”; Manager uses `row-reverse`, Inspector `row` (1712–1751) |
| `.panel`, `.panel[data-panel="manager"\|"inspector"]` | 1712–1755 | Shell grid placement + flex collapse |
| `.inspector-slot`, `.inspector-anim-overlay` | 1729–1792 | Slot owns `grid-area: zone1`; animations overlay |
| `.panel__main`, `.panel__head*`, `.panel__body*`, `.panel__foot`, `[hidden]` | 1756–1933 | Compound Panel chrome from `#432`–`#436` |
| `.settings-nested-*` | 1877–1920 | Props/Settings nested-definition chrome (Inspector consumer; lives next to panel chrome) |
| `.panel-pending`, `.panel-notice`, `.tip-anchor` | 1793–1926 | Shared chrome helpers |
| `.section-block*` (+ `.panel__body__view .section-block*` bleed) | 3268–3383 (also early refs ~1955) | Shared by Manager palette/framework **and** Style `EmbedEditor` via `src/ui/SectionBlock.tsx`; Style overrides also in `embed-editor.css` |

**Suggested target:** `src/ui/Panel.css` (rail + `panel__*`). Keep `.section-block*` with `SectionBlock` (`src/ui/SectionBlock.css`) or fold into `Panel.css` with a comment that Style already overrides under `.embed-editor_decls`.

### 1.2 Manager — rail views

| Prefix / section | Lines | Primary consumers |
|---|---|---|
| `.insert-*` | 1051–1158 | `src/ui/InsertSearch.tsx` (⌘F/⌘E palette; Manager-adjacent overlay) |
| `.asset-*` **except** dead `.asset-picker*` | 1159–1464, 1506+ live tiles | `src/panels/AssetsPanel.tsx`, `src/ui/AssetField.tsx` |
| `.framework-*` | 1935–2588 | `FrameworkPanel.tsx` + Colors/Spacing/Typography/Scale/Preferences tabs |
| Lists / pages `.list-*`, `.pages-tree`, folder headings | 2608–2710 | `PagesPanel.tsx`, shared list rows |
| `.palette-*`, `.folder-*` (components list), `.instances-*`, `.comp-preview*` | 3185–3512 | `PalettePanel.tsx`, `LayoutsPanel.tsx` |
| `.structure-*` (+ navigator drop gaps) | 3513–3746 | `StructurePanel.tsx` |
| `.ctx-*` context menu | 3949–4007 | Navigator right-click (`StructurePanel`) |
| `.cms-*` | 5603–6516 (CMS banner through collections UI; see also content block) | `CmsPanel.tsx`, `CmsView.tsx`, `ContentView.tsx` |
| `.content-*` content-collections editor | 6517–6793 | `ContentView.tsx` |
| `.vars-*` / variables sheet `var-*` row chrome | 6794–7221 | `VariablesPanel.tsx`, `VariablesView.tsx` |
| `.history-*` | 7459–7735 | `HistoryPanel.tsx` |
| `.code-editor` / `.code-note` fallback | 4603–4627 | Used by `StructurePanel` empty/code paths — Manager, not Code dock |

Tokens for these views already live in `src/tokens/components/panels.css` (Structure, Pages, Assets, History, CMS).

**Suggested targets:** prefer co-location per panel file (`src/panels/AssetsPanel.css`, `StructurePanel.css`, `FrameworkPanel.css`, `CmsPanel.css`, `VariablesPanel.css`, `HistoryPanel.css`, `PalettePanel.css`, `PagesPanel.css`). Insert palette → `src/ui/InsertSearch.css`. If a single beachhead PR is required first, `src/panels/manager-views.css` is an acceptable staging file.

### 1.3 Inspector / Style

| Prefix / section | Lines | Primary consumers |
|---|---|---|
| Early props/attr/link/list-field chrome | 553–1050 | `PropsPanel`, `PropField`, `ListField`, attribute editors |
| `body > .embed-editor_*` portal / framed modal hooks | 2711–2765 | Style popups portaled to `body` (companion to `embed-editor.css`) |
| `.style-panel`, `.app_body`, scroll-lock while popup open | 2816–2854 | `StylePanel.tsx`; `app_body` also referenced from `style-panel/lib/panel-box.ts` |
| Expression chips, bind dots, `.dp-*` data picker | 2855–3184 | Props content / data binding UI |
| Props panel banner block (`.props-*`, braces, bind affordances) | 3747–3948 | `PropsPanel.tsx` |
| `.rich-*` inline Content editor + bubble | 4008–4121 | Rich content in Settings |
| `.class-input*`, `.class-tag*` | 5376–5452 | `src/ui/ClassInput.tsx` (Inspector class field) |
| `.bool-*`, `.num-*`, prop-doc, settings folded group | ~6314–6494 | Props field widgets |
| Custom value / fluid-type helpers touching varconnect | 7736–~8000 | `CustomValueEditor.tsx` + `.embed-editor_varconnect` bridges |

**Already co-located — do not move again:**

| File | Lines (approx.) | Role |
|---|---|---|
| `src/style-panel/embed-editor.css` | 4389 | EmbedEditor / Style sections UI |
| `src/style-panel/utilities.css` | 1089 | Utility classes consumed by Style + Framework colors + Variables |
| `src/style-panel/clip-path/clip-path.css` | 852 | Clip-path editor |
| `src/style-panel/components/ClassPicker.css` | 48 | Class picker |
| `src/panels/ComponentPropertiesPanel.css` | 378 | Manager **and** Inspector prop-schema authoring chrome (`.cpp_*`) |
| `src/panels/BreakpointManagerPopover.css` | 159 | Breakpoint manager (canvas toolbar entry, co-located) |

**Suggested targets:** `src/panels/PropsPanel.css` for props/attr/bind/rich/bool/num; `src/panels/StylePanel.css` for `.style-panel` / `.app_body` / portal hooks; `src/ui/ClassInput.css` for class-tag input. Leave `embed-editor.css` / `utilities.css` in place.

### 1.4 Code dock

| Prefix / section | Lines | Live? | Consumers |
|---|---|---|---|
| `.code-window`, `.cw-*`, base `.cm-host` | 1506–1609 | Live | `src/ui/CodeWindow.tsx`, `CodeEditor.tsx` |
| `.term-dock`, `.term-*` | 8225–8413 | Live | `TerminalDock.tsx`, `TerminalPane.tsx` |
| `.code-dock`, `.code-dock-bar`, `-title`, `-file-chip*`, `-panes`, `-pane`, `-pane-body`, `-empty`, fullscreen / `.app.code-fullscreen` | 8414–8621 | Live | `CodeDock.tsx` |
| `.code-dock-rail*`, `.code-dock-pane-head*`, `.code-dock-pane-label`, `.code-dock-stub`, `.code-dock-inline-error` | ~8493–8650 (interleaved) | **DEAD (#474)** | — |
| Shared height/visibility transitions with `.term-dock` | 8247–8266 | Live | Both docks |

Terminal shares the bottom slot with Code dock (`styles.css` 8414: “same bottom slot as the terminal; mutually exclusive in App”). Migrate tickets should move **both** `.term-*` and live `.code-dock*` together (or as paired files).

**Suggested targets:** `src/panels/CodeDock.css`, `src/panels/TerminalDock.css`; `src/ui/CodeWindow.css` for the floating window. Keep dead multi-pane rail rules out of the move — delete per #474 first.

### 1.5 Canvas chrome (not iframe document CSS)

| Prefix / section | Lines | Consumers |
|---|---|---|
| `.crumbs` / `.crumb*` (toolbar breadcrumbs) | 1610–1651 | `PreviewPane.tsx` (also reused by Assets crumbs — see Ambiguous) |
| Preview banner section: `.preview-toolbar`, `.preview-frame-wrap`, `.preview-placeholder`, `.offline-*` | 4194–4291 | `PreviewPane.tsx` |
| `.device-*`, `.wh-*` size fields | 4293–4410 | Preview toolbar |
| `.frame-sized`, `.frame-clip` | 4412–4451 | Single-breakpoint frame |
| `.canvas-view`, `.canvas-world`, `.canvas-frame*`, `.canvas-controls` | 4453–4527 | `CanvasView.tsx` |
| `.rz-handle`, `.rz-w/e/s`, `.rz-readout` | 4529–4601 | Frame resize handles |
| `.node-focus` (component-edit cutout) | 5453–5463 | Canvas overlay |
| `.spacing-band*` | 5465–5508 | `src/canvas/spacingBands.ts` / `PreviewPane` |
| `.node-outline*` | 5510–~5580 | `src/canvas/outlineBoxes.ts` / `PreviewPane` |

Titlebar `.preview-btn` / full-window `.preview-mode` (213–233) are **shell** chrome (App titlebar + interactive preview), not canvas toolbar — leave in shell unless a later shell extract claims them.

**Suggested targets:** `src/panels/PreviewPane.css` for toolbar/frame/offline; `src/canvas/canvas-chrome.css` for outlines, spacing bands, node-focus, freeform canvas (matches `src/canvas/*` owners).

### 1.6 Shell / global (stay in `styles.css` for Phase 4)

| Prefix / section | Lines | Why shell |
|---|---|---|
| `.app`, `.titlebar*`, `.page-switch*`, `.page-menu*`, `.url` / `.url-group` | 1–220 | App chrome |
| `.preview-btn`, `.preview-mode` | 213–233 | Titlebar + immersive preview |
| `.confirm-*`, `.conflict-*` | 235–552 | App dialogs / merge UI |
| `.main` grid | 1652–1662 | Shell layout (`zone1 / preview / zone2`) |
| Git bar `.git-*` (live chip/dropdown; not dead git-pick list) | 4628–4780 | Titlebar git |
| Modal / dropdown menu | 4781–4866 | Global overlays |
| Welcome / recents / shortcuts panel overlay | 4867–5375 | Start screen |
| File browser `.fb-*` | 7317–7458 | Shared `FileBrowser` (git commit, etc.) |
| Selection / rename / more-menu portal scraps mixed in variables area | ~6951–7034, 7804+ | Cross-cutting UI |
| `.keycap*`, `.s-tooltip-*` | 8652–8738 | Shortcut display |
| Utility `.ghost` | scattered | Global quiet button — **do not** beachhead-own |

---

## 2. Ambiguous / shared rules

| Rule / prefix | Why ambiguous | Guidance for migrate tickets |
|---|---|---|
| `.rail` / `.panel__*` | Both Manager and Inspector | Extract once to `src/ui/Panel.css`; both beachheads depend on it. Do not duplicate into Manager-only and Inspector-only files. |
| `.section-block*` | `SectionBlock` used by Palette, Framework tabs, **and** Style `EmbedEditor` | Own with `src/ui/SectionBlock.css` (or Panel.css). Keep `embed-editor.css` overrides where they already specialize tokens. |
| `.props-empty` | Empty-state class used by Manager views, Style, Props, InsertSearch, Shortcuts | Treat as **shared UI utility**; move with Panel/ui helpers, not with PropsPanel alone. |
| `.ghost` | 30+ consumers across all beachheads | **Shell utility** — leave in `styles.css`. |
| `.crumb` / `.crumb-sep` | Defined under “Breadcrumbs (canvas toolbar)” (1610+) but also used by `AssetsPanel` crumbs | Canvas ticket moves toolbar rules; Assets either keeps depending on shared crumb classes or gets a thin alias. Prefer one shared crumb block under ui/canvas-chrome, not two copies. |
| `.settings-nested-*` | Sits in Panel chrome line range; consumed only by Inspector Props | Can travel with Panel.css **or** PropsPanel.css; call out dependency if Panel extract goes first. |
| `.cm-host` | Base rules near CodeWindow (1506+) and overrides under `.code-dock-pane-body` / `.props-code` | Live home = CodeEditor/Code dock. Dead `.props-code .cm-host` dies with #474. |
| `.insert-*` | Not named as a Phase 4 beachhead | Defer to shell/ui (`InsertSearch.css`) or fold into Manager beachhead as “Manager-adjacent”. |
| `.code-editor` (4603) | Sits after Preview section; consumed by StructurePanel | **Manager**, not Code dock. |
| `.app_body` | Single rule in styles.css; string selector in style-panel host logic | Inspector/Style beachhead — do not delete as “unused class in TSX”. |
| Portal `body > .embed-editor_*` rules in styles.css | Complement already-co-located `embed-editor.css` | Move to `StylePanel.css` or the top of `embed-editor.css`; do not create a third Style sheet without reason. |
| Terminal vs Code dock | Ticket names “Code dock”; CSS section is “Terminal dock” + code-dock sibling | One beachhead ticket should cover **both** bottom docks (paired files OK). |
| `.preview` / `.preview-btn` / `.preview-mode` vs `.preview-toolbar` | Titlebar/shell vs canvas toolbar | Only toolbar/frame/overlay classes are Canvas chrome. |

---

## 3. Suggested target filenames per beachhead

| Beachhead | Suggested files | Import from |
|---|---|---|
| Shared Panel chrome | `src/ui/Panel.css`, `src/ui/SectionBlock.css` | `Panel.tsx`, `Rail.tsx`, `SectionBlock.tsx` |
| Manager | `src/panels/{Assets,Structure,Pages,Palette,Layouts,Framework,Cms,Variables,History}Panel.css` (and view siblings as needed); optional staging `src/panels/manager-views.css` | Each panel module |
| Inspector / Style | `src/panels/PropsPanel.css`, `src/panels/StylePanel.css`, `src/ui/ClassInput.css` | `PropsPanel.tsx`, `StylePanel.tsx`, `ClassInput.tsx` |
| Code dock | `src/panels/CodeDock.css`, `src/panels/TerminalDock.css`, `src/ui/CodeWindow.css` | Matching components |
| Canvas chrome | `src/panels/PreviewPane.css`, `src/canvas/canvas-chrome.css` | `PreviewPane.tsx`, `CanvasView.tsx`, outline/spacing modules |
| Shell (deferred) | remain `src/styles.css` (future optional `src/shell.css`) | `main.tsx` already imports `styles.css` |

Standing rule from map #504: co-located **plain CSS** only (no CSS Modules). New panel CSS co-locates with its component.

---

## 4. Cross-check: #474 dead zones (do not re-home)

Still present on `7409752` / `styles.css` (8,738 lines). Migrate tickets must **delete or skip** these — not move them into beachhead files.

| Dead zone | Lines (per #474; still accurate) | Classes | Migrate note |
|---|---|---|---|
| `.asset-picker` modal | 1465–1505 | `.asset-picker`, `-head`, `-body`, … | Assets beachhead moves **live** `.asset-*` only |
| `.expr-menu` | 2875–2878 | `.expr-menu` | Skip |
| `.props-code` | 4122–4151 | `.props-code` + children | Inspector migrate skips |
| `git-pick` **internals** | 7235–7315 | `.git-pick-head/list/row/…` | Keep live `.git-pick` / `.git-pick-toggle` with shell/git; delete internals |
| `code-dock` multi-pane rail | ~8493–8650 | `.code-dock-rail*`, `.code-dock-pane-head*`, `.code-dock-pane-label`, `.code-dock-stub`, `.code-dock-inline-error` (+ fullscreen variants) | Code dock migrate keeps `.code-dock`, `-bar`, `-panes`, `-pane`, `-pane-body`, `-empty`, file-chip, fullscreen workspace rules |

#474 total ~244 dead lines (~2.8%). Phase 4 destination (#504) deletes these before/with CSS beachheads.

---

## 5. Already co-located (do not re-extract)

Imported today from components (not via `styles.css`):

- `src/style-panel/embed-editor.css`, `utilities.css`, `clip-path/clip-path.css`, `components/ClassPicker.css`
- `src/panels/ComponentPropertiesPanel.css`, `BreakpointManagerPopover.css`
- `src/ui/Button.css`, `CoachMark.css`, `FolderTree.css`, `PopupSurface.css`, `SegmentedControl.css`, `Select.css`, `Tooltip.css`
- Token sheets: `src/tokens/components/{shell,panels,style-panel,ui}.css` (variables only — not rule ownership)

`src/main.tsx` still loads global `styles.css` after tokens + `base.css`.

---

## 6. Implications for child migrate tickets

1. **Delete #474 dead CSS first** (or in the same PR before moves) so beachhead files never receive dead rules.
2. **Extract Shared Panel chrome before or with** the first of Manager/Inspector — both rails break without `.rail` / `.panel__*`.
3. **Inspector/Style ticket** should be “remaining styles.css Style/Props rules only”; volume already lives under `src/style-panel/`.
4. **Code dock ticket** includes Terminal dock + live code-dock + optional CodeWindow; excludes dead rail/pane-head/stub/inline-error.
5. **Canvas chrome ticket** is PreviewPane toolbar + frame + freeform canvas + overlays (outlines, spacing bands, node-focus) — not iframe/document CSS, not titlebar `.preview-mode`.
6. Full `styles.css` &lt;300-line boil stays **out of scope** (#504); shell leftovers stay until a later extract.

---

## Sources

- `src/styles.css` (sections and selectors cited above)
- `#474` dead-CSS findings comment (asset-picker, props-code, git-pick internals, code-dock rail/pane-head/stub/inline-error, expr-menu)
- `#504` Phase 4 destination / out-of-scope (beachheads; no CSS Modules; full boil deferred)
- Consumers: `src/ui/Panel.tsx`, `Rail.tsx`, `SectionBlock.tsx`; `src/panels/{Assets,Structure,Style,Props,CodeDock,TerminalDock,Preview,Canvas,Framework,Cms,Variables,History,Palette,Pages}*`; `src/canvas/{outlineBoxes,spacingBands}.ts`; co-located CSS import graph from `src/**/*.{ts,tsx}`
