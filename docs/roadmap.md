# AtomCrafter — Competitive Parity Roadmap

**Updated:** 2026-11-27  
**Reference competitors:**
- [SiteReal v1.0.1](https://sitereal.app/) → `docs/app/competitive-benchmarks/sitereal-audit.md`
- [Stacki v1.0.7](https://github.com/flowtricks/stacki) → `docs/app/competitive-benchmarks/stacki-audit.md`
- [Instatic v0.0.21](https://github.com/corebunch/instatic) → `docs/app/competitive-benchmarks/instatic-audit.md`
- **Atom Crafter v0.3.4** (this product) → `docs/app/competitive-benchmarks/atomcrafter-audit.md`

**Status key:** ✅ confirmed shipped · ⚠️ partial · ❌ not shipped · — not applicable

> **Since the 2026-11-25 refresh:** The raw CSS toggle (Phase 1.7), style selector presets (Phase 1.11), page rename with in-folder reorder (Phase 1.9), and style panel depth (Phase 1.8) are on `main` (unreleased). The page tree is named Structure.
> AtomCrafter sits at 49.5 of 111. The rounded score is 45%.
>
> **Since the 2026-11-11 refresh:** 0.3.0–0.3.4 shipped style and breakpoint honesty, title-bar
> undo history, light-mode contrast, and the Design System rename plus Welcome starter.
> External editor sync (Phase 1.2) is dropped. Interaction (Phase 1.3), column guides
> (Phase 1.4), pseudo layers (Phase 1.5), and multi-select (Phase 1.6) are on `main`
> and not yet in a release.
> After 0.3.4, main also asks before a dirty code dock is left, reloads Astro `<style>`
> blocks when a stylesheet changes, and labels an unresolved calculated class `unknown`. The next
> release waits until Phase 1 is complete. Grid / easing / clip-path editors remain confirmed in-tree. The
> variables panel is still a left-rail matrix view — dockable/floating is Phase 2.1. Site Map and Integrations
> panels were removed; Pages and Data Sources cover those jobs. Refresh this file as part of
> release prep whenever an Unreleased changelog item closes a roadmap row.

---

## Baseline gap summary

### Canvas and editing

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Visual canvas with live preview | ✅ Astro dev, patch-based DOM | ✅ | ✅ Astro dev, 300 ms debounce | ✅ React 19 iframes |
| Multi-breakpoint side-by-side canvas | ✅ project-owned, "All" mode | ✅ simultaneous | ⚠️ device selector only | ✅ design mode |
| Project-owned breakpoint definitions | ✅ add/rename/reorder/pause | ⚠️ unconfirmed | ⚠️ unconfirmed | ⚠️ unconfirmed |
| Dual-mode visual ↔ code | ✅ ⌘\ Monaco toggle | ✅ split-screen tile | ✅ CodeMirror fallback | ✅ live/design modes |
| External editor bidirectional sync | — dropped; IDE mode is the editing surface | ✅ live reflection | ⚠️ apply-on-exit | ⚠️ unconfirmed |
| Canvas inline text editing (double-click) | ✅ 0.2.9; Shift+Enter → `<br />`; dynamic `{expr}` blocked | ❌ unconfirmed | ✅ v0.1.94 | ✅ v0.0.4 |
| Canvas interaction toggle (click links freely) | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ✅ v0.1.94 | ❌ unconfirmed |
| Column guides overlay | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ✅ v0.1.59 | ❌ unconfirmed |
| Pseudo-element layers (::before/::after in Structure) | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ✅ v1.0.2 | ❌ unconfirmed |
| Multi-select (apply class to multiple elements) | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ❌ unconfirmed | ✅ v0.0.21 |
| Panel undocking (floating panels) | ❌ | ❌ unconfirmed | ⚠️ Variables window only | ✅ v0.0.18 |
| URL-deep-linkable workspace state | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ per-workspace query string |
| Module/block wireframe previews in picker | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ moduleWireframes.ts |
| Command palette (⌘K) | ⚠️ Wave 1 only (15 commands) | ❌ unconfirmed | ✅ ⌘K insert palette | ✅ ⌘K spotlight |
| **Grade** | **9.5/14 · 68%** | **4.5/14 · 32%** | **9.0/14 · 64%** | **10.0/14 · 71%** |

### Style panel

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Style panel token / property view | ✅ full CSS property sections | ✅ | ✅ 220/231 modules shipped | ✅ Selectors panel |
| Responsive indicator on breakpoint buttons | ✅ magenta dot | ✅ unconfirmed | ✅ | ❌ unconfirmed |
| Grid, easing, clip-path visual editors | ✅ GridControls, EasingEditor, clip-path/ | ❌ unconfirmed | ✅ pop-up editors | ❌ unconfirmed |
| Gradient and shadow visual editors | ✅ GradientEditor, ShadowFields | ❌ unconfirmed | ✅ | ❌ unconfirmed |
| Raw CSS toggle (token ↔ raw CSS views) | ✅ unreleased (on main after 0.3.4) | ✅ | ❌ unconfirmed | ❌ unconfirmed |
| Variable chooser (live preview, context-filtered) | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ✅ v1.0.4 | ❌ unconfirmed |
| Fuzzy class suggestions across `src/` | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ✅ v1.0.4 | ❌ unconfirmed |
| Nested selector authoring | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ✅ v1.0.2 | ❌ unconfirmed |
| Undo while typing in style fields | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ✅ v1.0.4 | ❌ unconfirmed |
| Responsive indicator dots on style properties | ✅ magenta property-row dots + Style Signals legend | ❌ unconfirmed | ✅ | ❌ unconfirmed |
| Dockable / floating variables panel | ❌ (left-rail matrix view exists) | ❌ unconfirmed | ✅ v0.1.84 dockable window | ❌ unconfirmed |
| Selector presets (hover / focus / active / before / after) | ✅ unreleased (on main after 0.3.4) | ❌ unconfirmed | ❌ unconfirmed | ❌ unconfirmed |
| **Grade** | **11.0/12 · 92%** | **3.0/12 · 25%** | **10.0/12 · 83%** | **1.0/12 · 8%** |

### Components and props

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Props panel (type-inferred from interface Props) | ✅ PropsPanel.tsx | ❌ unconfirmed | ✅ | — different model |
| Prop schema editor (rename across call sites) | ✅ ComponentPropertiesPanel | ❌ unconfirmed | ✅ full parity | ❌ unconfirmed |
| Designer vocabulary (Text, Number, Switch, Choice…) | ⚠️ type catalogue only | ❌ unconfirmed | ✅ v1.0.4 | ⚠️ VC parameter types |
| Colour prop swatch on instance panel | ❌ | ❌ unconfirmed | ✅ v1.0.4 | ❌ unconfirmed |
| Deprecated prop tagging | ❌ | ❌ unconfirmed | ✅ v1.0.4 | ❌ unconfirmed |
| Bind dot (create props from canvas attribute/class) | ❌ | ❌ unconfirmed | ✅ v1.0.4 | ❌ unconfirmed |
| Enum/Choice hover preview (live canvas) | ❌ | ❌ unconfirmed | ✅ v1.0.4 | ❌ unconfirmed |
| Package component libraries (npm as palette source) | ❌ | ❌ unconfirmed | ✅ component-sources.json | ❌ unconfirmed |
| Component insertion recipes | ❌ | ❌ unconfirmed | ✅ components.json | ❌ unconfirmed |
| Snippets (inline reusable markup) | ❌ | ✅ | ❌ unconfirmed | ✅ saved layouts |
| Presets (pre-configured element + style combos) | ❌ | ✅ | ❌ unconfirmed | ✅ plugin-shipped packs |
| **Grade** | **2.5/11 · 23%** | **2.0/11 · 18%** | **9.0/11 · 82%** | **2.5/11 · 23%** |

### Loops and data binding

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Astro Content Collections (Zod, discriminated unions) | ✅ $ref deref, cycle detection | ✅ | ✅ | — not Astro |
| Loop data source chip | ✅ follow-to-list chip | ❌ unconfirmed | ✅ data picker | ✅ base.loop |
| Visual loop/collection builder (source, filter, sort) | ❌ | ❌ unconfirmed | ✅ v1.0.0 | ✅ filterable/orderable |
| Loop settings linked to component properties | ❌ | ❌ unconfirmed | ✅ v1.0.0 purple dot | ❌ unconfirmed |
| Dynamic bindings / token interpolation | ❌ | ❌ unconfirmed | ✅ Lumos data picker | ✅ {currentEntry.*} |
| **Grade** | **2.0/5 · 40%** | **1.0/5 · 20%** | **5.0/5 · 100%** | **3.0/5 · 60%** |

### CMS and content

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Generic JSON/YAML/CSV CMS panel | ✅ glob + file collections | ❌ unconfirmed | ⚠️ JSON + exported modules | ✅ unified data model |
| WordPress headless (REST, CPT, ACF, Zod inference) | ✅ deepest of any builder | ✅ listed | ❌ unconfirmed | ❌ unconfirmed |
| Sanity integration | ❌ | ✅ | ✅ loop source | ❌ unconfirmed |
| Rich text body editor (WYSIWYG) | ❌ | ❌ unconfirmed | ❌ Markdown only | ✅ Tiptap v3 |
| Data workspace (schema management UI) | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ custom post types + fields |
| Native forms with submission backend | ❌ | ✅ forms runtime | ❌ unconfirmed | ✅ DB submissions |
| Generic REST API data source | ❌ | ✅ implied | ❌ unconfirmed | ❌ unconfirmed |
| CMS entry slug editing | ❌ | ❌ unconfirmed | ✅ v1.0.4 | ❌ unconfirmed |
| Super Import (ingest existing static sites) | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ full CSS token extraction |
| HTML paste (convert fragments to blocks) | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ semantic → native modules |
| Version history with restore-to-draft | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ v0.0.20 |
| Scheduled publish | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ Postgres HA-safe |
| SEO fields with dynamic token interpolation | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ per-entry SEO |
| **Grade** | **2.0/13 · 15%** | **4.0/13 · 31%** | **2.5/13 · 19%** | **9.0/13 · 69%** |

### Design system

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Three-tier token spec (primitive/semantic/component) | ✅ ~202 component tokens (`pnpm tokens:docs`), semver-tracked | ❌ unconfirmed | ❌ unconfirmed | ⚠️ Core Framework |
| Design System panel (colour, typography, spacing) | ✅ Design System panel; Welcome starter for entitled projects (0.3.4). Was Framework. | ✅ opinionated starter | ⚠️ Lumos starter only | ✅ built-in |
| Switchable token modules (8+ categories) | ⚠️ architecture ready, no module UI | ✅ 18 modules | ❌ unconfirmed | ⚠️ CSS class system |
| Motion/effects/overlay/button/form/nav modules | ❌ | ✅ | ❌ unconfirmed | ⚠️ partial via Core Framework |
| Public theme API with generated docs | ✅ docs/theme-api/, pnpm tokens:docs | ❌ unconfirmed | ❌ unconfirmed | ❌ unconfirmed |
| Light/dark theme | ✅ CSS media query | ✅ | ✅ | ✅ |
| **Grade** | **4.5/6 · 75%** | **4.0/6 · 67%** | **1.5/6 · 25%** | **3.5/6 · 58%** |

### Pages and assets

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Pages panel (browse, create, delete, nested routes) | ✅ incl. injected routes | ✅ | ✅ | ✅ |
| Dynamic route preview | ✅ [slug].astro resolves | ❌ unconfirmed | ❌ unconfirmed | — |
| Markdown page editing | ✅ .md/.mdx | ❌ unconfirmed | ❌ unconfirmed | — |
| Page rename with link updates | ✅ unreleased (on main after 0.3.4). Double-click a page. Static `a` and `Link` hrefs and relative imports that point at that page update. A folder rename only renames the directory. A dynamic route, one whose path contains `[`, does not rewrite hrefs. | ❌ unconfirmed | ✅ v0.1.94 | ❌ unconfirmed |
| Page/folder drag-reorder | ⚠️ pages inside one folder, stored in `.atom-crafter/pages.json`. A drop in another folder moves the page. Folders are not dragged. | ❌ unconfirmed | ✅ v0.1.66 | ❌ unconfirmed |
| Assets browser (dual-scope: src/ + public/) | ✅ | ✅ media library | ✅ | ✅ media workspace |
| Bulk WebP/AVIF conversion | ❌ | ❌ unconfirmed | ✅ v0.1.57 | ⚠️ server-side WebP via sharp |
| Automatic image optimisation (srcset, BlurHash) | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ auto-derived sizes |
| npm Dependencies panel (in-editor) | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ v0.0.20 |
| **Grade** | **5.5/9 · 61%** | **2.0/9 · 22%** | **5.0/9 · 56%** | **4.5/9 · 50%** |

### AI and MCP

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| "Tell an AI" (⌘⇧C file:line pointers) | ✅ | ❌ unconfirmed | ✅ ⇧⌘C first-class | ❌ unconfirmed |
| MCP server (builder ops as structured tools) | ❌ | ✅ first-class | ❌ unconfirmed | ✅ hosted OAuth + PAT |
| AI chat panel (multi-provider, vision, voice) | ❌ | ❌ unconfirmed | ✅ Studio, v1.0.0 | ✅ 35+15 tools |
| Multi-provider AI (Claude, OpenAI, Ollama…) | ❌ | ❌ unconfirmed | ✅ any OpenAI-compatible | ✅ Anthropic+OpenAI+Ollama |
| TypeScript language service in script editor | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ v0.0.17 worker-isolated |
| **Grade** | **1.0/5 · 20%** | **1.0/5 · 20%** | **3.0/5 · 60%** | **4.0/5 · 80%** |

### Deploy and publishing

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Git + CI-based deploy | ✅ gh CLI, branch/commit/push | ✅ | ✅ GitHub-only target | ❌ unconfirmed |
| Per-hunk merge conflict resolution | ✅ MergeConflictModal.tsx | ❌ unconfirmed | ✅ v0.1.78 merge review | ❌ unconfirmed |
| Pull-request publishing workflow | ❌ | ❌ unconfirmed | ✅ v1.0.2 | ❌ unconfirmed |
| Publish provider autodiscovery | ❌ | ❌ unconfirmed | ✅ grouped project picker | ❌ unconfirmed |
| Direct deploy — Vercel | ❌ | ✅ API token | ✅ via Vercel CLI | ❌ unconfirmed |
| Direct deploy — Netlify | ❌ | ✅ OAuth | ❌ unconfirmed | ❌ unconfirmed |
| Direct deploy — Cloudflare Pages/Workers | ❌ | ✅ OAuth | ✅ Wrangler + Pages API | ❌ unconfirmed |
| Direct deploy — FTP/SFTP/SSH | ❌ | ✅ keychain creds | ❌ unconfirmed | ❌ unconfirmed |
| OS keychain credential storage | ❌ | ✅ never sent to servers | ❌ unconfirmed | ❌ unconfirmed |
| Incremental deploy (changed files only) | ❌ | ✅ | ❌ unconfirmed | — |
| Advanced publish hooks (pre/post scripts) | ❌ | ❌ unconfirmed | ✅ 8 hooks + env var | ❌ unconfirmed |
| Incoming-changes check before publish | ❌ | ❌ unconfirmed | ✅ blocks on remote ahead | ❌ unconfirmed |
| Scheduled publish | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ Postgres HA-safe |
| **Grade** | **2.0/13 · 15%** | **7.0/13 · 54%** | **8.0/13 · 62%** | **1.0/13 · 8%** |

### Collaboration

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Real-time CRDT co-editing (Yjs) | ❌ | ❌ unconfirmed | ✅ Studio, one doc per file | ✅ v0.0.15 |
| Cursor presence and chat | ❌ | ❌ unconfirmed | ✅ Studio, 50 ms coalesced | ❌ unconfirmed |
| Selection sharing + "Take over" | ❌ | ❌ unconfirmed | ✅ Studio, atomic handoff | ❌ unconfirmed |
| Site branches + 3-way merge review | ❌ | ❌ unconfirmed | ⚠️ git-level merge review | ✅ v0.0.20 visual diffs |
| Role-based access control | ❌ | ❌ unconfirmed | ⚠️ GitHub collaborator access | ✅ 38 capabilities |
| TOTP 2FA | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ per-user opt-in |
| Audit log | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ 38-event catalog |
| **Grade** | **0.0/7 · 0%** | **0.0/7 · 0%** | **4.0/7 · 57%** | **5.0/7 · 71%** |

### Distribution and extensibility

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| macOS (signed, notarized) | ✅ universal DMG/ZIP | ✅ | ✅ Apple Silicon + Intel | — web app |
| Windows (signed) | ✅ NSIS x64 | ✅ | ✅ | — web app |
| Linux | ❌ | ✅ | ✅ AppImage + .deb | ✅ Docker/Railway |
| Auto-updater | ✅ electron-updater | ✅ | ✅ electron-updater | — |
| CLI/browser mode (npx) | ❌ | ✅ npx sitereal | ✅ npm create stacki | ✅ Bun CLI |
| Pricing model (trial/yearly/lifetime) | ❌ proprietary; commercial terms TBD | ✅ €69/yr · €199 lifetime | ❌ MIT open-source | ❌ MIT open-source |
| Plugin system (sandboxed, SDK + CLI) | ❌ | ❌ unconfirmed | ❌ unconfirmed | ✅ QuickJS-WASM |
| Hosted Studio (cloud-hosted builder) | ❌ | ❌ unconfirmed | ✅ Cloudflare Workers | — self-hosted |
| **Grade** | **3.0/8 · 38%** | **6.0/8 · 75%** | **6.0/8 · 75%** | **3.0/8 · 38%** |

### UX and shortcuts

| Capability | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|
| Formal shortcut registry with collision detection | ✅ | ❌ unconfirmed | ❌ unconfirmed | ❌ unconfirmed |
| Shortcuts panel (read-only reference) | ✅ ⌘/ | ❌ unconfirmed | ❌ unconfirmed | ❌ unconfirmed |
| Shortcut tooltips on controls | ✅ | ❌ unconfirmed | ❌ unconfirmed | ❌ unconfirmed |
| Embedded terminal (node-pty + xterm) | ✅ ⌘J, multi-tab | ❌ unconfirmed | ✅ Desktop only | ❌ unconfirmed |
| In-app UI tour system with coach marks | ⚠️ 1/6 tours populated | ❌ unconfirmed | ❌ removed v0.1.92 | ⚠️ dashboard checklist only |
| Welcome screen with recent projects | ✅ | ❌ unconfirmed | ✅ WebGL animated | ❌ unconfirmed |
| Onboarding checklist / guided setup | ❌ | ⚠️ 7-day trial UX | ❌ | ✅ dashboard checklist |
| WCAG AA accessibility | ✅ full pass in 0.2.0 | ❌ unconfirmed | ❌ unconfirmed | ❌ unconfirmed |
| **Grade** | **6.5/8 · 81%** | **0.5/8 · 6%** | **2.0/8 · 25%** | **1.5/8 · 19%** |

---

## Phase 1 — Canvas fidelity and editing UX

**Goal:** The core editing loop reaches the standard set by Stacki and Instatic. These are
high-visibility, daily-use gaps that users notice immediately.

### 1.1 Canvas inline text editing — ✅ shipped (0.2.9)

Double-click headings, paragraphs, spans, links, buttons, list items, or labels on the canvas
to edit text in place. Enter / click-away commits to `.astro` source; Escape cancels;
Shift+Enter inserts `<br />`. Dynamic `{expression}` text stays source-only with an
“edit in source” affordance. Preview toolbar and outline show editing feedback.

### 1.2 External editor bidirectional sync — dropped

Atom Crafter has an integrated IDE, so syncing an external editor into the canvas is not a
product goal. IDE mode remains the editing surface, on its apply-on-exit contract.

### 1.3 Canvas interaction toggle — ✅ shipped (unreleased)

A Visual-mode canvas behaviour, not an editor mode. On, the previewed page receives the pointer
as a visitor would, and selection and hover rings are hidden. The selection stays. Off, the
canvas selects and hovers. Session-only: default off, not written to disk, cleared when the
project closes.

- Toolbar icon and `I` toggle it. `I` does nothing in a text field, in the code editor, during
  an inline edit, or while All is showing.
- Escape turns it off and does not also step back out of a component.
- A followed link does not change the open page. Turning Interaction off shows that page again.
  Changing page turns Interaction off.
- Delete, Backspace, and Duplicate do nothing while it is on.
- Entering All turns it off and disables the control. Leaving All leaves it off. Switching
  breakpoint, or to a custom width, leaves it as it was. All's selection, hover, and pan are
  unchanged.

### 1.4 Column guides overlay — ✅ shipped (unreleased)

A column grid on the Visual-mode canvas. The Guides control sits immediately before
Interaction, has no accelerator, and opens a settings sheet on that button. A guides change
is not an undo step.

- The count follows `--site-columns` when that value is a positive integer. A typed count
  replaces it until the author follows the token again. Gutter, colour, and opacity are always
  manual. Defaults before any change: hidden, 12 columns, gutter `24px`, colour `#22d3ee`,
  opacity `0.35`.
- Settings live in `.atomcrafter/column-guides.json`, written on the first change. An absent
  file means the defaults. A file that does not parse, or a field that is not valid, stays on
  disk; the canvas uses the default for the bad part until the next successful edit.
- Every frame in All draws the same grid. Entering All does not turn it off. The grid stays
  visible while Interaction is on and takes no pointer events. It is not drawn on the
  full-site preview, and opening that preview does not change the file.

### 1.5 Pseudo-element layers in Structure — ✅ shipped (unreleased)

Generated `::before` and `::after` boxes appear as Structure children of the page node whose
rendered element generates them. Selecting a row scopes the Style panel to that
pseudo-element. The canvas outline stays on the element.

- A component instance gets a layer only when it renders exactly one top-level element that
  generates the box. `::before` is the first child and `::after` is the last.
- The row is present only while that box is generated, including at the editing breakpoint
  while All is showing.
- When the box stops being generated, the row disappears and pseudo-element scope clears.

### 1.6 Multi-select — ✅ shipped (unreleased)

Shift+click adds or removes a page node. The selection is one list, `selectedIds`. The anchor
is the last id, and a Shift+click does not move it. A plain click replaces the list.

- Structure highlights every selected row. The canvas outlines each path. The anchor keeps
  the clicked copy.
- More than one id shows Multi-select mode in the Style panel. Add class, Hide, and Show each
  write once for the whole list. Hide sets or clears the `hidden` attribute.
- Delete of the list is one undo step. A child whose parent is also selected is skipped.
- Escape clears the list when it is not already leaving preview, a component, or code fullscreen.
  A right-click still replaces the selection with that row, so the row menu hides or deletes
  that row.

### 1.7 Style panel — raw CSS toggle — ✅ shipped (unreleased)

Two views of the Style panel: token controls and a raw CSS editor. A two-segment icon toggle
sits in the panel footer (not the header as originally scoped).

- In CSS mode: a CodeMirror editor (not Monaco) pre-filled with the raw CSS of the selected
  rule; `useStyleViewStore` owns `view: 'tokens' | 'css'` and the `requestView` callback.
- A ghost save icon button in the "Edit Rule" accordion header enables only when the draft
  differs from the seeded value. Save writes back to the same file/rule as token-mode changes.
- Switching back to Tokens while dirty auto-saves before changing view.
- Toast feedback (success / failure) via `useWorkspaceStore.getState().setToast()`.
- CSS Output accordion (read-only CodeMirror) remains in both views.

### 1.8 Style panel depth — ✅ shipped (unreleased)

Four Style panel behaviours. The terms are in `CONTEXT.md`.

**Variable chooser.** Typing `var(` or `--` in a value field opens the chooser. Arrow keys and a hovered row preview that variable on the canvas. The preview does not write the style surface and is not an undo step. Opening the chooser does not write either. A variable with a known type is offered only when it fits the property. A custom property with no known type is still offered. The committed pick writes the style surface.

**Fuzzy class suggestion.** Add a selector offers class names from markup and scripts under `src/` and `public/`. Typing `btnprim` can offer `.button-primary`. A name that appears only in a stylesheet stays on substring match. The Settings class field is not this offer. Multi-select has no selector field, so Add class there is this offer.

**Nested selector.** Typing `.parent { &:hover }` on Add a selector stores CSS nesting. A later edit keeps that nesting while the chip stays selected. A selector preset stays a flat selector.

**Undo while typing.** A burst of typing in a token value field or the raw CSS view is one Undo history row, recorded before the file changes. Undo and redo use the editor stack while that field has focus.

### 1.9 Page rename and drag-reorder — ⚠️ partial (unreleased)

**Page rename.** Double-click a page in the Pages panel. The draft checks the project's
page list for a name conflict, and the write rejects a destination that already exists.
On commit, a quoted `a` or `Link` href updates when it equals the old route, and a relative
import updates when it resolves to the old page file. A route whose path contains `[` has
no route strings, so its hrefs stay. Double-click a folder to rename that directory only.
The renamed page stays selected when it was the open page.

**Page order.** Drag a page onto another page in the same folder to change that folder's
display order. The order is stored in `.atom-crafter/pages.json`. Names absent from that
list keep the default sort and follow the listed names. A drop onto a different folder
moves the page. Folder rows are not dragged. `index` stays above the child folders while
every non-index sibling in the stored order comes after it. Once a non-index page is
ordered ahead of `index`, every page in that folder renders under the folders.

### 1.10 Complete the Command Palette (Waves 2–3)

The Command Palette (⌘K) shipped in 0.2.0 with Wave 1 store-backed handlers
(`waveOneHandlers.ts`). Shortcut registry lists ~54 commands; Waves 2–3 still need to wire
remaining dock/preview and canvas editing commands into the palette where handlers are missing.

### 1.11 Style selector presets (states and pseudo-elements) — ✅ shipped (unreleased)

Authors can click an existing `.class:hover` chip or a generated Structure **pseudo layer**,
but creating hover, focus, active, `::before`, or `::after` still means typing CSS into
**Add a selector**. Ship a thin **selector preset** control beside the selector well.

**Ship this.** Five presets on the active class or simple selector: Hover, Focus, Active,
Before, After. Each preset selects an existing matching chip, or adds one through the same
path as typed **Add a selector**. Before / After that create a missing pseudo seed enough
`content` for a **pseudo layer** to appear. Keep free typing for complex selectors.

**Do not ship.** A return of the old None / Hover / Focus / Active switch as the primary
edit target. A Bricks-style Selectors menu as a second system beside chips. Wiring canvas
**Interaction** to style states.

**Data shape.** A small preset registry (kind + CSS suffix + label) that calls the existing
selector-choice and **pseudo-element scope** APIs. No parallel state machine.

**Depends on.** Selector chips and typed add (in tree). **Pseudo layers** (1.5) for Structure
rows once a box is generated. `STATES` / `StateKey` already encode hover, focus, and active.

---

## Phase 2 — Style panel and props maturity

**Goal:** Bring the style panel and props UI to Stacki's depth — the most CSS-complete among
Astro-native builders.

### 2.1 Dockable / floating variables panel

The current variables panel is a fixed left-rail matrix view. Stacki v0.1.84 ships a separate
dockable, resizable window independent of the main style panel.

- Open via a "Variables" button in the style panel header or a shortcut.
- Shows all custom properties from the project's stylesheets, grouped by file.
- Click to insert a `var(--name)` reference into the focused value field.
- Dockable to left or right; remembers last size/position per project.

### 2.2 Responsive indicator dots on style properties — ✅ shipped

Magenta dots on style property rows when a breakpoint owns a differing value; Style Signals
legend in the title-header drop-down explains provenance (local vs inherited) and responsive
ownership in plain language. Breakpoint-button dots remain as before.

### 2.3 Designer vocabulary for props

Stacki v1.0.4 surfaces designer-first vocabulary, with TypeScript in an "Advanced" disclosure:

| Kind | Control | TypeScript type |
|---|---|---|
| Text | text field | `string` |
| Number | number field + min/max/decimals | `number` |
| Switch | toggle + On/Off labels | `boolean` |
| Choice | radio/select | literal union |
| List | array builder | `Array<T>` |
| Image | asset picker | `ImageMetadata` |
| Group | nested section | `object` |
| Link | URL field + target | `string` |

- Migrate the props panel display to these labels; TypeScript type in "Advanced" disclosure.
- Required props: purple `*`. Deprecated props: "deprecated" badge.
- Colour props: colour swatch beside the value.

### 2.4 Bind dot (create props from canvas)

Stacki v1.0.4: clicking the bind dot on a class attribute, data attribute, or text node shows
the component's existing props and offers "New property" (name, tooltip, default, kind). The
new prop is written to `interface Props` and the attribute/text updates to reference it.

### 2.5 Enum hover preview

Stacki/Instatic: hovering a Choice prop value renders the component with that value via a
private Astro render, showing the result on canvas before committing.

- On hover of a Choice option: trigger a silent Astro render; cache the snapshot for 60 seconds;
  display in the canvas as a ghost overlay.
- Click commits; mouse-out reverts.

### 2.6 Bulk WebP/AVIF asset conversion

Stacki v0.1.57: select multiple images in the Assets panel; convert to WebP at 95% quality;
update all static references in the project; move originals to Trash.

- Multi-select in the Assets panel (Shift+click or checkbox).
- Right-click → "Convert to WebP/AVIF" opens a settings sheet.
- Run via `sharp` on the main process; progress toaster during conversion.

---

## Phase 3 — Deploy pipeline

**Goal:** One-button publish to any host. No repository or CI/CD pipeline required. Local build;
upload only changed files. SiteReal and Stacki both ship significant deploy surfaces; AtomCrafter
currently routes all publishing through `git push` to GitHub.

### 3.1 Deploy panel

Add a **Deploy** tab to the right rail (or a dedicated panel from the toolbar). Contains: saved
deploy targets per project, last-deploy status per target, **Publish** button, deploy log.

### 3.2 Publish provider autodiscovery

Stacki: Publish settings lists Cloudflare/Vercel projects grouped by account; selecting a project
pre-fills all required fields. 1-minute cache; Refresh bypasses cache.

- Call the provider's list-projects API on opening target configuration; present a grouped picker
  rather than a manual ID/token entry.

### 3.3 Vercel target

- Auth: paste an API token or OAuth.
- Build locally via `astro build`.
- Upload via Vercel Deploy API; incremental via file-hash manifest in
  `.atom-crafter/deploy/<target-id>.json` (git-ignored).

### 3.4 Netlify target

- Auth: OAuth (browser → localhost callback).
- Upload via Netlify Files API; Netlify's native diffing handles incremental upload.

### 3.5 Cloudflare Pages / Workers target

- Auth: OAuth via Cloudflare PKCE flow.
- Pages: Direct Upload API. Workers: Wrangler CLI (auto-install on first connect).
- Group Pages and Workers in a single project picker (Stacki pattern).

### 3.6 FTP / SFTP / SSH target

- Credentials: host, port, user, password or private key path.
- **All credentials in OS keychain** (`keytar`). Never stored in project files.
- Upload: `basic-ftp` for FTP; `ssh2-sftp-client` for SFTP; `ssh2` for SSH.
- Incremental: local manifest (hash → remote path). Remote path prefix configurable.

### 3.7 Pull-request publishing

Stacki v1.0.2: "Open a pull request for review" in Publish settings. Each distinct snapshot
gets its own review branch; recovering an existing open PR on re-submit.

- In the Deploy panel: an optional "Require PR review" toggle.
- When enabled: creates a branch named `deploy/<timestamp>`, opens a GitHub PR via the `gh`
  CLI.
- Status indicator: "PR open — awaiting review" / "PR merged — deployed."

### 3.8 Advanced publish hooks

Stacki: up to 8 `package.json` scripts configurable to run before/after each publish action.
`STACKI_PUBLISH_TARGET` env var tells hooks which action ran.

- In the Deploy panel: a "Hooks" section per target.
- Hooks: before-build, after-build, before-upload, after-upload. Each hook is a `package.json`
  script name. `ATOM_PUBLISH_TARGET` env var passed to all hooks.

### 3.9 Incoming-changes check before publish

Stacki: before Desktop commits, it checks the remote branch for incoming commits. No silent
force-push.

- Before any publish operation: `git fetch` and check whether the remote branch is ahead.
- If ahead: block publish with "Pull incoming changes first"; direct user to the Git panel.

---

## Phase 4 — MCP server and AI features

**Goal:** Promote AtomCrafter from AI-legible ("Tell an AI") to AI-driveable. SiteReal ships
MCP as a first-class feature; Instatic ships a 35-tool agent. Both are pulling ahead in
AI-tooling positioning.

### 4.1 MCP server process

Spawn an MCP-compatible JSON-RPC server alongside the Electron main process. Register with the
user's global MCP config on first launch with an opt-in prompt. `localhost` only.

**Core tool surface** (each maps to an existing IPC call):

| MCP tool | Description |
|---|---|
| `get_open_project` | Current project root, open page, Astro version |
| `list_pages` / `get_page` / `create_page` / `update_page` | Read/write page source |
| `list_components` / `get_component` / `update_component` | Read/write components |
| `list_styles` / `get_style` / `update_style` | Read/write stylesheets |
| `list_assets` | Assets in `public/` and `src/assets` |
| `navigate_canvas` | Navigate the canvas to a named page |
| `select_element` | Select an element by CSS selector |
| `run_terminal_command` | Run a command in the embedded terminal; stream stdout |

Write `docs/mcp-server.md` covering: install, connecting from Claude Code, tools, example
agent workflows.

### 4.2 AI chat panel

Stacki (Studio) and Instatic both ship an integrated AI panel — not a separate product.

- **Multi-provider** — `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`; any OpenAI-compatible endpoint
  including Ollama. No default provider; no charges from AtomCrafter.
- **Vision** — image attachment from the assets browser or paste.
- **Voice input** — browser Web Speech API. No paid transcription.
- **Context awareness** — pre-fills from the current canvas selection (extends ⌘⇧C).
- **Apply to draft** — AI-proposed changes shown as diffs; require explicit "Apply" before
  writing to disk.
- **Token usage meter** — compact display of context usage for the active provider.

### 4.3 TypeScript language service in script editor

Instatic v0.0.17: a worker-isolated TypeScript language service with DOM-aware completions,
hover types, and diagnostics inside the script editor.

- Web worker running the TypeScript compiler API when a `.ts` or `<script>` block is open in
  the Code dock or IDE mode.
- Hover type information, completions (including DOM globals), inline diagnostics.
- Scope: current file + imports + project `tsconfig.json`.

---

## Phase 5 — CMS expansion and content tools

**Goal:** Instatic has the deepest CMS of any builder in this space. Stacki has loop binding and
Sanity. AtomCrafter's CMS is currently limited to its strong WordPress connector and Astro
collections.

### 5.1 Visual loop / collection builder

Stacki v1.0.0: a loop settings panel that makes data binding visual.

**Loop settings panel** — when a component with an `.map()` or `for` loop is selected:
- **Source:** Astro collections, Sanity collections, page frontmatter, inline lists, or manual
  "Selected items" lists.
- **Filter:** add/remove conditions (field, operator, value); all/any logic.
- **Sort:** field, direction, natural/length/custom code.
- **Limit:** numeric.

**Linked list settings:** any Filter/Sort/Show/Skip/Selected setting can be linked to a component
property with a bind dot (purple highlight).

### 5.2 Sanity integration

Sanity remains authoritative for content; AtomCrafter handles visual composition around it.

- **Connection wizard:** project ID, dataset, API token.
- **CMS panel:** Sanity document types alongside Astro collections; "Edit in Sanity" link.
- **Loop source:** Sanity collections appear as sources in the loop builder (Phase 5.1).
- **Dynamic data tags:** `{sanity.posts}` etc. in the tag palette.
- **Astro integration file:** auto-generate `src/sanity.ts`.

### 5.3 Rich text body editor

Instatic uses Tiptap v3 for content collection entries with Markdown body fields.

- When a collection entry has a `body` field of type `MarkdownContent`, open it in a rich text
  editor rather than a raw Markdown textarea.
- Toolbar: heading levels, bold, italic, inline code, link, image, lists, blockquote.
- Write back as Markdown. Raw Markdown tab for source editing.

### 5.4 Data workspace

Instatic: a schema management UI for custom content types. Currently AtomCrafter infers field
types from existing data; this adds explicit schema authoring.

- A **Schema** tab in the CMS panel. Create/rename/delete content types; add/remove/reorder
  fields.
- Field types: text, rich text, number, boolean, date, image, URL, reference, array.
- Writes to the project's `content.config.ts` (consistent with the existing Zod introspection).

### 5.5 Forms with submission backend

- **Form builder:** `<Form>` block in the components palette. Fields: text, email, textarea,
  select, checkbox, file. Add fields via the Settings panel.
- **Submission targets:** Email (SMTP or Resend/Postmark), Webhook (POST to any URL), CMS
  collection.
- **Runtime:** generates an Astro API route (`src/pages/api/form-<id>.ts`).
- **Spam protection:** hCaptcha / Cloudflare Turnstile (optional, per form).

### 5.6 Generic REST API data source

- Add a **REST source** type to the sources config alongside WordPress, Sanity.
- Configuration: base URL, auth header, endpoints list. Field inference: same type-inference
  engine as JSON collections.
- Generates an Astro fetch helper file, same pattern as WordPress and Sanity loaders.

### 5.7 SEO fields

Instatic: per-entry SEO with token interpolation into `<head>` at publish time.

- **SEO** section in the page Settings panel: meta title, description, Open Graph image.
- Support `{page.title}`, `{entry.field}`, `{site.name}` interpolation tokens.
- Write to page frontmatter or a `<head>` slot in the layout.

### 5.8 Super Import (ingest existing static sites)

Instatic: paste or upload any existing static HTML/CSS site; extracts pages, style rules, media,
tokens, custom fonts, scripts, and npm module imports into native structures.

- Accept: URL to fetch, ZIP upload, or folder drag.
- Extraction: parse HTML into the page tree; extract CSS rules into the styles layer; copy media
  into `src/assets`; detect Google Fonts; map CSS variables to design tokens where possible.
- Review screen before import.
- Accessible from the command palette (⌘K → "Import existing site").

### 5.9 HTML paste

Instatic: paste any HTML fragment into the canvas; converts to native blocks including form
primitives.

- Intercept paste events on the canvas when a container is selected.
- Parse the HTML; map semantic tags to nearest AtomCrafter components.
- Insert as a component subtree; unrecognised tags fall back to a raw HTML block.

### 5.10 Version history

Instatic v0.0.20: per-page and per-entry published version list with restore-to-draft.

- Track each publish event per page; store source snapshot in
  `.atom-crafter/history/<page>/<timestamp>.astro`.
- A **History** button in page settings opens a timeline with restore actions.
- Restore: writes snapshot back as an unsaved draft (does not auto-publish).

---

## Phase 6 — i18n and design system maturity

**Goal:** Multilingual support, 8 new token modules, snippets, and presets. Close the design
system module gap vs SiteReal.

### 6.1 i18n / multilingual

- Detect Astro's `i18n` config; expose locale switcher in canvas chrome.
- Per-locale content entry in the CMS panel.
- **AI translation flow:** "Translate page" action sends current-locale content to the configured
  AI provider (from Phase 4.2). Preserves MDX/Astro markup; translates prose only. Output lands
  as a draft for review.
- Locale-aware canvas: locale selector in the breakpoint bar.

### 6.2 Token modules

Extend the Design System panel to match SiteReal's 18-module approach. The three-tier architecture
is already designed for this (see `docs/design-system.md`). Each module is a
`.css` file in `electron-renderer/primitives/tokens/`; individually enable/disable in the Design System panel.

New modules to add alongside the existing colour/typography/spacing/radius foundation:

| Module | Key tokens |
|---|---|
| **Motion** | `--ease-*`, `--duration-*`, reduce-motion override |
| **Effects** | box-shadow scale, blur scale, opacity ramp |
| **Overlays** | backdrop, scrim, z-index layers |
| **Buttons** | size scale, border-radius, padding, icon-gap |
| **Forms** | input height, border, focus ring, placeholder colour |
| **Navigation** | nav height, item gap, active indicator |
| **Cards** | card radius, padding, border, shadow |
| **States** | hover-opacity, active-scale, disabled-opacity |

Each module is part of the public theme API (`docs/theme-api/`).

### 6.3 Snippets library

- **Snippets** palette (sub-section of Components) for reusable HTML/Astro markup fragments
  inserted inline (not as a component import). Stored as `.astro` files in `src/snippets/`.
- **Save as snippet:** right-click canvas selection → "Save as snippet."

### 6.4 Presets

- Pre-configured element + style combinations selectable from the component palette.
- Built-in presets (e.g. "Article layout", "Marketing hero", "Pricing table skeleton").
- User-defined presets saved from canvas.
- Write clean, token-referenced markup — no inline styles, no generated class names.

### 6.5 Scheduled publish

Instatic: per-page scheduled publish jobs with Postgres HA-safe leader election.

- A **Schedule** option in page publish settings: date/time picker.
- Schedules stored in `.atom-crafter/scheduled.json`; a background timer in the main process
  executes them.

### 6.6 Automatic image optimisation

Instatic: WebP variants, responsive `srcset`, auto-derived `<img sizes>` from layout geometry
at publish time.

- During build: post-process `<img>` tags — generate WebP/AVIF variants via `sharp`; write
  `srcset`; derive `sizes` from computed layout widths at each breakpoint.
- BlurHash placeholder generation for above-the-fold images.
- Configurable per-project: quality, format preference.

---

## Phase 7 — Collaboration

**Goal:** Multi-user editing. Both Stacki (Studio) and Instatic ship real-time CRDT
co-editing. This phase makes AtomCrafter a team tool.

### 7.1 Yjs CRDT co-editing

Both Stacki and Instatic use Yjs. One Yjs text document per source file; minimal edits preserve
unrelated bytes; each editor's undo is independent.

- Integrate `yjs` + `y-websocket`.
- Desktop: collaboration when two instances open the same project root over a shared filesystem
  or via the hosted Studio path (Phase 8.4).
- Conflict resolution: disjoint edits merge; true conflicts let the editor choose.

### 7.2 Cursor presence and selection sharing

Stacki Studio: 50 ms coalesced ephemeral cursor positions; selection sharing with "Take over"
for settings/style panels; cursor chat (160 char max).

- Each connected editor has a colour-coded cursor ring on the canvas.
- Selected elements show the owner's name chip.
- "Take over" on a selection: atomic handoff; stale requests rejected.
- Cursor chat: floating message bubble, 160 char, follows pointer, never enters source.

### 7.3 Site branches + 3-way merge review

Instatic v0.0.20: fork a whole site, preview with a shareable link, 3-way merge review with
before/after rendered diffs.

- **Branch:** "Create branch" in the Git panel creates a full project branch.
- **Preview link:** share a preview URL for the branch (requires the hosted Studio path).
- **Merge review:** side-by-side before/after renders per changed page; approve/discard
  per-page.

### 7.4 Role-based access control

Instatic: 38-capability RBAC with custom roles and strict delegation.

- Roles: Owner, Developer, Designer, Editor, Viewer.
- Designer role: canvas + styles + assets; no code or settings access.
- Editor role: content panel only.
- Applies in the hosted Studio path (Phase 8.4).

### 7.5 TOTP 2FA and audit log

Instatic: per-user TOTP with encrypted seeds, one-way recovery codes; 38-event audit log.

- 2FA opt-in per account in the hosted Studio.
- Audit log: page publishes, content edits, file uploads, settings changes, login events.

---

## Phase 8 — Extensibility and distribution

**Goal:** Plugin system, hosted Studio, package component libraries, npm Dependencies panel,
distribution, and pricing.

### 8.1 Plugin system

Instatic: QuickJS-WASM sandboxed plugins with a first-party SDK and CLI.

- **Sandboxed** — plugins run in a VM worker, not the main Electron process.
- **Capability-gated** — plugins declare the capabilities they need; users approve.
- **SDK + CLI** — `npx @atom-crafter/plugin init|lint|build|dev`.
- **First-party plugin types:** loop data sources, design token modules, deploy targets,
  canvas block modules, CMS field types.

### 8.2 Package component libraries

Stacki: `.stacki/component-sources.json` registers npm packages as component palette sources.

- Create `.atom-crafter/component-sources.json`.
- Each source: `{ "package": "my-ui-kit", "importPrefix": "@my-ui-kit/", "dir": "src/components" }`.
- Component sources fetched from `node_modules`; displayed in a dedicated "Libraries" palette
  section.
- **Insertion recipes** per component: initial text, nested children, default prop values.

### 8.3 npm Dependencies panel

Instatic v0.0.20: in-editor npm registry browser with README, advisories, version selection, and
install/remove without opening a terminal.

- A **Dependencies** panel (left rail or standalone window).
- Search the npm registry; view README, latest version, weekly downloads, advisories.
- Install / remove: runs `pnpm add` / `pnpm remove` in the embedded terminal; output streamed
  to the panel.

### 8.4 Hosted Studio

Stacki: `npm create stacki@latest` adds a Cloudflare Workers + Containers deployment to any
existing Astro project. The Studio lives at `/studio` on the site's domain.

- `npx atom-crafter add-studio` adds a Studio configuration to an existing Astro project.
- Runs on the user's own Cloudflare account (Workers Paid + Containers).
- Enables: collaboration (Phase 7), RBAC (Phase 7.4), deploy panel (Phase 3).

### 8.5 Linux support

- Extend the Electron build target to include `linux` in `electron-builder` config.
- Ship as AppImage + `.deb` and `.rpm`.
- Credential storage: `libsecret` via `keytar`.
- CI: add Linux build + smoke test to the GitHub Actions matrix.

### 8.6 CLI / browser mode

SiteReal: `npx sitereal`. Stacki: `npm create stacki@latest`.

- Publish `atom-crafter` to npm.
- `npx atom-crafter` starts a local server and opens the builder in the default browser.
- Homebrew tap: `apexshift/tap/atom-crafter`.

### 8.7 Pricing model

SiteReal's no-feature-gate approach: every feature available on every paid tier.

| Tier | Term |
|---|---|
| Trial | 14 days, all features, no credit card (7 more than SiteReal) |
| Yearly | Rolling annual, all features |
| Lifetime | Perpetual, all versions |

No feature gating. Paid licence covers macOS, Windows, Linux, and CLI mode. Up to 3 machines.
Licence verified with a lightweight online check-in; cached locally for offline use.

---

## Phase summary

| Phase | Theme | Key deliverables | Size |
|---|---|---|---|
| **1** | Canvas fidelity & editing UX | ✅ Inline text (0.2.9); ✅ Interaction (unreleased); ✅ Column guides (unreleased); ✅ Pseudo layers (unreleased); ✅ Multi-select (unreleased); ✅ Raw CSS toggle (unreleased); ✅ Selector presets (unreleased); ✅ Page rename and in-folder reorder (unreleased); ✅ Style panel depth (unreleased); external editor sync dropped; remaining: Command Palette Waves 2–3 | L |
| **2** | Style panel & props maturity | ✅ Responsive property dots; remaining: dockable variables panel, designer prop vocabulary, bind dot, enum hover preview, bulk WebP conversion | M |
| **3** | Deploy pipeline | Deploy panel, provider autodiscovery, Vercel/Netlify/Cloudflare/FTP targets, OS keychain, PR publishing, publish hooks, incoming-changes check | L |
| **4** | MCP server & AI | Full MCP tool surface, AI chat panel (multi-provider, vision, voice), TypeScript language service in scripts | M |
| **5** | CMS & content tools | Loop builder, Sanity, rich text editor, data workspace, forms, REST source, SEO fields, Super Import, HTML paste, version history | XL |
| **6** | i18n & design system | Multilingual + AI translation, 8 new token modules, snippets, presets, scheduled publish, auto image optimisation | L |
| **7** | Collaboration | Yjs CRDT, cursor presence, site branches + visual merge, RBAC, 2FA, audit log | L |
| **8** | Extensibility & distribution | Plugin system, package component libraries, npm panel, hosted Studio, Linux, CLI mode, pricing | L |

---

## AtomCrafter strengths to protect

| Strength | Detail | Competitors |
|---|---|---|
| Prop schema editor with project-wide rename | Rename a component prop and every call site updates; type catalogue; restricted/advanced modes | Stacki has parity; SiteReal/Instatic do not |
| WordPress field mappings + ACF namespace | Field-level type inference from live WP REST data; ACF/core namespace classification; CPT denylist; Zod schema generation | No competitor ships this depth |
| Per-hunk merge conflict resolution | The merge conflict modal resolves at hunk granularity | Instatic has site-level branch merge; Stacki has merge review; none match per-hunk |
| Embedded terminal | Full `node-pty` + `xterm.js` terminal inside the app | Stacki Desktop only; SiteReal/Instatic absent |
| Astro Zod schema introspection | `$ref` dereferencing, discriminated unions, cycle detection, minimal write-back | No competitor documented at this depth |
| Three-tier token spec + public theme API | Primitive → semantic → component (~202 component tokens via `pnpm tokens:docs`), semver-tracked | SiteReal has 18 switchable modules; Stacki/Instatic thinner |
| Formal shortcut registry with lint | Collision detection, scope terms, declaration lint, canvas key relay, `⌘/` panel + `⌘K` palette | No competitor has an equivalent formal system |
| Multi-breakpoint simultaneous "All" view | All breakpoints visible side by side in a pannable/zoomable canvas | SiteReal ships this; Stacki/Instatic are one-at-a-time |
| Patch-based DOM update | Diffs and patches the preview DOM in place for most edits | No competitor documents the same mechanism |
| Project-owned breakpoints | Add/rename/reorder/pause; any breakpoint can be base | Fixed or less configurable in all three competitors |
| WCAG AA accessibility | Full audit and pass in 0.2.0 | No competitor has documented a full WCAG pass |

---

## Product grades

### Methodology

Each product is scored against the baseline gap tables above (111 capability slots). Each
capability scores 1 point (confirmed ✅), 0.5 points (partial ⚠️), or 0 (not confirmed ❌,
unknown, or — not a product goal). A dropped row stays in the set, because competitors may
still ship it.

Scores are reported by area and overall. Each baseline table ends with a **Grade** row: points
over capacity, then the rounded percent for that area. Those grades must match a recount of the
cells above them. **Important caveat for SiteReal:** it is a closed-source binary — the audit is
based on the marketing site, one third-party review, and release history. Many features are almost
certainly present but cannot be confirmed. The SiteReal score is a documented-evidence floor, not
a true capability ceiling.

### Area breakdown

| Capability area | Caps | AtomCrafter | SiteReal | Stacki | Instatic |
|---|---|---|---|---|---|
| Canvas & editing | 14 | 9.5 | 4.5 | 9.0 | 10.0 |
| Style panel | 12 | 11.0 | 3.0 | 10.0 | 1.0 |
| Components & props | 11 | 2.5 | 2.0 | 9.0 | 2.5 |
| Loops & data binding | 5 | 2.0 | 1.0 | 5.0 | 3.0 |
| CMS & content | 13 | 2.0 | 4.0 | 2.5 | 9.0 |
| Design system | 6 | 4.5 | 4.0 | 1.5 | 3.5 |
| Pages & assets | 9 | 5.5 | 2.0 | 5.0 | 4.5 |
| AI & MCP | 5 | 1.0 | 1.0 | 3.0 | 4.0 |
| Deploy & publishing | 13 | 2.0 | 7.0 | 8.0 | 1.0 |
| Collaboration | 7 | 0.0 | 0.0 | 4.0 | 5.0 |
| Distribution & extensibility | 8 | 3.0 | 6.0 | 6.0 | 3.0 |
| UX & shortcuts | 8 | 6.5 | 0.5 | 2.0 | 1.5 |
| **Total** | **111** | **49.5** | **35.0** | **65.0** | **48.0** |
| **Score** | | **45%** | **32%** ⚑ | **59%** | **43%** |

⚑ *SiteReal score is a confirmed-evidence floor. Estimated true score: ~45% if internals were
auditable. The audit source had access only to the marketing site, one third-party review, and
release metadata for a closed-source binary.*

### Overall scores

| Product | Version | Score | Notes |
|---|---|---|---|
| **Stacki** | v1.0.7 | **59%** | Strongest style panel and props system of any builder here; loop binding is the best in class; weaker on CMS depth, design system, and collaboration |
| **Instatic** | v0.0.21 | **43%** | Deepest CMS, richest AI tooling, strongest collaboration; weaker on canvas UX and deploy (self-hosted model); not Astro-native |
| **AtomCrafter** | v0.3.4 | **45%** (49.5/111) | Strongest UX/shortcut system, deepest WordPress integration, formal three-tier token spec. Interaction, column guides, pseudo layers, multi-select, the raw CSS toggle, selector presets, page rename with in-folder reorder, and style panel depth are on main (unreleased). External editor sync is dropped. Major gaps remain in deploy, collaboration, CMS breadth, and Command Palette Waves 2–3 |
| **SiteReal** | v1.0.1 | **32%** ⚑ | Best direct-deploy story; pricing model and Linux support lead the field; score understated by limited audit access |

### Reading the numbers

No product scores above 60%. This is a young space — every tool here shipped its v1.0 within the
last three months. The scores reflect breadth of confirmed shipped features, not quality or
polish. AtomCrafter's 45% is 49.5 of 111 after this refresh. That score covers UX infrastructure (shortcuts,
tokens, accessibility), deep WordPress integration, and the editing work already on main
(inline text, style responsive dots, Interaction, column guides, pseudo layers, multi-select,
the raw CSS toggle, selector presets, page rename with in-folder reorder, and style panel depth). Deploy, CMS breadth, collaboration, and Command Palette Waves 2–3
still dominate the open roadmap.

The 8-phase roadmap above closes the gap. Finishing Phases 1–3 would bring AtomCrafter to roughly
55–60% — peer with or ahead of Stacki across the full capability set.

---

*Competitive audit sources:*
- `docs/app/competitive-benchmarks/atomcrafter-audit.md`
- `docs/app/competitive-benchmarks/sitereal-audit.md`
- `docs/app/competitive-benchmarks/stacki-audit.md`
- `docs/app/competitive-benchmarks/instatic-audit.md`
