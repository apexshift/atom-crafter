# Stacki Competitive Audit

**Subject:** [flowtricks/stacki](https://github.com/flowtricks/stacki) — Visual Builder for Astro  
**Audit date:** 2026-11-05  
**Latest version at audit:** v1.0.7 (tagged 2026-11-05T02:03:00Z)  
**Prior research incorporated:** `docs/research/stacki-props-gate.md`, `docs/research/stacki-component-properties-parity.md`, `docs/research/atom-crafter-props-deltas.md`

---

## Core Value Proposition

Stacki is a **desktop-first visual builder for real Astro projects** — not a hosted page builder that generates a framework export. Its stated constraint is that it edits files that are _also_ edited by hand and by AI assistants; source is always authoritative. The primary audience is developers who want to hand off visual editing to designers/content editors without breaking the codebase. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))

Three delivery modes ship from the same codebase:

1. **Desktop app** — Electron, Mac (Apple Silicon + Intel), Windows, Linux (AppImage + .deb). Signed and notarized official builds auto-update via `electron-updater` from the `stacki-releases` repo. ([README, Releases section](https://github.com/flowtricks/stacki/blob/main/README.md))
2. **Hosted Studio** — `npm create stacki@latest` adds a Cloudflare Workers + Containers deployment to any existing Astro project. The studio lives at `/studio` on the site's domain. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))
3. **MIT open source** — the entire editor source is public. "Fork it, build on it, ship your own version." ([README](https://github.com/flowtricks/stacki/blob/main/README.md))

**License:** MIT  
**Author:** Timothy Ricks (`hello@timothyricks.com`)  
**Stars:** 456 | **Forks:** 105 (as of audit date)  
**Homepage:** no separate marketing site linked from the repo; primary identity is the GitHub repo itself.

---

## Feature Inventory

### Editing Canvas

- **Live preview** — the app runs `astro dev` for the opened project and embeds it in an iframe. Edits auto-save at a 300 ms debounce; Astro's HMR updates the canvas immediately. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))
- **DOM-to-source selection** — an injected canvas script maps DOM elements back to their `.astro` source node. Single-click selects; hover outlines the element. ([codebase.md](https://github.com/flowtricks/stacki/blob/main/docs/codebase.md))
- **Double-click to drill** into a component file. The app pushes an `editStack` entry; Escape pops it. Nested drills are supported. ([stacki-props-gate.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-props-gate.md))
- **Canvas text editing** — double-click text on the canvas to edit it in place. Editing preserves typography and nested spans. Introduced in v0.1.94. ([stacki-releases v0.1.94](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.94))
- **Device selector** — compact selector for responsive viewports. ([v0.1.74 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.74))
- **Column guides** — overlay grid over the preview with configurable count, color, and opacity. Auto-connects to a `--site-columns` CSS variable when present. Added in v0.1.59–0.1.60. ([v0.1.59](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.59), [v0.1.60](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.60))
- **Canvas interaction toggle** — suspends selection/hover to let the user click links, buttons, forms, etc. in the preview. Added v0.1.94. ([v0.1.94 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.94))
- **Code fallback** — pages whose markup is too complex for the visual model open in a full CodeMirror code editor with live preview intact. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))
- **Pseudo-element layers** — `::before` and `::after` are Navigator layers; selecting one outlines its box and shows only the matching selectors. Added v1.0.2. ([releases.md 1.0.2](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))

### Components

- **Palette** — every component in `src/components` appears in the palette. Drag to insert or double-click to append. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))
- **Navigator** — left-rail tree of the page's element hierarchy. Drag to reorder, click `✕` to remove. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))
- **Package component libraries** — `.stacki/component-sources.json` can register npm packages as component sources. Components appear in the palette without being copied into the project. Supports package directory paths and import prefixes. Max 16 sources / 10,000 components. ([docs/package-components.md](https://github.com/flowtricks/stacki/blob/main/docs/package-components.md))
- **Insertion recipes** — `.stacki/components.json` stores per-component insertion defaults (initial text, nested children, numeric props). Recipes nest and reference package components. ([docs/package-components.md](https://github.com/flowtricks/stacki/blob/main/docs/package-components.md))
- **Component Properties panel (K)** — left-rail schema editor available only while a component/layout file is open. Edits the authored `interface Props` / `Astro.props` declaration, not a parallel schema. Features:
  - Add / remove / drag-reorder props (ArrowUp/Down keyboard reorder on the grip).
  - Property settings draft: name, type, options (literal union), required, readonly, default, JSDoc tooltip.
  - Searchable type catalogue (string, number, boolean, Options/union, array, tuple, record, object, function, Date, Promise, bigint, symbol, null, undefined, unknown, never, void, any).
  - Braces toggle to free-form type expression input.
  - Literal/expression default toggle for simple types; expression defaults use a scoped DataPicker.
  - Literal-union Options list: add, drag-reorder, click-to-edit popover, min-one enforcement.
  - Project-wide rename with pre-write validation (dynamic spreads, computed access, forwarded props, symlinks, etc. are refused before writing).
  - External file-change auto-refresh; no manual reload control.
  - `advanced` / `override` / `restricted` per-prop editing modes with reason text.
  ([docs/component-properties.md](https://github.com/flowtricks/stacki/blob/main/docs/component-properties.md), [stacki-component-properties-parity.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-component-properties-parity.md))
- **Instance Settings panel (right rail)** — PropsPanel shows instance attribute fields driven by the component's scanned prop schema. Fields: class, attrs, comment, slot (collapsible "Settings" subgroup), plus a Content rich-text field for inline children. No Props | Content mode switch — schema and instance are on opposite rails. ([stacki-props-gate.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-props-gate.md))
- **New prop model (v1.0.4)** — a unified prop model shared across all panels. Every prop shape Astro can express reads correctly; code-only props show "Set in code" instead of a text box. Required props are marked, defaults are dimmed as placeholders, deprecated props are tagged, colour props get a swatch. Prop kinds: Text, Number (with min/max/decimals), Switch (with On/Off labels), Choice, List, Image, Group, Link, Attributes, Collection item. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md), [docs/plans/prop-controls.md](https://github.com/flowtricks/stacki/blob/main/docs/plans/prop-controls.md))
- **Bind dot** — the bind dot on a class, data attribute or text lists the component's props and allows creating a new one (name, tooltip, default and kind). Added v1.0.4. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Making a component** — extracting a selection into a new component file; leaving page CSS untouched. ([v1.0.4 commits](https://github.com/flowtricks/stacki/commit/e05d9756))

### Loops and Data Binding

- **Loop settings** — a loop's Settings panel works like a collection list builder. Source: a tree of Astro and Sanity collections, the page's lists, None, or a Custom typed list. Settings: Items (Dynamic or Selected, drag-to-order), Filters (all/any conditions), Sort (natural text, length, list size, image file size, or Custom code), and Limit items. Added v1.0.0. ([releases.md 1.0.0](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Linked list settings** — Filters, Sort, Show, Skip, and Selected items link to component properties with a purple dot. "New property" asks for name, tooltip, and default; linked settings show as a purple bar. A page using the component edits the property with the same editors. Added v1.0.0. ([releases.md 1.0.0](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Loop body in Fragment** — text dropped into a loop is wrapped in `<>…</>` so Astro reads it as markup, not an expression. Fixed v1.0.7. ([releases.md 1.0.7](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Astro `.map()` callbacks** — recognizes async, function, block, typed, destructured, and referenced forms. Added v0.1.76. ([v0.1.76 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.76))
- **Data picker source marks** — the data picker marks where values come from: the component on its props heading, Astro on Content Collections, and the CMS mark on each collection. Added v1.0.7. ([releases.md 1.0.7](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))

### CMS and Content Collections

- **CMS panel** — scans JSON, exported data modules, current-page frontmatter, and declared content loaders. Adapts Astro's native content collection controls. ([studio/docs/architecture.md — CMS section](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))
- **Collection list** — each collection entry can show its picture, slug, required fields, and titles. Entry pictures use root paths from public/ and project root (Astro-consistent). Fixed in v1.0.1. ([releases.md 1.0.1](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Sanity integration** — Sanity collections appear as loop sources; Sanity loop item fields can be bound. Added during loop settings work (v1.0.0–1.0.2). ([releases.md 1.0.0](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Editable slugs** — CMS entry slug editing. Added v1.0.4 (via `feat(cms)` commit `4eae874a`).
- **Schema inspection** — runs the project's config in a bounded worker process; process and snapshot removed after each request. Changes bounded to 50 source files. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))
- **Optional live SSR collections** — noted as a future D1/R2 adapter in the Studio architecture docs; not yet shipped. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))

### Design System / Style Panel

- **Full CSS style panel** — the most complete feature surface. Per the Studio parity audit, 220 of 231 upstream modules are byte-identical between Desktop and Studio; 11 are adapted for browser transport. Coverage includes: ([studio/docs/style-panel-parity.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/style-panel-parity.md))
  - Selector chips (component-green, stylesheet-blue, inherited/global-gray, active, hover, pending) with add, deselect, suggest, global/inherited toggles.
  - Base and conditional (media query) contexts; query creation, nesting, editing, deletion; CSS code editing with source-preserving serialization.
  - Flex/grid child, layout, spacing, size, position, typography, backgrounds, borders, effects, custom properties — all with expandable sub-controls.
  - Variable connections, color resolution, font choices, value stepping/scrubbing, spacing modifier gestures, provenance and inherited-source navigation.
  - Background images and gradients, layer ordering/removal, shadows, transforms, transitions, filters, clipping, cursor, pointer-event controls.
  - Live changes, committed writes, save/error indicators, undo/redo.
- **Variable chooser (v1.0.4)** — scrolls from the custom-value box; a chip opens on its own variable; typing `var(` or `--` triggers suggestions; ↑/↓ previews variables live; a pick replaces selected text; only variables that fit the property are offered. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Nested selectors** — `.faq_summary{&::before}` written inside the existing rule. Added v1.0.2. ([releases.md 1.0.2](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Fuzzy class suggestions** — `"btnprim"` finds `button-primary`; classes matched from markup and scripts across `src/` and `public/`. Added v1.0.4. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Class chip editing** — click between class chips to type; Delete removes a selected class when it is written literally. Added v1.0.4. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Grid editor** — opens as a pop-up over the Style panel; easing and clip-path editors similarly. ([releases.md 1.0.3](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Global style blocks** — every new Style Block is `<style is:global>`. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Variable connection** — variable connects to CSS token; class-expression handling for Astro. ([studio/docs/style-panel-parity.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/style-panel-parity.md))
- **Variables panel** — dockable, resizable window for CSS custom properties; group menus remain clickable above it; shared horizontal scrollbar. Added v0.1.84. ([v0.1.84 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.84))

### Pages

- **Pages panel** — browse all pages in `src/pages`; create new pages including nested routes (e.g. `blog/post-1`); delete pages. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))
- **Page rename** — with live conflict checks and project link updates. Added v0.1.94. ([v0.1.94 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.94))
- **Page and folder drag-reorder** — saved in `.stacki/pages.json`, shared between Desktop and Studio. Added v0.1.66. ([v0.1.66 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.66))
- **Layout management** — choose which layout from `src/layouts` wraps a page; edit layout props. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))

### Assets

- **Assets panel** — grid browser. Widens to add thumbnail columns as the panel widens. ([v0.1.84](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.84))
- **Bulk WebP/AVIF conversion** — select images, convert at 95% size/quality, update static site references, move originals to Trash. Added v0.1.57. ([v0.1.57 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.57))
- **Automatic asset cleanup** — uploaded asset copies are released after their contents are committed to GitHub; unpublished changes are retained. Added v0.1.74. ([v0.1.74 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.74))
- **Upload limits (Studio)** — 20 MB per file, 200 public asset files, 100 MB total. ([studio/docs/cloudflare.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/cloudflare.md))

### Git and GitHub Integration

- **Branch chip** — title-bar chip shows current branch and dirty state. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))
- **Branch operations** — switch, create, commit, push, publish a new repo to GitHub (via `gh` CLI). Added since initial release.
- **Pull from GitHub** — pull incoming GitHub changes from the Git panel. Added v0.1.70. ([v0.1.70 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.70))
- **Changed-file filter** — filter by Changed, New, or Deleted; sort by file path or status. Added v0.1.70. ([v0.1.70 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.70))
- **Merge review** — wider, editable final-code view with branch-colored highlights. Keep independent text/attribute changes, switch individual choices, or make manual overrides. Added v0.1.78. ([v0.1.78 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.78))
- **Pull-request publishing** — select "Open a pull request for review" in Publish settings. Each distinct snapshot gets its own review branch; recovering an existing open PR on re-submit. Available from Desktop and Studio. ([docs/package-components.md — Pull request section](https://github.com/flowtricks/stacki/blob/main/docs/package-components.md))
- **GitHub account management** — connect via browser sign-in; pin per-project; multiple accounts supported. Added v0.1.70. ([v0.1.70 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.70))
- **Search and open existing GitHub repos** from the welcome screen. Added v0.1.57. ([v0.1.57 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.57))

### Publishing and Deploy

- **Cloudflare Pages** — first-class support. Needs an existing Pages project; wrangler auto-install on first connect. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))
- **Cloudflare Workers** — Wrangler config recognized; `--name` deploy preserving routes/bindings/assets. Workers and Pages grouped in one project picker. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))
- **Vercel** — existing project ID and org/team ID via `.vercel/project.json`. Vercel CLI performs the build. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))
- **GitHub-only** — commit + push without a local build or publish hooks; works with GitHub Actions CI. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))
- **Advanced automation hooks** — up to 8 `package.json` scripts before/after publish; `STACKI_PUBLISH_TARGET` env var tells hooks which action ran. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))
- **Incoming-changes check** — before Desktop commits, it checks the remote branch for incoming commits. No silent force-push. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))
- **Desktop resource budgets** — Git inspection up to 100,000 files / 8 GiB; hosting snapshot up to 10,000 files / 256 MiB; 10 min command timeout; 1 MiB output cap. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))

### Collaboration (Studio only)

- **Yjs shared editing** — one Yjs text document per source file. Minimal source edits preserve unrelated bytes. Each editor's undo is independent. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))
- **Selection sharing** — every editor can see selections; settings/style panel shows the owner and a "Take over" action. Takeover is atomic; stale requests rejected. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))
- **Cursor presence and chat** — 50 ms coalesced, ephemeral cursor positions with preview-element anchoring. Cursor chat (160 char max) follows the physical pointer; never enters source or undo history. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))
- **GitHub sync** — incoming source changes checked at most once per minute per active editor; disjoint edits merge; conflicts let the editor choose draft or GitHub version. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))
- **Access control** — `repository` mode: GitHub collaborators with Write/Admin permission; `github` mode: anyone who completes GitHub sign-in. ([studio/docs/cloudflare.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/cloudflare.md))
- **Pausing** — editor pauses on hidden tab or after 5 min inactivity (once saves/requests finish), releasing preview and collaboration connections. ([studio/docs/cloudflare.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/cloudflare.md))
- **Capacity** — single Cloudflare Container (1 vCPU / 6 GiB RAM / 12 GB disk); 30 connections per file room; 100 opened documents; 3-minute sleep timeout. ([studio/docs/cloudflare.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/cloudflare.md))

### AI

- **⇧⌘C "copy selection for AI"** — copies the current selection as a trail of `file:line-range` pointers (page → each drilled component → node), pasteable into Claude Code or any AI chat. First-class feature; "making the project legible to AI tools is a first-class design goal." ([README](https://github.com/flowtricks/stacki/blob/main/README.md))
- **AI chat panel (Studio)** — up to 20 local chats, 3 simultaneous requests, 40-message history per chat; vision-capable model support; image attachment (up to 4, 20 MB each). Source changes remain proposals until "Apply to draft"; stale proposals cannot overwrite newer changes; 15-minute server expiry. ([studio/docs/ai-chat.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/ai-chat.md))
- **Voice input** — browser Web Speech API for microphone dictation into the chat composer. No paid transcription. ([studio/docs/ai-chat.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/ai-chat.md))
- **Provider-agnostic** — `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`; supports any OpenAI-compatible `/chat/completions` endpoint including local models. No default AI provider; no charges by default. ([studio/docs/ai-chat.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/ai-chat.md))
- **Enum hover preview** — hovering a Choice prop value renders the component with that value via private Astro render; full HTML snapshot sent to a 16 MB browser cache. Click commits through the normal source editor. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))

### Project Creation

- **"Start from Lumos"** — creates a new project from the Lumos (Stacki's design-system framework) scaffold.
- **"Start from Astro"** — calls Astro's official scaffolder with a folder/name picker. Added v0.1.76. ([v0.1.76 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.76))
- **Package manager choice** — npm or pnpm when creating a new project. Added v0.1.79. ([v0.1.79 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.79))
- **npm installer** — `npm create stacki@latest`; installs the Studio source into an existing Astro project. Available on npm as `create-stacki`. ([docs/create-stacki.md](https://github.com/flowtricks/stacki/blob/main/docs/create-stacki.md))

### Terminal

- **Built-in terminal** — node-pty powered; starts with measured dimensions. Desktop only. ([codebase.md](https://github.com/flowtricks/stacki/blob/main/docs/codebase.md))

### Pricing

No pricing information is published. The product is MIT licensed and open source; there is no SaaS subscription visible in the repo. The hosted Studio runs on the user's own Cloudflare account (Workers Paid + Containers required). There is no mention of a hosted managed service, freemium tier, or paid plan in any file examined.

---

## UX / UI Observations

### Navigation and Panel Layout

- **Two-rail layout** — left rail (Navigator, Pages, Components palette, Properties, Assets, CMS, etc.) + right rail (Style, Settings). The right rail only shows two tabs: **Style** and **Settings**. ([stacki-props-gate.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-props-gate.md))
- **Properties tab is contextual** — it only appears in the left rail when the open file is a component or layout (`kind: 'component'`). Leaving the file removes the tab; shortcut `K` is likewise gated. This avoids a "dead" tab. ([stacki-props-gate.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-props-gate.md))
- **Schema and instance are on opposite rails, not toggled** — schema authoring (Properties / left) and instance value editing (Settings / right) can be used simultaneously while drilled into a component. This is the most distinctive structural difference from Atom Crafter. ([stacki-props-gate.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-props-gate.md))
- **Resizable side panels** — panels remember their bounded widths; asset grids add columns as the panel widens. ([v0.1.84](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.84))
- **Dockable windows** — Variables opens as a dockable, resizable window rather than a fixed side panel. ([v0.1.84](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.84))

### Onboarding

- **Welcome screen** — a WebGL animated background (from the launch reel); quick actions: Open Project, Open from GitHub, Start from Lumos, Start from Astro. Added v1.0.4 / v0.1.76. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Split buttons** — welcome screen uses split buttons (e.g. "Open Project → Open from GitHub") to reduce clutter while exposing options. ([v0.1.57](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.57))
- **No manual guide UI** — `.stacki/guide.json` removed in v0.1.92; guide preferences only written on first change. ([v0.1.92 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.92))

### Component and Props UX

- **Inline property settings** — clicking a prop row opens an in-panel settings draft; there is no modal or separate window. ([stacki-component-properties-parity.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-component-properties-parity.md))
- **Prop click never opens raw TypeScript** — clicking a restricted or complex prop shows a read-only settings draft with an explanatory reason string, never a jump to source. ([stacki-component-properties-parity.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-component-properties-parity.md))
- **Designer vocabulary in prop kinds** — the prop-controls redesign (v1.0.4) uses "Text, Number, Switch, Choice, List, Image, Group, Link, Attributes, Collection item" in the primary UI; the TypeScript type is in an "Advanced" disclosure. ([docs/plans/prop-controls.md](https://github.com/flowtricks/stacki/blob/main/docs/plans/prop-controls.md))
- **Required props marked visually** — purple `*` on the row; instances mark required props distinctly from optional ones. ([stacki-component-properties-parity.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-component-properties-parity.md))
- **Colour prop swatch** — colour props get a swatch on the instance panel. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Deprecated prop tagging** — instances tag deprecated props. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Global saving overlay** — "Saving component properties…" (`role="status"`, cursor progress) blocks all interaction during a property write cycle. No silent background save. ([stacki-component-properties-parity.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-component-properties-parity.md))
- **Option reorder commits immediately** — reordering a literal-union option on an existing prop commits without waiting for Save; a failed commit rolls back. ([stacki-component-properties-parity.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-component-properties-parity.md))

### Style Panel UX

- **⌘Enter** — puts the caret in the selector field. **→** in the empty field autocompletes the parent's class up to its last underscore (`button-primary` → `button-primary_`). ([releases.md 1.0.2](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Value scrubbing** — step values with arrow keys and scrub with pointer in CSS number fields. ([studio/docs/style-panel-parity.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/style-panel-parity.md))
- **Enum hover preview** — hovering a Choice prop or CSS token previews the result live on canvas without committing. ([studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md))
- **Undo while typing** — undo and redo work while typing in Style fields and the custom-value box. Added v1.0.4. ([releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))

### Canvas Text Editing UX

- **Double-click to edit text directly** — single-click selects; double-click enters inline text edit. Shared variables and supported CMS fields are safely updated. Added v0.1.94. ([v0.1.94 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.94))
- **Rich text controls for HTML** — HTML elements get rich-text controls; dates get a calendar chooser. Added v0.1.75. ([v0.1.75 release notes](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.75))

### Error and Toast UX

- **Actionable toasts** — loading and saving errors appear as actionable toasts; toast icons differentiate kind (white=info, green=success, orange=warning, red=error). Added v1.0.1. ([releases.md 1.0.1](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))
- **Operation errors are never silent** — in-use delete, rename collisions, write failures all surface as visible `role="alert"` regions; no silent no-op. ([stacki-component-properties-parity.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-component-properties-parity.md))

### Publishing UX

- **Hosting-aware Publish button** — "Changes to deploy" vs "Up to date" status; "All changes are up to date" tooltip when disabled. Discovery runs independently of local change checks. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))
- **Provider autodiscovery** — Publish settings lists Cloudflare/Vercel projects grouped by account; selecting a project pre-fills all required fields. 1-minute result cache; Refresh bypasses cache. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))
- **No automatic merge/rebase on conflict** — incoming commits stop publishing and direct the user to Pull; no silent force-push or stash. ([docs/publishing.md](https://github.com/flowtricks/stacki/blob/main/docs/publishing.md))

### Keyboard Shortcuts (documented)

| Shortcut | Action |
|---|---|
| `K` | Open Properties panel (component/layout files only) |
| `⇧⌘C` | Copy current selection as AI-readable file:line pointers |
| `⌘K` | Open insert palette |
| `⌥P` | Toggle preview |
| `⌘Enter` | Put caret in selector field |
| `Escape` | Close drilled component / back out of drill-in |
| `D` | Show Settings (Atom Crafter; Stacki uses no documented `D` binding) |

Sources: ([README](https://github.com/flowtricks/stacki/blob/main/README.md), [releases.md 1.0.4](https://github.com/flowtricks/stacki/blob/main/docs/releases.md), [stacki-component-properties-parity.md](https://github.com/apexshift/atom-crafter/blob/main/docs/research/stacki-component-properties-parity.md))

---

## Differentiators vs Generic Builders

1. **Source-preserving round-trip** — Stacki never rewrites code it did not explicitly change. Comments, formatting, attribute order, hand-written expressions, and markup constructs outside the visual model are preserved verbatim. This is the core architectural constraint (explicitly stated). ([codebase.md](https://github.com/flowtricks/stacki/blob/main/docs/codebase.md))

2. **AI-first legibility** — `⇧⌘C` to copy selection as file:line pointers is a first-class shortcut. The README describes "making the project legible to AI tools" as a first-class design goal. The editor itself is built with Claude (Co-Authored-By in commit messages). ([README](https://github.com/flowtricks/stacki/blob/main/README.md))

3. **Desktop-first with a cloud path** — the Desktop app is the primary product; Studio is an additive cloud layer sharing the same codebase, not a separate product. This avoids the architecture tax of building desktop as an afterthought. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))

4. **Astro-native model** — the visual model is derived purely from `.astro` source: `interface Props`, `Astro.props`, content collections, layouts, component imports. No proprietary markup, no sidecar schema files for the editor itself (only `.stacki/` config for settings). ([codebase.md](https://github.com/flowtricks/stacki/blob/main/docs/codebase.md))

5. **Props from code without a sidecar** — the Properties panel edits the actual `interface Props` TypeScript declaration. Renames propagate project-wide through the TypeScript AST. No schema registry separate from the source. ([docs/component-properties.md](https://github.com/flowtricks/stacki/blob/main/docs/component-properties.md))

6. **Loop/collection builder at the page level** — the loop settings panel (v1.0.0) exposes Astro content collections, Sanity, inline lists, and manual lists through a single visual binding surface without leaving the page canvas. ([releases.md 1.0.0](https://github.com/flowtricks/stacki/blob/main/docs/releases.md))

7. **Style panel matches Webflow-class depth** — the style panel surface is the most CSS-complete among Astro-native builders, covering selectors, conditional contexts, all layout modes, transforms, effects, variables, and provenance navigation. ([studio/docs/style-panel-parity.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/style-panel-parity.md))

8. **MIT license with self-host path** — competitors can be forked. The npm installer lets teams host their own Studio on their own Cloudflare account. No vendor lock-in by design. ([README](https://github.com/flowtricks/stacki/blob/main/README.md))

---

## Gaps and Unknowns

The following items are either explicitly stated as not yet implemented, or could not be confirmed from the available source:

| Area | Status | Source |
|---|---|---|
| **Markdown body rich text** | Only plain Markdown editing; no WYSIWYG rich text editor for `.md` body content. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Collection validation schemas / reference pickers** | "not yet implemented" in Studio architecture docs. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **GitHub file history / branch switching in Studio** | Not implemented; operator-managed refresh required for external binary/config changes. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **File rename/delete UI in Studio** | Not implemented. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Loop binding renames** | "Require Code so references are not silently broken." — visual rename of a bound loop variable is blocked. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Cross-file clipboard imports** (copy component between files) | "not implemented" in Studio. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Layout switching in Studio** | "not implemented." | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Complete accessibility parity** | "not implemented." | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Live SSR collections (D1/R2)** | Noted as a future adapter; not yet shipped. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Native Wayland / ARM64 Linux** | "not currently tested." | [README](https://github.com/flowtricks/stacki/blob/main/README.md) |
| **Offline service worker** | No offline load without network; local edits retained but no full offline mode. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Multi-tenant provisioning** | Single Container per project; no distributed scaling. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Deployment rollback UI** | Not implemented. | [studio/docs/architecture.md](https://github.com/flowtricks/stacki/blob/main/studio/docs/architecture.md) |
| **Pricing / commercial plans** | No evidence of a paid tier, managed hosting, or revenue model in any repo file. Unknown if planned. | — |
| **Marketing website** | No `homepage` URL in `package.json`; no linked marketing site in README. Discovery of the product appears to rely entirely on GitHub and npm. | [package.json](https://github.com/flowtricks/stacki/blob/main/package.json) |
| **npm install count** | WebFetch to npmjs.com was unavailable during this audit; exact download figures unknown. | — |
| **Windows-specific limitations** | Some edge cases in release notes (Windows-reserved ports, Bun on Windows not found by Wrangler installer, Windows watcher corrections). Full Windows parity status is not documented. | Various release notes |

---

## Release Timeline and Maturity

| Milestone | Date | Notes |
|---|---|---|
| Repo created | 2026-04-06 | First commit; initial public repository. ([GitHub API](https://github.com/flowtricks/stacki)) |
| Earliest surviving tag | v0.1.57 (first release with detailed notes) | Active development visible from release notes. |
| v0.1.0 series | 2026-04–10 (inferred) | 99 pre-1.0 tags indicate active development through most of 2026. |
| v0.1.57 — first substantial changelog | 2026-10-19 | 289 desktop test suites, 211 Studio tests; image conversion, GitHub search, Navigator drag fixes. |
| v0.1.70 | 2026-10-22 | Major publishing and Git panel overhaul; PR workflow. |
| v0.1.75–76 | 2026-10-23–24 | HTML/date editors; `.map()` callback support; pnpm + npm choice. |
| v0.1.78 | 2026-10-24 | Merge review editor with branch colors. |
| v0.1.84 | 2026-10-27 | Variables window; resizable panels; sibling placement inside loops. |
| v0.1.90 | 2026-10-29 | Apple Silicon + Intel split installers. |
| v0.1.94 | 2026-10-29 | Canvas text editing; canvas interaction toggle; page rename. |
| **v1.0.0** | **2026-11-01** | Collection list / loop settings; linked list settings; selectors panel. Major milestone. |
| v1.0.2 | 2026-11-04 | Pseudo-element layers; loop settings improvements; Style panel nested selectors; PR publishing. |
| v1.0.4 | 2026-11-04 | Unified prop model; variable chooser; fuzzy classes; `⌘K`/`⌥P` shortcuts; Lumos data picker. |
| **v1.0.7** | **2026-11-05** | Loop text in Fragment fix; data picker source marks. Latest at audit. |

**Velocity:** approximately 7 version tags in the 4 days surrounding the audit (2026-11-01 to 2026-11-05), pointing to intensive active development. The project went from v0.1 to v1.0 on 2026-11-01, coinciding with the loop settings / collection list feature completion.

**Testing infrastructure:** 289 desktop test suites and 211 Studio browser tests at v0.1.57; test count has grown since. TypeScript strict mode (no `any`, no non-null assertions, exact-optional-property checking). Performance benchmark suite (`bench:render`, `bench:canvas`, `bench:page-edit`). An `editor-core-tracker.md` documents a failed and then passed attempt at a new intent-based editor core with strict latency thresholds (keystroke→disk p95 ≤ 350 ms). ([docs/editor-core-tracker.md](https://github.com/flowtricks/stacki/blob/main/docs/editor-core-tracker.md), [v0.1.57](https://github.com/flowtricks/stacki-releases/releases/tag/v0.1.57))

**Maturity assessment:** Early production quality. The 1.0.x series indicates the author considers the core loop stable. The Studio collaboration layer carries explicit "not production certified" caveats for multi-tenant scenarios, but the Desktop app and single-user Studio are clearly production-grade for Astro-based development workflows. The project is solo-maintained (Timothy Ricks) with AI assistance.
