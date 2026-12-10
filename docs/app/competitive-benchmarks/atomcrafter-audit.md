# AtomCrafter Self-Audit

**Audited:** 2026-11-05
**Version at audit:** 0.2.8 (released 2026-11-04)
**Later, on main:** release 0.3.4 (2026-11-12). Inline text shipped in 0.2.9. Interaction, column guides, and pseudo layers are on `main` and not in a release. The product name of the old Framework panel is Design System. The component file is `electron-renderer/features/design-system/FrameworkPanel.tsx`.
**Sources:** source tree at `apexshift/atom-crafter` (private); CHANGELOG.md; docs/roadmap.md;
docs/adr/ (ADR-0001 – ADR-0017); CONTEXT.md; docs/design-system.md; docs/follow-ups.md;
docs/competitive/sitereal-audit.md; docs/competitive/stacki-audit.md; docs/competitive/instatic-audit.md

---

## 1. Core Value Proposition

AtomCrafter is a **desktop visual builder for Astro projects** — a signed, notarized Electron
application for macOS and Windows that edits pages, components, stylesheets, and content
directly inside the user's existing Astro repository. No builder runtime is embedded in the
deployed output; every edit produces ordinary, commit-ready `.astro` files, CSS files, and
content entries.

The three-part promise (inferred from CONTEXT.md, README.md, and the product's own
onboarding copy):

1. **Real Astro files** — pages, components, layouts, and stylesheets are standard Astro
   artifacts. The project opens in any editor and deploys through any CI pipeline unchanged.
2. **Deep Astro understanding** — the editor understands Astro content collections with Zod
   schema inference, discriminated unions, and `$ref` dereferencing; it understands component
   `interface Props` declarations and writes back byte-identical source; it understands
   breakpoints, loops, slots, and islands at a structural level.
3. **Code when you need it** — a full Monaco-based code editor (IDE mode), a code dock for
   per-file pane editing, and an embedded terminal are all reachable without leaving the app.

A secondary value proposition is the **WordPress headless connector**: a first-class wizard
and management surface for connecting any public WordPress REST API as an Astro content
collection source, with field-level type inference and ACF namespace support — a capability
no other Astro-native builder has shipped at this depth.

The product was originally called Stacki (released 2026-07-30) and rebranded to AtomCrafter
in the 0.1.24 release (2026-09-30) alongside a full TypeScript conversion and design-system
rebuild.

---

## 2. Feature Inventory

### 2.1 Editing Canvas

| Feature | Detail | Source |
|---|---|---|
| Live canvas with Astro dev preview | Embeds the running `astro dev` server in an iframe; the canvas is the site's real output | `electron-renderer/panels/PreviewPane.tsx` |
| Patch-based DOM updates | Diffs rendered HTML against itself and patches the DOM in place for most edits — no iframe reload, no scroll-position loss | CHANGELOG 0.1.8 |
| Multi-breakpoint canvas | Project-owned breakpoints (Desktop, Tablet, Mobile landscape, Mobile portrait by default); "All" mode shows every breakpoint side by side simultaneously | CONTEXT.md, `electron-renderer/panels/CanvasView.tsx` |
| Breakpoint manager | Add, rename, reorder, pause, and delete breakpoints from a popover; any breakpoint can be flagged as the base | `electron-renderer/features/style-panel/BreakpointManagerPopover.tsx` |
| Responsive control indicator | Magenta overlay on a breakpoint button when that breakpoint has authored values differing from the active breakpoint | CONTEXT.md, `src/style-panel/useStyleStore.ts` |
| Click-to-select | Click any element on the canvas to select it; zero-height elements and pointer-capturing carousels/sliders are handled by cursor hit-test | CHANGELOG 0.1.5 |
| Element outlines and hover rings | Outlines track animated elements (CSS marquees), `display: contents` islands, and `<Fragment set:html>` chunks | CHANGELOG 0.1.4 |
| Navigator (layer tree) | Hierarchical node tree with expand/collapse, drag-reparent, context menu (wrap/unwrap, convert to component, link/unlink, copy, delete), per-node visibility lock, and `class:list` label support | `electron-renderer/features/structure/StructurePanel.tsx` |
| Selection scrolling | Selecting a node auto-scrolls both vertically and horizontally to bring it into view | CHANGELOG 0.1.23 |
| Zoom and canvas dimensions | W/H/% numeric fields on the preview toolbar, width-lock toggle, auto-fit zoom for over-wide frames | CHANGELOG 0.1.24 |
| Element hide/show without delete | Layer visibility toggle that keeps the element in source | CHANGELOG 0.1.13 |
| Astro Islands visualisation | Islands with `client:load`, `client:idle`, etc. are identified and annotated on the canvas | CHANGELOG 0.2.0 |
| Named slot visualisation | Slot boundaries shown on the canvas for component-heavy pages | CHANGELOG 0.2.0 |
| Insert palette | Searchable list of every component under `src/components`, insertable by drag or double-click | `electron-renderer/features/components/PalettePanel.tsx` |
| `astro:assets` Image/Picture insert | `<Image>` and `<Picture>` from `astro:assets` available in the insert palette | CHANGELOG 0.1.6 |
| Lumos starter template | Welcome screen can scaffold a new Astro project from the project's own Lumos starter | CHANGELOG 0.1.11 |
| `npm create astro` wizard | Full new-project wizard streaming `npm create astro@latest` output | `electron-renderer/app/welcome/NewProjectWizard.tsx` |
| Multi-select | Shift+click adds or removes a page node. The Navigator highlights every selected row. More than one id shows Multi-select mode: one class add, or one hide or show, for the list. Delete of the list is one undo step. Escape clears the list when it is not already leaving preview, a component, or code fullscreen | On main after 0.3.4. See [the selection audit](../../research/multi-select.md) |

**Not yet shipped on canvas:**
- External editor bidirectional sync — dropped; IDE mode is the editing surface

### 2.2 Style Panel

| Feature | Detail | Source |
|---|---|---|
| Visual style panel | CSS property sections covering layout, spacing, sizing, typography, background, borders, effects, transforms, and position | `src/style-panel/EmbedEditor.tsx` |
| Selector chip UI | The panel shows the computed selector for the selected element; a chooser navigates to other selectors that apply | `src/style-panel/EmbedEditor.tsx` |
| Provenance indicators | Property labels show origin: blue = this selector, orange = from an embed/external file; provenance popover shows the full source chain | `src/style-panel/ProvenanceList.tsx` |
| Responsive breakpoint indicator on breakpoint buttons | Magenta dot on the breakpoint button when that breakpoint differs from the active one | `src/style-panel/useStyleStore.ts` |
| CSS custom properties surfaced as variables | `var(--name)` references resolve to their variable value and are shown with the variable name | `electron-renderer/features/variables/VariablesPanel.tsx` |
| Spacing box | Interactive padding/margin visual with drag-to-scrub on each side; Shift = all four sides, Option = opposite pair | CHANGELOG 0.1.11, `src/style-panel/SpacingBox.tsx` |
| Grid controls | Grid editor UI for `grid-template-columns` / rows / areas | `src/style-panel/GridControls.tsx`, `GridSettings.tsx` |
| Easing editor | Visual cubic-bezier editor for `animation-timing-function` and `transition-timing-function` | `src/style-panel/EasingEditor.tsx` |
| Clip-path editor | Visual clip-path editor | `src/style-panel/clip-path/` |
| Gradient editor | Gradient editor for linear and radial gradients | `src/style-panel/GradientEditor.tsx` |
| Shadow fields | Box-shadow and text-shadow visual editing | `src/style-panel/ShadowFields.tsx` |
| Filter fields | CSS filter visual editing | `src/style-panel/FilterFields.tsx` |
| Transform settings | CSS transform editing (translate, rotate, scale, skew) with dedicated controls | `src/style-panel/TransformSettings.tsx` |
| `color-mix()` and computed colour swatches | Colour swatches resolve `color-mix()` and computed values to real colours | CHANGELOG 0.1.20 |
| Shorthand parsing | Gap, flex, border shorthand values split correctly around `clamp()`/`min()`/`var()` | CHANGELOG 0.1.4 |
| "Add custom styles in" default | Defaults to the file that already defines the selected rule | CHANGELOG 0.1.4 |
| Variables panel | Left-rail panel listing all CSS custom-property groups from project stylesheets, with a matrix table per group; undo/redo support | `electron-renderer/features/variables/VariablesPanel.tsx`, `electron-renderer/features/variables/VariablesView.tsx` |
| Timing-function curve preview | Easing variables render as a visual curve in the variables panel | CHANGELOG 0.1.10 |

**Not yet shipped in the style panel:**
- Raw CSS toggle (token ↔ raw CSS views) — Phase 1.7 of roadmap
- Variable chooser triggered by typing `var(` — Phase 1.8
- Fuzzy class suggestions across `src/` — Phase 1.8
- Nested selector authoring — Phase 1.8
- Undo while typing in style fields — Phase 1.8
- Responsive indicator dots on individual style property rows — Phase 2.3 (follow-ups.md)
- Dockable variables panel — Phase 2.1

### 2.3 Components, Props, and Reuse

| Feature | Detail | Source |
|---|---|---|
| Components panel with insert | Every `.astro` file under `src/components` is available; drag or double-click to insert; hover preview at 1440×810 viewport | `electron-renderer/features/components/PalettePanel.tsx` |
| Layouts panel with insert | Same drag-to-insert idea scoped to `src/layouts` | `electron-renderer/features/layouts/LayoutsPanel.tsx` |
| New component from panel | Create a new component file directly from the Components panel | CHANGELOG 0.1.14 |
| Convert to component | Right-click canvas selection → "Convert to component" (with rename); also works for layouts | CHANGELOG 0.1.24 |
| Unlink component | Revert a component or layout back to inline markup | `electron-renderer/features/components/PalettePanel.tsx` |
| Delete component | Delete a component file from its panel row | CHANGELOG 0.1.24 |
| Props panel (instance props) | Reads `interface Props` / `Astro.props` destructure; generates typed fields for text, number, boolean, array, enum, discriminated union, image, link | `electron-renderer/panels/PropsPanel.tsx`, `PropField.tsx` |
| Prop type catalogue | Searchable catalogue of types (Text, Number, Switch, Choice/literal union, List, Image, Link, Group…); braces toggle for free type expressions | CHANGELOG 0.1.24, `electron-renderer/panels/PropertyType.tsx` |
| Prop schema editor (left rail) | While a component or layout definition is open, a Prop Schema tab appears; add/rename/reorder/delete props; type catalogue; Options list for literal unions | `electron-renderer/panels/ComponentPropertiesPanel.tsx` |
| Project-wide prop rename | Renaming a prop updates every call site in the project | `electron-main/properties/propertyRename.ts`, CHANGELOG 0.1.24 |
| Restricted/advanced prop modes | Per-prop override, restricted, and advanced degrade paths | CHANGELOG 0.1.24 |
| Prop binding to data sources | Props, content, and loops can be bound to visible data sources via the bind mechanism | CHANGELOG 0.1.9 |
| Reorderable list props | Array-valued props edit as a draggable list UI | CHANGELOG 0.1.15 |
| Union-aware prop gating | Switching a discriminated union variant clears/restores props the other variants don't take | CHANGELOG 0.1.6 |
| Bare boolean attribute props | `disabled` and similar props read as "on" rather than unset | CHANGELOG 0.1.24 |
| `{…}` expression toggle | Any prop that can hold a JS expression gets a `{}` toggle between literal and code | CHANGELOG 0.1.9 |
| Inline content editing (Settings panel) | A node's children (text, marks, nested elements) are editable in the Settings panel | CHANGELOG 0.1.9, 0.2.5 |
| Markdown editing in CMS bodies | CMS entry bodies edit as Markdown rather than raw text | CHANGELOG 0.1.9 |
| Wrap/unwrap selection in a tag | Right-click → wrap/unwrap | CHANGELOG 0.1.15 |
| Prop schema override / advanced contract | Inherited override props keep non-name fields editable while blocking rename/delete | CHANGELOG 0.1.24 |
| `insertTargetFor` respects selection | Double-clicking a component/layout inserts at the correct container, not always the page root | CHANGELOG 0.2.7 |

**Not yet shipped for components/props:**
- Colour prop swatch on the instance panel — Phase 2.4
- Deprecated prop tagging — Phase 2.4
- Bind dot (create a prop from a canvas attribute/class/text node) — Phase 2.5
- Enum/Choice hover preview (render on canvas before committing) — Phase 2.6
- Package component libraries (npm packages as palette sources) — Phase 8.2
- Component insertion recipes — Phase 8.2
- Snippets (inline reusable markup, not full components) — Phase 6.3
- Presets (pre-configured element + style combos) — Phase 6.4

### 2.4 CMS and Content

| Feature | Detail | Source |
|---|---|---|
| Astro content collection browser | CMS panel lists all Astro content collections discovered from `content.config.ts` | `electron-renderer/features/cms/CmsPanel.tsx`, `CmsView.tsx` |
| Generic JSON/YAML/CSV CMS panel | Glob collections (one file per entry) and file collections (single-file, all entries) supported; custom collections shown read-only | CONTEXT.md, `electron-renderer/features/cms/ContentView.tsx` |
| Create / delete glob entries | The CMS panel supports creating new entries and deleting existing ones, with undo | CHANGELOG 0.2.0 |
| Schema-driven collection editor | `ContentView` uses the project's actual `content.config.ts` to enforce required/bounded/typed fields | `electron-renderer/features/cms/ContentView.tsx`, `electron-main/content/contentConfig.ts` |
| Zod schema introspection | `$ref` dereferencing, discriminated unions, cycle detection, minimal write-back; understands complex union types | `electron-main/content/contentConfig.ts`, docs/roadmap.md strength |
| Data bindings (loop source) | A loop's data field shows a chip to follow to the list it points at | CHANGELOG 0.1.10 |
| WordPress headless connector | Full setup wizard, CPT discovery, soft-disconnect, re-enable; at most one WP source per project in v1 | `electron-renderer/features/wordpress/WpWizard.tsx`, `electron-main/wp/` |
| WP content type browsing | Browse WP posts, pages, CPTs from the CMS panel; entry list with detail view | `electron-renderer/features/wordpress/WpCollectionView.tsx`, CHANGELOG 0.2.8 |
| ACF and plugin namespace support | WP collection entry detail view surfaces ACF fields, Yoast SEO, RankMath, and other plugin namespaces in labelled sections | `electron-renderer/features/wordpress/WpCollectionView.tsx` |
| Field inference from live WP data | "Infer from live data" button in the Fields tab calls `inferFieldSchema()` over the first batch of published entries | `electron-main/wp/wp.ts`, ADR-0017 |
| WP field mapping editor (Fields tab) | Full field-mapping editor: include/exclude checkboxes, type dropdown, Label/WP-key/Status per field, ACF/core namespace classification | `electron-renderer/features/wordpress/WpCollectionView.tsx`, ADR-0017 |
| Zod schema generation for WP collections | WP loader file includes generated Zod schema when a WP Collection Schema is present | `electron-main/wp/wpLoaderGenerator.ts` |
| Data Sources panel | "Data Sources" tab in Project Settings for managing WordPress source: add, edit, remove, refresh CPT list, read-only entry browser | `electron-renderer/features/data-sources/DataSourcesPanel.tsx` |
| Injected routes in Pages panel | Routes served by an Astro integration with no file (e.g., `@astrojs/sitemap`) are listed in the Pages panel | CHANGELOG 0.1.11, `electron-renderer/features/pages/PagesPanel.tsx` |
| Dynamic route preview | `[slug].astro` dynamic routes resolve real paths for preview | CHANGELOG 0.1.6 |

**Not yet shipped for CMS/content:**
- Sanity integration — Phase 5.2
- Rich text body editor (Tiptap WYSIWYG) — Phase 5.3
- Data workspace (schema management UI for explicit schema authoring) — Phase 5.4
- Native forms with submission backend — Phase 5.5
- Generic REST API data source — Phase 5.6
- SEO fields with dynamic token interpolation — Phase 5.7
- Super Import (ingest existing static HTML/CSS sites) — Phase 5.8
- HTML paste (convert fragments to blocks) — Phase 5.9
- Version history with restore-to-draft — Phase 5.10
- Scheduled publish — Phase 6.5
- CMS entry slug editing — noted gap in roadmap
- Visual loop/collection builder (source, filter, sort) — Phase 5.1

### 2.5 Design System

| Feature | Detail | Source |
|---|---|---|
| Three-tier token architecture | Primitive → Semantic → Component CSS custom-property cascade | `docs/design-system.md`, `electron-renderer/primitives/tokens/` |
| Primitive layer | Gray ramp, alpha whites/blacks, accent hues (blue, red, green, amber, purple, fuchsia, orange) | `electron-renderer/primitives/tokens/primitive.css` |
| Semantic layer | 60+ role-based tokens for surfaces, text, borders, status, selection; light/dark switching via `@media (prefers-color-scheme: light)` | `electron-renderer/primitives/tokens/semantic.css` |
| Component token layer (public theme API) | 115 tokens across 4 groups: Shell (16), Panels (36), Primitives/UI (54), Style panel (9); documented in `docs/theme-api/` | `electron-renderer/primitives/tokens/components/`, `docs/theme-api/` |
| Token documentation generation | `pnpm tokens:docs` generates `docs/theme-api/tokens.json` and per-group Markdown from inline CSS comments | `scripts/tokens-docs.mjs` |
| Token lint | `no-raw-colors` and `no-raw-scale-px` lint rules ban hex/rgb literals and raw `px` outside `primitive.css`; `widget-own-tokens` rule enforces widget stylesheets reference only their own component tokens | `electron-renderer/primitives/tokens/tokenLint.ts` |
| Design System panel | Project design-system editor with Colours, Typography, Spacing, and Preferences tabs. Shown when the project was created from the Atom Design System starter. The product name replaced Framework in 0.3.4. | `electron-renderer/features/design-system/FrameworkPanel.tsx`, `electron-renderer/primitives/tokens/framework-engine.ts` |
| Colour ramps | Shade, tint, and transparent variants with copy-variable affordances | `electron-renderer/features/design-system/FrameworkColorsTab.tsx` |
| Multiple typography scales | Multiple scales with t-shirt-size ring (25xs … 25xl) | `electron-renderer/features/design-system/FrameworkTypographyTab.tsx`, `electron-renderer/primitives/tokens/framework-engine.ts` |
| Spacing scale editor | Spacing scale editor backed by the same framework engine | `electron-renderer/features/design-system/FrameworkSpacingTab.tsx` |
| Preferences-first tab layout | Design System panel opens to the Preferences tab; action toasts on save | CHANGELOG 0.1.24 |
| VSCode 2026 default palette | App UI aligned to VSCode 2026 light/dark palettes | CHANGELOG 0.1.24 |
| VSCode-style user theming (planned) | Three-tier architecture was deliberately designed to enable this; component token layer is the public API | `docs/follow-ups.md` |

**Not yet shipped for design system:**
- Switchable token modules (SiteReal has 18; AtomCrafter has the architecture ready but no module UI) — Phase 6.2
- Motion, Effects, Overlays, Buttons, Forms, Navigation, Cards, States token modules — Phase 6.2
- Snippets and presets — Phases 6.3, 6.4

### 2.6 Code Editing — IDE Mode and Code Dock

| Feature | Detail | Source |
|---|---|---|
| IDE mode (Monaco) | Full code editor surface toggled with ⌘\ (UI label: "Code"); Visual ↔ IDE toggle in the title bar | `electron-renderer/features/ide/IdeShell.tsx`, CHANGELOG 0.2.0 |
| File tree | Project explorer: entire project on disk (minus gitignore, `node_modules`, `.git`); single-click open; create/rename/delete from toolbar; resizable; indent guides; expand/collapse-all | `electron-renderer/features/ide/IdeFileTree.tsx`, CHANGELOG 0.2.0 |
| Monaco editor tabs | Open buffers; tab strip with dirty indicator; `⌘S` saves active buffer; session persists across app restarts | `electron-renderer/features/ide/IdeTabStrip.tsx`, CHANGELOG 0.2.0 |
| Apply-on-exit sync | Leaving IDE mode prompts Apply (write dirty buffers, reload page model) or Discard; `⌘S` writes to disk without leaving IDE | ADR-0013 |
| Astro frontmatter syntax highlighting | Dedicated mixed-language highlighting distinguishing TypeScript frontmatter from HTML template | CHANGELOG 0.2.0 |
| Cmd+click import navigation | Jump to any imported file (ES imports, CSS `@import`, Sass `@use`, CommonJS `require`, tsconfig aliases) | CHANGELOG 0.2.0, `electron-renderer/features/ide/importLinkProvider.ts` |
| Problems panel (⌘⇧M) | Lists all Monaco diagnostics for the active file; HTML and `.astro` unclosed/mismatched tags checked additionally | CHANGELOG 0.2.0, `electron-renderer/features/ide/IdeProblemsPanel.tsx` |
| IDE session state | Ordered open tab paths, active path, and File tree width persisted in `localStorage` per project | `electron-renderer/features/ide/ideSessionStorage.ts`, ADR-0013 |
| Code dock | Bottom-panel accordion for Frontmatter, HTML, CSS, JS panes — live CodeMirror editors bound to the selected component; single-editor with staged apply; Cmd+click import navigation; edit-target chip | `electron-renderer/features/code/`, CHANGELOG 0.1.27 |
| Embedded terminal (⌘J) | Full node-pty xterm.js terminal docked at the bottom of the window; multiple tabs; resize handle | `electron-renderer/features/terminal/TerminalDock.tsx`, `TerminalPane.tsx`, CHANGELOG 0.1.15 |
| Drag-to-scrub on numeric fields | LiveInput drag-scrub on all numeric fields app-wide | CHANGELOG 0.1.15 |
| Markdown page editing | `.md`/`.mdx` files parsed into the same node model and serialized back byte-identical | CHANGELOG 0.1.6 |

### 2.7 Keyboard Shortcuts and Command System

| Feature | Detail | Source |
|---|---|---|
| Shortcut registry | Single shared registry (`shared/shortcuts/registry.ts`) readable from both main process and renderer; commands, not combinations; `CATEGORIES`, `BY_ID`, `acceleratorFor` | `shared/shortcuts/registry.ts` |
| Registry validation | Duplicate id check, unknown category check, scope-term-polarity check, unparseable accelerator check, Shift/Alt constraint checks, platform-aware collision detection | `electron-renderer/shortcuts/validateRegistry.ts` |
| Declaration lint | Regex-based source scanner enforcing every `window.addEventListener('keydown')` carries a `// global-shortcut:`, `// widget-local:`, or `// key-relay:` marker comment | `electron-renderer/shortcuts/declarationLint.ts`, ADR-0005 |
| Keyboard matcher | Single seam resolving whether a keypress belongs to a command; `matchEvent(e, appMode)` + `commandIsActive(id, target, mode)`; `e.code` for letter/digit, `e.key` for Alt/Option-modified | `electron-renderer/shortcuts/matcher.ts`, ADR-0004 |
| Focus context predicates | `isInTextField`, `isInCodeEditor`, `isOnActivatable` — shared module used by both the matcher and widget-local handlers | `electron-renderer/shortcuts/focus-context.ts`, ADR-0006 |
| Canvas key relay | Canvas iframe forwards keypresses to the app's `document`; the relay carries no binding of its own | `frame/morphClient.ts`, ADR-0007 |
| Escape precedence by scope | Three handlers share `Escape` legitimately, separated by app mode (modal > drilled-in > preview) | ADR-0003 |
| Shortcuts panel (⌘/) | In-app dialog listing every registry command, grouped by category, filterable; read-only, launches nothing | `electron-renderer/panels/ShortcutsPanel.tsx` |
| Shortcut tooltips | Two-stage tooltip (label+keycap immediately; description after longer dwell) on hover/focus of shortcut-bound controls | `electron-renderer/shortcuts/ShortcutTooltip.tsx` |
| Command Palette (⌘K) | Searchable list of every registered command built on `CommandRegistry`; Wave 1 handlers wired (15 store-backed ids) | `electron-renderer/shortcuts/CommandPalette.tsx`, `commandRegistry.ts`, CHANGELOG 0.2.0 |
| Wave 1 command handlers | 15 commands wired via `registerWaveOneHandlers` including toggles for all major panels | `electron-renderer/shortcuts/waveOneHandlers.ts` |

### 2.8 Git and Publishing

| Feature | Detail | Source |
|---|---|---|
| GitChip (branch chip) | Title-bar chip showing current branch and dirty/clean state; dropdown for branch switch/create, commit, push, publish | `electron-renderer/panels/GitChip.tsx` |
| Branch switch and creation | Branch switcher with branch creation from the chip dropdown | CHANGELOG 0.1.11 |
| Commit and push | Commit dialog and push from inside the app | CHANGELOG 0.1.1 |
| GitHub publish flow | Publishes a new repo via the `gh` CLI; name/privacy selection; OAuth handled entirely by `gh` | `electron-renderer/panels/PublishModal.tsx` |
| Merge conflict resolution modal | Per-hunk ours/theirs/merged picks; file list; resolve modal | `electron-renderer/panels/MergeConflictModal.tsx`, `gitConflictModel.ts`, CHANGELOG 0.1.24 |
| SwitchBranchModal | Switching branches with uncommitted changes shows a guard modal instead of failing silently | `electron-renderer/panels/SwitchBranchModal.tsx`, CHANGELOG 0.1.24 |
| History panel | Commit timeline with branch-aware view; human vocabulary ("You changed Home and 2 other pages") | `electron-renderer/panels/HistoryPanel.tsx` |
| Copy selection as file:line (⇧⌘C) | Copies the selected element's file and line reference — the "Tell an AI" affordance | CHANGELOG 0.1.5, `electron-renderer/shortcuts/waveOneHandlers.ts` |
| File watcher for external edits | External editor saves are detected via the app's own file watcher and trigger a preview re-check | CHANGELOG 0.1.19 |

**Not yet shipped for git/publishing:**
- Direct deploy (Vercel, Netlify, Cloudflare, FTP/SFTP/SSH) — Phase 3
- OS keychain credential storage — Phase 3.6
- Incremental deploy (changed files only) — Phase 3
- Pull-request publishing workflow — Phase 3.7
- Advanced publish hooks — Phase 3.8
- Incoming-changes check before publish — Phase 3.9
- External editor bidirectional sync (canvas reflects external edits live) — Phase 1.2

### 2.9 Onboarding, Tours, and UI Shell

| Feature | Detail | Source |
|---|---|---|
| Welcome screen | Recent project list; two new-project flows (Lumos starter, `npm create astro`) | `electron-renderer/app/welcome/WelcomeScreen.tsx` |
| Close Project (⇧⌘W) | File > Close Project returns to the welcome screen without quitting | CHANGELOG 0.1.18 |
| UI tours — coach marks | In-app tour system with coach mark cards, gradient highlight ring, auto-opening panels | `electron-renderer/features/tours/`, `electron-renderer/client/tours/`, CHANGELOG 0.1.26 |
| Six named tours | "Getting Started" tour is fully populated; "Styling & Design Tokens", "Code & Customisation", "Content & CMS", "Assets & Media", "Git & Version Control" tours are defined but have no steps yet | `shared/tours/tours.ts` |
| Tours menu | Compass-icon menu in the app chrome launches or continues a tour | `electron-renderer/primitives/ui/ToursMenu.tsx` |
| Auto-updater | `electron-updater` checks for updates from `apexshift/atom-crafter-releases`; signed/notarized builds use Squirrel; unsigned builds show a dialog linking to GitHub releases | `electron-main/app/main.ts`, docs/release-housekeeping.md |
| Light/dark theme | CSS `@media (prefers-color-scheme: light)` automatic switching; no JS infrastructure; no manual override toggle yet | `electron-renderer/primitives/tokens/semantic.css`, docs/follow-ups.md |
| Integrations panel | Lists Astro integrations configured in `astro.config.mjs`; dev-server-required flag | `electron-renderer/panels/IntegrationsPanel.tsx`, CHANGELOG 0.2.0 |
| Site Map panel | Top-level tree view of every page and route in the project | `electron-renderer/panels/SiteMapPanel.tsx`, CHANGELOG 0.2.0 |
| WCAG AA accessibility | Full WCAG AA audit and fixes across style panel, manager panels, app chrome | CHANGELOG 0.2.0 |
| Sound scope | Sound affordance infrastructure | `electron-renderer/primitives/ui/sound.ts`, `soundScope.tsx` |

### 2.10 AI and Integrations

| Feature | Detail | Source |
|---|---|---|
| "Tell an AI" (⇧⌘C) | Copies selected element as a `file:line` reference for pasting into an AI coding tool | CHANGELOG 0.1.5, docs/roadmap.md |

**Not yet shipped for AI/MCP:**
- MCP server (builder ops as structured MCP tools) — Phase 4.1
- AI chat panel (multi-provider, vision, voice) — Phase 4.2
- TypeScript language service in the script editor — Phase 4.3

### 2.11 Publishing and Deploy

| Feature | Detail | Source |
|---|---|---|
| GitHub publish via `gh` CLI | Publish a new repo to GitHub from inside the app | `electron-renderer/panels/PublishModal.tsx` |

**Not yet shipped:**
- Direct deploy to Vercel, Netlify, Cloudflare Pages/Workers, FTP, SFTP, SSH — Phase 3
- OS keychain credential storage — Phase 3.6
- Incremental deploy — Phase 3
- Publish provider autodiscovery — Phase 3.2

### 2.12 Distribution and Pricing

| Item | Detail | Source |
|---|---|---|
| Platforms | macOS (signed, notarized, universal binary DMG/ZIP) and Windows (signed NSIS x64) | `package.json` electron-builder config |
| Distribution | GitHub Releases (`apexshift/atom-crafter-releases`); auto-updater on both platforms | docs/release-housekeeping.md |
| Licence | Proprietary / UNLICENSED (Apex Shift Ltd and Aaron Smyth, per `LICENSE`) | `package.json` |

**Not yet present:**
- Linux support — Phase 8.5
- CLI/browser mode (`npx atom-crafter`) — Phase 8.6
- Pricing model (trial/yearly/lifetime) — Phase 8.7

---

## 3. UX / UI Observations

### 3.1 Navigation and Onboarding

- **Project model:** open a folder. The Astro repo is the project; no proprietary project file format beyond `.atomcrafter/` configuration files.
- **Welcome screen** provides recent projects and two new-project flows. First launch auto-starts the "Getting Started" tour — a gradient-highlighted coach mark sequence.
- **Mode toggle** (Visual | Code) in the title bar provides the top-level navigation between the visual canvas and the Monaco IDE. Clear, permanent affordance.
- **Tours** are architecturally solid (engine, completion tracking, `altTarget` fallback) but five of the six named tours have no steps yet, limiting guided onboarding beyond the basics.
- **Close Project** (⇧⌘W) allows returning to the welcome screen without quitting — a gap that existed until 0.1.18 and was noticeable.

### 3.2 Panel Layout

- **Three-column layout:** left rail (pages/palette/navigator/CMS/assets/variables/framework), canvas centre, right inspector (style + settings + props + prop schema).
- **Left rail tabs** are icon-only with keyboard shortcuts and shortcut tooltips.
- **Bottom dock** is shared by the Terminal and Code dock, with a draggable resize handle. The terminal and code dock are mutually exclusive in the bottom slot.
- **Code dock** provides per-component pane editing (Frontmatter, HTML, CSS, JS) without leaving Visual mode — a middle ground between the full IDE and pure visual editing.
- **Style panel** is the most complex panel: a selector chip, source/provenance system, responsive breakpoint awareness, and a large set of CSS property sections. The panel is well-factored through `useStyleStore` (ADR-0010) and `StylePanelContext` (ADR-0011).
- **Command Palette (⌘K)** was added in 0.2.0 and is backed by a proper `CommandRegistry` with phased handler wiring. Wave 1 is complete; Waves 2–3 (dock/preview and editing commands) are pending.
- Panels are **not undockable** (floating panels is a noted roadmap gap vs. Instatic).
- **No URL-deep-linkable workspace state** (noted gap vs. Instatic).

### 3.3 Canvas Workflow

- Selection feels snappy because canvas clicks are hit-tested by cursor position, not DOM event target — fixing the common carousel/slider pointer-capture problem.
- The patch-based DOM update (0.1.8) eliminates reload flicker for most edits, preserving scroll, dropdowns, and animations.
- The multi-breakpoint "All" view is unique: all breakpoints visible simultaneously in a pannable/zoomable canvas rather than one at a time.
- **No canvas inline text editing.** Text edits must go through the Settings panel content field or the code dock — this is the most visible daily-use gap vs. Stacki and Instatic.
- **No canvas interaction toggle.** Testing navigation flows requires leaving the builder.

### 3.4 Keyboard Shortcut System

The shortcut system is unusually mature for this stage:
- A formal registry with collision detection, scope terms, and platform-aware validation.
- A declaration lint that enforces every `keydown` listener is marked as `global-shortcut`, `widget-local`, or `key-relay`.
- A canvas key relay that forwards keypresses from the preview iframe without claiming any binding.
- A shortcuts panel (⌘/) listing every command.
- Shortcut tooltips on all major controls.

The Command Palette (⌘K) is the latest addition and complements the shortcuts panel: the panel is read-only reference; the palette is searchable invocation. The two are intentionally distinct (`electron-renderer/shortcuts/README.md`).

The main gap is `CommandRegistry` wave coverage: Wave 1 wires 15 store-backed commands; dock/preview and canvas editing commands are not yet wired, so selecting them from the palette is a no-op. This is an acknowledged phased rollout, not a bug.

### 3.5 Code-Editing Ergonomics

The dual-mode approach (Visual ↔ IDE) is well-considered. Apply-on-exit (ADR-0013) is an honest v1 contract: Monaco buffers are authoritative in IDE mode, and the boundary is explicit. The alternative — live bidirectional sync — is deferred until the template codec is proven robust under partial edits.

The code dock (Visual mode, bottom panel) is the right place for quick per-component edits that don't warrant switching modes. Cmd+click import navigation is available in both surfaces.

The embedded terminal (node-pty + xterm) means users rarely need to leave the app for `astro add`, `pnpm install`, or one-off commands.

### 3.6 Git Workflow

The git surface is designed for solo developers and small teams with no git vocabulary. The History panel deliberately uses plain-language descriptions. The merge conflict modal (per-hunk ours/theirs/merged) is the most granular conflict UI among all audited competitors.

The main gap is **no direct deploy**: every publish flow goes through `git push` to GitHub and then relies on external CI/CD. This is a significant friction point for clients who want one-button publishing.

### 3.7 WordPress Connector UX

The WP connector (shipped fully in 0.2.8 via the `feature/wp-headless-connector` PR) is the most detailed external data source integration in any Astro-native builder. The setup wizard handles CPT discovery and content type selection. The Data Sources panel handles day-to-day management. The CMS panel surfaces the same WP collections for content browsing. The Fields tab provides field-level type inference and ACF namespace classification.

The v1 constraint of **public-only REST API** (no auth) limits it to publicly accessible WordPress sites; private or authenticated endpoints are a follow-on.

---

## 4. Differentiators vs Competitors

| Differentiator | Description | Competitors |
|---|---|---|
| Prop schema editor with project-wide rename | Rename a component prop and every call site updates; type catalogue; restricted/advanced modes; literal-union options editor | Stacki has parity; SiteReal/Instatic do not |
| WordPress field mappings + ACF namespace | Field-level type inference from live WP REST data; ACF/core namespace classification; CPT denylist; Zod schema generation from live entries | No competitor ships this depth |
| Per-hunk merge conflict resolution | The merge conflict modal resolves at hunk granularity (ours/theirs/merged per hunk), not just file level | Instatic has site-level branch merge; Stacki has merge review; none match per-hunk granularity |
| Embedded terminal | Full `node-pty` + `xterm.js` terminal inside the app | Stacki Desktop only; SiteReal/Instatic absent |
| Astro Zod schema introspection | `$ref` dereferencing, discriminated unions, cycle detection; writes back minimal diffs to preserve hand-authored schema | No competitor documented at this depth |
| Three-tier token spec + public theme API | Primitive → semantic → component with 115 tokens, semver-tracked, auto-generated docs | SiteReal has 18 switchable modules; Stacki/Instatic thinner |
| Formal shortcut registry with lint | Collision detection, scope terms, declaration lint, canvas key relay, `⌘/` panel + `⌘K` palette | No competitor has an equivalent formal system |
| Multi-breakpoint simultaneous view | All breakpoints visible side by side ("All" mode) in a pannable/zoomable canvas | SiteReal ships this; Stacki/Instatic are one-at-a-time switchers |
| Zero-runtime output | No AtomCrafter runtime in the deployed site; the output is vanilla Astro | Same as SiteReal; Stacki adds interactive runtime scripts |
| Project-owned breakpoints | Breakpoints written to disk (`.atomcrafter/breakpoints.json`); any breakpoint can be base; pauseable breakpoints | SiteReal/Stacki/Instatic have fixed or less configurable breakpoint sets |
| Patch-based DOM update | Diffs and patches the preview DOM in place for most edits — no iframe reload flicker | No competitor documents the same mechanism |
| ADR-driven architecture | 17 Architecture Decision Records documenting every non-obvious decision; formal `CONTEXT.md` glossary; prevents terminology drift across contributor sessions | No competitor makes this public |

---

## 5. Gaps and Unknowns

The following are confirmed gaps or partial features, cross-referenced with `docs/follow-ups.md`,
`docs/roadmap.md`, and ADRs.

### 5.1 Daily-use editing gaps (high visibility)

| Gap | Status | Reference |
|---|---|---|
| Canvas inline text editing (double-click) | Shipped in 0.2.9 | Dynamic `{expr}` text stays source-only |
| Canvas interaction toggle | On main, not in a release | Roadmap Phase 1.3 |
| External editor bidirectional sync | Dropped | IDE mode is the editing surface |
| Multi-select (apply class to multiple elements) | On main, not in a release | Roadmap Phase 1.6 |
| Column guides overlay | On main, not in a release | Roadmap Phase 1.4 |
| Pseudo-element layers (::before/::after in navigator) | On main, not in a release | Roadmap Phase 1.5 |

### 5.2 Style panel depth

| Gap | Status | Reference |
|---|---|---|
| Raw CSS toggle (token ↔ raw CSS views) | Not shipped | Roadmap Phase 1.7 |
| Variable chooser (live preview, context-filtered) | Not shipped | Roadmap Phase 1.8 |
| Fuzzy class suggestions across `src/` | Not shipped | Roadmap Phase 1.8 |
| Nested selector authoring | Not shipped | Roadmap Phase 1.8 |
| Undo while typing in style fields | Not shipped | Roadmap Phase 1.8 |
| Responsive indicator dots on individual style property rows | Shipped in 0.3.0 | Style Signals and magenta property-row dots |
| Dockable variables panel | Not shipped | Roadmap Phase 2.1 |

### 5.3 Deploy pipeline

| Gap | Status | Reference |
|---|---|---|
| Direct deploy (Vercel, Netlify, Cloudflare, FTP/SFTP/SSH) | Not shipped | Roadmap Phase 3 |
| OS keychain credential storage | Not shipped | Roadmap Phase 3.6 |
| Incremental deploy | Not shipped | Roadmap Phase 3 |
| Provider autodiscovery | Not shipped | Roadmap Phase 3.2 |
| Advanced publish hooks | Not shipped | Roadmap Phase 3.8 |
| Incoming-changes check before publish | Not shipped | Roadmap Phase 3.9 |

### 5.4 AI and MCP

| Gap | Status | Reference |
|---|---|---|
| MCP server | Not shipped | Roadmap Phase 4.1 |
| AI chat panel | Not shipped | Roadmap Phase 4.2 |
| TypeScript language service in script editor | Not shipped | Roadmap Phase 4.3 |

### 5.5 CMS expansion

| Gap | Status | Reference |
|---|---|---|
| Sanity integration | Not shipped | Roadmap Phase 5.2 |
| Rich text body editor (Tiptap WYSIWYG) | Not shipped | Roadmap Phase 5.3 |
| Data workspace (schema management UI) | Not shipped | Roadmap Phase 5.4 |
| Native forms with submission backend | Not shipped | Roadmap Phase 5.5 |
| Generic REST API data source | Not shipped | Roadmap Phase 5.6 |
| SEO fields with dynamic token interpolation | Not shipped | Roadmap Phase 5.7 |
| Super Import | Not shipped | Roadmap Phase 5.8 |
| HTML paste | Not shipped | Roadmap Phase 5.9 |
| Version history with restore-to-draft | Not shipped | Roadmap Phase 5.10 |
| Visual loop/collection builder | Not shipped | Roadmap Phase 5.1 |
| CMS entry slug editing | Not shipped | Roadmap gap table |

### 5.6 Design system modules

| Gap | Status | Reference |
|---|---|---|
| Switchable token modules (like SiteReal's 18) | Architecture ready, no module UI or additional modules | Roadmap Phase 6.2; `docs/follow-ups.md` VSCode-style theming |
| Motion, Effects, Overlays, Buttons, Forms, Nav, Cards, States modules | Not shipped | Roadmap Phase 6.2 |
| Snippets and presets | Not shipped | Roadmap Phases 6.3, 6.4 |

### 5.7 Distribution

| Gap | Status | Reference |
|---|---|---|
| Linux support | Not shipped | Roadmap Phase 8.5 |
| CLI/browser mode (`npx atom-crafter`) | Not shipped | Roadmap Phase 8.6 |
| Pricing model | Not present (proprietary; commercial terms TBD) | Roadmap Phase 8.7 |
| Hosted Studio | Not shipped | Roadmap Phase 8.4 |

### 5.8 Collaboration

| Gap | Status | Reference |
|---|---|---|
| Real-time CRDT co-editing (Yjs) | Not shipped | Roadmap Phase 7.1 |
| Cursor presence and chat | Not shipped | Roadmap Phase 7.2 |
| Site branches + 3-way visual merge | Not shipped | Roadmap Phase 7.3 |
| RBAC, 2FA, audit log | Not shipped | Roadmap Phases 7.4, 7.5 |

### 5.9 Deferred decisions (follow-ups.md)

| Item | Trigger |
|---|---|
| `nativeTheme` IPC override for JS-side theme awareness | If a canvas tool needs theme-aware colours or a manual override toggle is requested |
| VSCode-style user theming UI | When the component token layer is stable and fully documented (pre-1.0.0 caveat applies) |
| Responsive control indicator display-mode configurability | If users ask for Bricks-style modes (any value set / non-base differs / all controls / off) |
| Tour step Markdown renderer | If a future tour step needs inline formatting (`**⌘E**`) that plain text can't express |
| Central command registry (VS Code pattern) | After panel architecture overhaul (#416) lands; `CommandRegistry` Wave 1 is the interim step |

---

## 6. Release Timeline and Maturity

| Version | Released | Milestone |
|---|---|---|
| 0.1.1 | 2026-07-30 | Initial release as "Stacki" — pages, layouts, components, props, live preview, git + gh CLI |
| 0.1.3 | 2026-07-30 | Visual style panel, CMS panel |
| 0.1.4 | 2026-08-03 | Global undo/redo stack; outlines in islands and fragments |
| 0.1.5 | 2026-08-03 | Hit-test cursor-based canvas click resolution; embedded terminal |
| 0.1.6 | 2026-08-12 | Markdown page editing; dynamic routes; `astro:assets` Image/Picture insert; rebuilt props panel |
| 0.1.7 | 2026-08-13 | Loops without parens; smarter prop fields |
| 0.1.8 | 2026-08-15 | Patch-based DOM update (no iframe reload) |
| 0.1.11 | 2026-08-18 | Branch switching/creation; Lumos starter; computed colours; loop data chip |
| 0.1.13 | 2026-08-19 | Layer visibility toggle; CSS transforms dedicated controls |
| 0.1.14 | 2026-08-21 | New component from panel |
| 0.1.15 | 2026-08-23 | 30-commit release: nested component folders; asset delete; drag-to-scrub numeric fields; list-typed props UI; undo/redo for variables panel; embedded terminal launch |
| 0.1.16 | 2026-08-24 | Animated outline tracking; deleting an element prunes dead frontmatter imports |
| 0.1.18 | 2026-08-24 | Close Project (⇧⌘W) |
| 0.1.19 | 2026-08-24 | Preview updates from app's own file watcher (external edit detection) |
| 0.1.24 | 2026-09-30 | Full TypeScript conversion; design token system (three-tier); rebranding Stacki → AtomCrafter; shortcut registry; code dock; Framework panel; breakpoint system rebuilt; ComponentPropertiesPanel; merge conflict modal; CI pipeline rebuild |
| 0.1.26 | 2026-10-01 | UI tours / coach marks |
| 0.1.27 | 2026-10-06 | Code dock: single-editor with staged apply; Cmd+click import navigation |
| 0.2.0 | 2026-10-31 | Monaco IDE mode (⌘\); file tree; Problems panel; Astro Islands/slots visualisation; Command Palette (⌘K); Integrations panel; Site Map panel; CMS create/delete entries; WCAG AA pass |
| 0.2.1 | 2026-11-01 | Critical launch fix: TypeScript compiler packaged correctly |
| 0.2.5 | 2026-11-03 | Attributes panel autoFocus fix; inline content (headings, anchors) persisted correctly |
| 0.2.6 | 2026-11-03 | Command Palette handler gap closed (CMD+Enter focus class field) |
| 0.2.7 | 2026-11-03 | Component double-click insertion respects selection context |
| 0.2.8 | 2026-11-04 | WordPress headless connector (full: wizard, CPT discovery, field inference, ACF support, Zod schema generation, Fields tab, Data Sources panel) |

**Cadence:** 29 tagged versions across roughly 97 days (2026-07-30 to 2026-11-04). Two substantial milestones: 0.1.24 (rebrand + TS conversion + design system) and 0.2.0 (IDE mode + command palette). The pace has slowed from daily releases in the 0.1.x series to fewer, larger releases in 0.2.x, suggesting the project is shifting from rapid exploration to consolidation.

**Maturity:** pre-1.0.0. The codebase is architecturally mature for its age — formal ADRs, TypeScript throughout, Vitest test suite, CI pipeline, declaration lint, token lint. The UI is production-quality in the areas it covers. The main maturity gap is breadth: approximately 55% of the capabilities in the roadmap baseline gap summary are unshipped.

---

## 7. Summary Table: Capability Status

Based on the ~80 capabilities tracked in `docs/roadmap.md`.

### Canvas and Editing

| Capability | Status |
|---|---|
| Visual canvas with live Astro dev preview | ✅ shipped |
| Patch-based DOM updates (no reload flicker) | ✅ shipped |
| Multi-breakpoint side-by-side canvas | ✅ shipped |
| Project-owned breakpoint definitions | ✅ shipped |
| Dual-mode visual ↔ code (Monaco) with ⌘\ | ✅ shipped |
| External editor bidirectional sync | ❌ not shipped |
| Canvas inline text editing (double-click) | ❌ not shipped |
| Canvas interaction toggle (click links freely) | ❌ not shipped |
| Column guides overlay | ❌ not shipped |
| Pseudo-element layers (::before/::after in navigator) | ❌ not shipped |
| Multi-select (apply class to multiple elements) | ✅ on main, not in a release |
| Panel undocking (floating panels) | ❌ not shipped |
| URL-deep-linkable workspace state | ❌ not shipped |

### Style Panel

| Capability | Status |
|---|---|
| Style panel with CSS property sections | ✅ shipped |
| Responsive indicator on breakpoint buttons | ✅ shipped |
| Grid editor pop-up | ✅ shipped (GridControls.tsx) |
| Easing / clip-path visual editors | ✅ shipped (EasingEditor.tsx, clip-path/) |
| Gradient and shadow visual editors | ✅ shipped |
| Raw CSS toggle (token ↔ raw CSS views) | ❌ not shipped |
| Variable chooser (live preview, context-filtered) | ❌ not shipped |
| Fuzzy class suggestions across `src/` | ❌ not shipped |
| Nested selector authoring | ❌ not shipped |
| Undo while typing in style fields | ❌ not shipped |
| Responsive indicator dots on style properties | ❌ not shipped |
| Dockable variables panel | ❌ not shipped |

### Components and Props

| Capability | Status |
|---|---|
| Props panel (type-inferred from interface Props) | ✅ shipped |
| Prop schema editor (rename across call sites) | ✅ shipped |
| Type catalogue (Text, Number, Switch, Choice…) | ✅ shipped |
| Reorderable list props UI | ✅ shipped |
| `{}` expression toggle on props | ✅ shipped |
| Colour prop swatch on instance panel | ❌ not shipped |
| Deprecated prop tagging | ❌ not shipped |
| Bind dot (create props from canvas attribute/class) | ❌ not shipped |
| Enum/Choice hover preview (live canvas preview) | ❌ not shipped |
| Package component libraries (npm as palette source) | ❌ not shipped |
| Component insertion recipes | ❌ not shipped |
| Snippets (inline reusable markup) | ❌ not shipped |
| Presets (pre-configured element + style combos) | ❌ not shipped |

### Loops and Data Binding

| Capability | Status |
|---|---|
| Astro Content Collections (Zod, discriminated unions) | ✅ shipped |
| Loop data source chip (follow to list) | ✅ shipped |
| Visual loop/collection builder (source, filter, sort) | ❌ not shipped |

### CMS and Content

| Capability | Status |
|---|---|
| Generic JSON/YAML/CSV CMS panel | ✅ shipped |
| Create/delete glob collection entries | ✅ shipped |
| WordPress headless (REST, CPT, ACF, Zod inference) | ✅ shipped |
| Sanity integration | ❌ not shipped |
| Rich text body editor (WYSIWYG) | ❌ not shipped |
| Data workspace (schema management UI) | ❌ not shipped |
| Native forms with submission backend | ❌ not shipped |
| Generic REST API data source | ❌ not shipped |
| CMS entry slug editing | ❌ not shipped |
| Super Import (ingest existing static sites) | ❌ not shipped |
| HTML paste (convert fragments to blocks) | ❌ not shipped |
| Version history with restore-to-draft | ❌ not shipped |
| Scheduled publish | ❌ not shipped |
| SEO fields with dynamic token interpolation | ❌ not shipped |

### Design System

| Capability | Status |
|---|---|
| Three-tier token spec (primitive/semantic/component) | ✅ shipped |
| Design System panel (colour, typography, spacing) | ✅ shipped |
| Public theme API with generated docs | ✅ shipped |
| Light/dark theme via CSS media query | ✅ shipped |
| Switchable token modules (8+ categories) | ⚠️ partial (architecture shipped; module UI and additional modules not yet built) |
| Motion/effects/overlay/button/form/nav modules | ❌ not shipped |

### Pages and Assets

| Capability | Status |
|---|---|
| Pages panel (browse, create, delete, nested routes) | ✅ shipped |
| Dynamic route preview | ✅ shipped |
| Markdown page editing | ✅ shipped |
| Injected route listing | ✅ shipped |
| Site Map panel | ✅ shipped |
| Integrations panel | ✅ shipped |
| Assets browser (dual-scope: src/ and public/) | ✅ shipped |
| Asset delete (move to trash) | ✅ shipped |
| Page rename with link updates | ❌ not shipped |
| Page/folder drag-reorder | ❌ not shipped |
| Bulk WebP/AVIF asset conversion | ❌ not shipped |
| Automatic image optimisation (srcset, BlurHash) | ❌ not shipped |
| npm Dependencies panel (in-editor) | ❌ not shipped |

### AI and MCP

| Capability | Status |
|---|---|
| "Tell an AI" (⇧⌘C file:line pointers) | ✅ shipped |
| MCP server (builder ops as structured tools) | ❌ not shipped |
| AI chat panel (multi-provider, vision, voice) | ❌ not shipped |
| TypeScript language service in script editor | ❌ not shipped |

### Deploy and Publishing

| Capability | Status |
|---|---|
| Git + gh CLI integration | ✅ shipped |
| Per-hunk merge conflict resolution UI | ✅ shipped |
| Branch switch/create/commit/push from app | ✅ shipped |
| GitHub publish (new repo via gh CLI) | ✅ shipped |
| Pull-request publishing workflow | ❌ not shipped |
| Publish provider autodiscovery | ❌ not shipped |
| Direct deploy — Vercel | ❌ not shipped |
| Direct deploy — Netlify | ❌ not shipped |
| Direct deploy — Cloudflare Pages/Workers | ❌ not shipped |
| Direct deploy — FTP/SFTP/SSH | ❌ not shipped |
| OS keychain credential storage | ❌ not shipped |
| Incremental deploy (changed files only) | ❌ not shipped |
| Advanced publish hooks (pre/post scripts) | ❌ not shipped |
| Incoming-changes check before publish | ❌ not shipped |

### Collaboration

| Capability | Status |
|---|---|
| Real-time CRDT co-editing (Yjs) | ❌ not shipped |
| Cursor presence and chat | ❌ not shipped |
| Selection sharing between editors | ❌ not shipped |
| Site branches + 3-way merge review | ❌ not shipped |
| Role-based access control | ❌ not shipped |
| TOTP 2FA | ❌ not shipped |
| Audit log | ❌ not shipped |

### Distribution and Extensibility

| Capability | Status |
|---|---|
| macOS (signed, notarized, universal) | ✅ shipped |
| Windows (signed NSIS) | ✅ shipped |
| Auto-updater (electron-updater) | ✅ shipped |
| Linux support | ❌ not shipped |
| CLI/browser mode (npx) | ❌ not shipped |
| Pricing model (trial/yearly/lifetime) | ❌ not shipped |
| Plugin system (sandboxed, SDK + CLI) | ❌ not shipped |
| Hosted Studio (cloud-hosted builder) | ❌ not shipped |

### Keyboard Shortcuts and Commands

| Capability | Status |
|---|---|
| Formal shortcut registry with collision detection | ✅ shipped |
| Shortcuts panel (⌘/) | ✅ shipped |
| Shortcut tooltips on controls | ✅ shipped |
| Command Palette (⌘K) | ✅ shipped |
| CommandRegistry Wave 1 handlers (15 commands) | ✅ shipped |
| CommandRegistry Waves 2–3 (dock/preview/editing) | ❌ not shipped |
| Declaration lint enforcing listener markers | ✅ shipped |
| Canvas key relay (no binding claimed) | ✅ shipped |

### Onboarding and UI Shell

| Capability | Status |
|---|---|
| Welcome screen with recent projects | ✅ shipped |
| In-app UI tours with coach marks | ✅ shipped (Getting Started tour complete; 5 other tours defined with no steps) |
| WCAG AA accessibility | ✅ shipped |
| Embedded terminal (node-pty + xterm) | ✅ shipped |

---

*All file-path citations above refer to the `apexshift/atom-crafter` repository at HEAD (v0.2.8).
ADR numbers refer to `docs/adr/0001` – `docs/adr/0017`. Competitor references refer to
`docs/competitive/sitereal-audit.md`, `docs/competitive/stacki-audit.md`, and
`docs/competitive/instatic-audit.md`. Roadmap phase references refer to `docs/roadmap.md`.*
