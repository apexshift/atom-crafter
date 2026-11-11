# Instatic Competitive Audit

**Date:** 2026-11-05
**Auditor:** Research agent
**Sources:** GitHub repo (https://github.com/corebunch/instatic), all docs/ and feature docs, full release history v0.0.1–v0.0.21, package.json, architecture.md, editor.md.

---

## 1. Core Value Proposition

Instatic positions itself as an open-source, self-hosted alternative to Webflow, Framer, and WordPress in one. Its stated pitch: a visual editor, content management engine, and static-page publisher running inside a single Bun process, with no cloud vendor lock-in.

The output philosophy is a hard technical constraint: published pages are plain semantic HTML and compact, hashed CSS bundles — no framework runtime, no React, no hydration overhead on the visitor side. A ~1.1 kB `IntersectionObserver` snippet handles genuinely dynamic holes only where the publisher auto-detects them. ([architecture.md](https://github.com/CoreBunch/Instatic/blob/main/docs/architecture.md))

Built by the team behind Motion.page and Core Framework (a popular CSS utility/token framework for WordPress Bricks Builder). The design-token system inside Instatic is called Core Framework and is a first-party feature, not a third-party dependency.

**Key positioning claims:**
- "Genuine site ownership without legacy platform constraints." (README)
- One self-hosted process replaces Webflow (visual editing), a CMS (content), and a host (publishing).
- Pre-1.0, intentionally. The team describes it as early-stage and is signalling API stability ahead of a 1.0 milestone. ([README](https://github.com/corebunch/instatic/))

---

## 2. Feature Inventory

### 2a. Editing Canvas

| Feature | Detail | Source |
|---|---|---|
| Visual drag-and-drop editor | React 19 + dnd-kit canvas rendering via per-breakpoint iframes | [editor.md](https://github.com/CoreBunch/Instatic/blob/main/docs/editor.md) |
| Design mode | Multi-breakpoint side-by-side view, pan/zoom, 50% default zoom | [editor.md](https://github.com/CoreBunch/Instatic/blob/main/docs/editor.md) |
| Live mode | Single real-size iframe, 100% zoom, editable, scrollable | [editor.md](https://github.com/CoreBunch/Instatic/blob/main/docs/editor.md) |
| Inline text editing | Double-click-to-edit on canvas (landed v0.0.4) | [v0.0.4 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.4) |
| Layers/Explorer panel | Left sidebar Explorer (tabbed) with page tree layers, file explorer, component browser | [v0.0.8 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.8) |
| Properties/Selectors panel | Right-panel property controls per module; Selectors panel for CSS class management; Hover preview on rows + Used filter (v0.0.15) | [editor.md](https://github.com/CoreBunch/Instatic/blob/main/docs/editor.md) |
| Panel undocking | Floating panels can undock independently (v0.0.18) | [v0.0.18 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.18) |
| Drag media onto canvas | Drag media assets from Media panel directly onto canvas (v0.0.8) | [v0.0.8 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.8) |
| Undo/redo | Patch-based history (O(change) per step, not O(site-size)); per-document undo in collab mode | [editor.md](https://github.com/CoreBunch/Instatic/blob/main/docs/editor.md) |
| Multi-select | Apply classes to all selected elements simultaneously (v0.0.21) | [v0.0.21 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.21) |
| URL-deep-linkable state | Each workspace/page/row is bookmarkable via query string | [editor.md](https://github.com/CoreBunch/Instatic/blob/main/docs/editor.md) |
| Real-time collaboration | CRDT co-editing via Yjs, continuous persistence, reconnect recovery, per-document undo (v0.0.15) | [v0.0.15 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.15) |
| TypeScript script tooling | Worker-isolated TS language service with DOM-aware completions, hover, diagnostics (v0.0.17) | [v0.0.17 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.17) |
| Canvas ring tokens | Three distinct neon ring colours: selected (green), hovered (pink), selector-match (orange) | [editor.md](https://github.com/CoreBunch/Instatic/blob/main/docs/editor.md) |

**First-party block modules:** `base.container`, `base.text`, `base.image`, `base.button`, `base.link`, `base.svg`, `base.video` (YouTube embed), `base.list`, `base.loop`, `base.form` + all form primitives, `base.outlet`, `base.visual-component-ref`, `base.slot-outlet`, `base.slot-instance`. ([modules.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/modules.md))

### 2b. Components / Reuse System

| Feature | Detail | Source |
|---|---|---|
| Visual Components (VCs) | Reusable subtrees with typed parameters (string, number, boolean, url, enum, color, image, richText, slot) and named slots | [visual-components.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/visual-components.md) |
| Slot system | Named slots via `base.slot-outlet` nodes inside the VC; consumer gets one `base.slot-instance` per declared slot | [visual-components.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/visual-components.md) |
| Cycle detection | `wouldCreateCycle()` blocks circular VC references before mutations apply | [visual-components.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/visual-components.md) |
| Saved layouts | Save any subtree as a reusable layout, re-insert it exactly (v0.0.4) | [v0.0.4 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.4) |
| Plugin-shipped VCs/layouts | Plugins can ship a `pack/site.json` containing Visual Components, pages, classes, layouts | [plugin-system.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/plugin-system.md) |
| Publisher inlines VCs | Publisher resolves VC refs at render time, no runtime in published HTML | [publisher.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/publisher.md) |

### 2c. CMS / Content

| Feature | Detail | Source |
|---|---|---|
| Unified data model | Pages, posts, VCs, custom collections all live in `data_tables` / `data_rows` — no separate pages table | [architecture.md](https://github.com/CoreBunch/Instatic/blob/main/docs/architecture.md) |
| Content workspace | Editorial UI for collections and entries; Tiptap v3 rich-text body editor | [content-workspace.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/content-workspace.md) |
| Data workspace | Schema management: custom post types, field definitions, table structure | [data-workspace.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/data-workspace.md) |
| Templates | Shared layouts (everywhere, per-post-type, 404 not-found) with composable outlet system | [templates.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/templates.md) |
| Loops / collections | `base.loop` module with `data.rows`, `site.pages`, `site.media`, `entry.field` sources; filterable and orderable (v0.0.17) | [loops.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/loops.md) |
| Dynamic bindings | Token interpolation `{currentEntry.*}`, `{page.*}`, `{site.*}` in published HTML, SEO fields, attributes | [v0.0.17 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.17) |
| Native forms | Visual form builder with database submission to custom `data_tables`; challenge + submit two-step public flow | [cms-native-forms.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/cms-native-forms.md) |
| SEO fields | Per-entry SEO title + description; token interpolation into `<head>` at publish time (fixed v0.0.17) | [v0.0.17 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.17) |
| Media management | Media workspace, folder organisation, WebP variants, BlurHash, AVIF support, responsive `<img sizes>` auto-derived from layout | [media.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/media.md) |
| Site branches | Fork site, preview with shareable link (no account needed), three-way merge review with before/after renders (v0.0.20) | [branches.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/branches.md) |
| Version history | Per-page and per-entry published version list with restore-to-draft (v0.0.20) | [v0.0.20 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.20) |
| Site transfer export/import | Full CMS bundle export/import with table/row merge strategies | [site-transfer.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/site-transfer.md) |
| Super Import | Ingest any existing static HTML/CSS site into the CMS: extracts pages, style rules, media, tokens, custom fonts, scripts, npm module imports | [site-import.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/site-import.md) |
| Audit log | 38-capability audit_events catalog | [audit-log.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/audit-log.md) |

### 2d. Design System

| Feature | Detail | Source |
|---|---|---|
| Core Framework (built-in) | Color scales, type ramps, spacing scales, utility class generators — one tabbed Framework panel | [v0.0.8 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.8) |
| Color tokens | CSS custom-property tokens with shade/tint/transparent variants; CSS Color 4 `hsl()` parsing (fixed v0.0.17) | [v0.0.17 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.17) |
| Typography | Fluid typography scale; Google Fonts install; self-hosted `@font-face` with `font-display` import | [site-import.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/site-import.md) |
| Spacing | Fluid spacing scale | [v0.0.6 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.6) |
| CSS class system | Reusable CSS classes (Selectors panel); scoped classes; ambient rules (`a:hover`, `nav > li`); `@keyframes` support | [css-class-registry.md](https://github.com/CoreBunch/Instatic/blob/main/docs/reference/css-class-registry.md) |
| npm Dependencies panel | In-editor npm registry browser: search, README, advisories, install/remove (v0.0.20); importmap-based runtime resolver | [dependencies.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/dependencies.md) |

### 2e. AI / Integrations

| Feature | Detail | Source |
|---|---|---|
| AI agent (Site scope) | 35-tool agent (6 server-side catalog reads + 29 browser-bridged); edits structure via HTML, styling via CSS | [agent.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/agent.md) |
| AI agent (Content scope) | 15-tool agent for content collections and entries; works against live Tiptap editor | [agent.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/agent.md) |
| Multi-provider AI | Anthropic Claude, OpenAI, OpenRouter, Ollama, any OpenAI-compatible endpoint; no SDK dependencies, direct HTTP/SSE | [agent.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/agent.md) |
| AI image paste | Paste images into agent conversations (v0.0.11) | [v0.0.11 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.11) |
| AI context meter | Compact token usage meter with details (v0.0.11) | [v0.0.11 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.11) |
| MCP server | Instatic acts as an MCP server: hosted OAuth (Claude custom connectors) and personal access tokens (Claude Code, Cursor, etc.); stable MCP 2026-07-28 wire protocol | [mcp-connectors.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/mcp-connectors.md) |
| Plugin system | QuickJS-WASM sandboxed plugins; can add HTTP routes, storage, scheduled jobs, loop sources, canvas modules, media adapters, dashboard widgets, published-page assets, admin UI pages | [plugin-system.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/plugin-system.md) |
| Plugin SDK + CLI | `instatic-plugin init|lint|build|dev`; first-party CLI, TypeScript plugin authoring | [plugin-system.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/plugin-system.md) |
| HTML import (paste) | Paste any HTML fragment into the canvas; converts semantic tags to native modules including form primitives | [html-import.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/html-import.md) |

### 2f. Publishing / Deploy

| Feature | Detail | Source |
|---|---|---|
| Three-layer publish pipeline | Layer A: static bake to disk (atomic two-slot file swap); Layer B: in-memory LRU for dynamic pages; Layer C: `<instatic-hole>` lazy-loading for per-visitor content | [architecture.md](https://github.com/CoreBunch/Instatic/blob/main/docs/architecture.md) |
| Auto-classification | Publisher auto-detects dynamic vs static nodes — no author toggle needed | [publisher.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/publisher.md) |
| Clean output | No framework runtime in published HTML; hashed CSS bundles (reset, framework, style, userStyles); lazy runtime ~1.1 kB only where dynamic | [publisher.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/publisher.md) |
| Image optimisation | WebP variants, responsive `srcset`, auto-derived `<img sizes>` from layout (no manual Sizes field), background-image `image-set()` ladders; BlurHash | [publisher.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/publisher.md) |
| Scheduled publish | Per-page scheduled publish jobs with leader election (Postgres multi-instance safe) | [publisher.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/publisher.md) |
| CSP generation | Auto-generated Content-Security-Policy for published pages; modules can declare additional CSP sources | [v0.0.10 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.10) |
| Deploy targets | Railway (SQLite + Postgres), Render, Docker/VPS; one-click Railway templates | [README](https://github.com/corebunch/instatic/) |
| Databases | SQLite (default, single-instance) or PostgreSQL (multi-author, multi-instance HA) | [architecture.md](https://github.com/CoreBunch/Instatic/blob/main/docs/architecture.md) |
| HA on Postgres | Advisory lock-based scheduler leader election; multiple containers safe | [architecture.md](https://github.com/CoreBunch/Instatic/blob/main/docs/architecture.md) |
| Custom 404 page | Designate any page as the Not Found template | [v0.0.4 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.4) |

### 2g. Users / Access / Pricing

| Feature | Detail | Source |
|---|---|---|
| Role-based access control | 38 capabilities; custom roles; strict delegation rule (cannot grant capabilities you don't hold) | [auth-and-access.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/auth-and-access.md) |
| TOTP 2FA | Per-user opt-in TOTP with encrypted seeds, one-way recovery codes | [auth-and-access.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/auth-and-access.md) |
| Step-up auth | Configurable re-auth window (5/15/30/60 min) for sensitive actions | [auth-and-access.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/auth-and-access.md) |
| Lockout | 5 failed logins → exponential backoff up to 24 hours | [auth-and-access.md](https://github.com/CoreBunch/Instatic/blob/main/docs/features/auth-and-access.md) |
| Pricing | Free, open-source (MIT). Self-hosted only. No SaaS tier announced. | [LICENSE](https://github.com/corebunch/instatic/blob/main/LICENSE) |

---

## 3. UX/UI Observations

### Navigation

The admin is a single React SPA mounted at `/admin`. Eleven workspace routes cover: Dashboard, Site (editor), Content, Data, Media, Plugins, Users, AI, Account, and plugin-specific pages. Capability gating hides workspaces the current user cannot access — the AI workspace was not surfaced in nav until v0.0.17.

Each workspace is deep-linkable via query string (e.g., `/admin/site?page=about`, `/admin/content?table=posts&row=<id>`). This is a material UX quality-of-life feature that many builders lack. ([editor.md](https://github.com/CoreBunch/Instatic/blob/main/docs/editor.md))

### Onboarding

A Dashboard checklist tracks onboarding steps. Step 03 ("publish a page") follows the seeded Home page and completes on first publish (fixed v0.0.21). Core Framework onboarding imports framework defaults from a guided wizard. The pattern suggests a guided, step-driven first-run experience rather than a blank slate. ([v0.0.21 release](https://github.com/CoreBunch/Instatic/releases/tag/v0.0.21))

### Canvas

- Two canvas modes (design/live) are conceptually distinct; design mode shows multiple breakpoints simultaneously, which is a differentiating UX pattern vs single-frame editors.
- Inline text editing requires double-click, following Figma/Webflow conventions.
- The module picker uses wireframe previews for each block type (`moduleWireframes.ts`), giving authors visual context before insertion.
- Context menus on right-click; empty-canvas right-click also works (fixed v0.0.9).
- Three distinct ring colours (selected/hovered/selector-match) reduce visual ambiguity during editing.

### Panels

- Left Explorer panel is tabbed (pages, files, components, media) — consolidated in v0.0.8 from earlier split panels.
- Framework settings consolidated to one tabbed Framework panel in v0.0.8.
- Panels can float/undock independently (v0.0.18), suggesting power-user flexibility.
- Properties panel has a "promoted" area for key module settings (e.g., form mode and target table surface above generic prop controls).

### Workflows

- **Cmd+K Spotlight** (`⌘K`) is a universal command palette available across all workspaces; select-type argument options now mouse-clickable (fixed v0.0.17).
- **Super Import** (HTML/CSS static site ingestion) is accessible from Spotlight, enabling a migration-first workflow.
- **Site branches** support a "review before merge" workflow with before/after renders and comment threads, lowering the barrier for multi-person editing without full conflict risk.
- The **Dependencies panel** in-editor npm browser with README, advisories, and version selection reduces context-switching for developers adding scripts.
- **AI agent** is integrated directly into the editor sidebar, not a separate product, with a context meter showing usage.
- **MCP connector** means Claude Desktop, Claude Code, or Cursor users can drive Instatic headlessly — an emerging workflow pattern that few builders address.

### Code Quality Signals (UX relevance)

- In-house router replaces react-router-dom; custom `prewarmedLazy` pattern eliminates Suspense flicker on workspace navigation — indicates attention to perceived performance.
- Entry chunk is minimal; authenticated admin and workspace pages are code-split with idle-preload; subsequent workspace nav is intended to be synchronous.

---

## 4. Differentiators vs Generic Builders

| Differentiator | Instatic | Typical SaaS builder |
|---|---|---|
| **Self-hosted, open-source** | MIT, runs on Bun/Docker/Railway | Proprietary SaaS |
| **Output fidelity** | Plain semantic HTML + compact CSS, no framework runtime | Often injects runtime JS, wrapper divs, inline styles |
| **Core Framework built-in** | Full design token system (color scales, type ramps, spacing) built into the editor, not bolted on | Design systems typically add-on or absent |
| **Plugin sandbox** | QuickJS-WASM isolated per plugin; crash isolation; capability-gated SDK | Typically JavaScript eval or no plugin system |
| **MCP server** | Instatic exposes itself as an MCP tool server for AI coding agents | None (category barely exists) |
| **Multi-provider AI agent** | Claude, OpenAI, Ollama, OpenRouter, any compatible endpoint; 35/15 tools in site/content scope | AI features usually single-provider, bolt-on |
| **Site branches + 3-way merge** | Branch whole site, preview without login, merge review with rendered diffs | Absent in most builders |
| **Super Import** | Ingest any existing static site and make it editable with full CSS token extraction | No equivalent in visual builders |
| **npm Dependencies panel** | In-editor npm browse, install, advisory check, importmap-based runtime | Absent |
| **Scheduled publish** | First-party, Postgres HA-safe leader election | Usually absent or external cron |
| **Collab CRDT** | Yjs-backed real-time co-editing with persistent sync | Usually absent or Operational Transform |
| **Auto image sizing** | `<img sizes>` derived from layout geometry at publish time; author never sets it manually | Manual or absent |
| **TypeScript in scripts** | Worker-isolated TS language service with DOM completions inside the editor | Absent |

---

## 5. Gaps and Unknowns

The following could not be confirmed from the available sources:

| Item | Status |
|---|---|
| **Instatic.com marketing site content** | Could not fetch (WebFetch permission denied). Feature claims on the marketing site may differ from README/docs. |
| **Pricing/commercial plans** | No SaaS or hosted tier found in repo or README. MIT licence confirmed. It is unknown whether a managed/hosted version is planned. |
| **E-commerce / WooCommerce equivalent** | No evidence of a commerce plugin or first-party e-commerce features in docs, modules, or release notes. |
| **Form notifications / webhooks** | The `content.entry.created` plugin event exists; a first-party email notification or webhook for form submissions was not documented. This may be a plugin concern. |
| **Gallery / slider modules** | No `base.gallery` or `base.slider` in the first-party module list. Would require a plugin. |
| **Localisation / i18n** | No mention of multi-language or i18n support in docs or release notes. |
| **Global CDN / edge delivery** | Instatic publishes to disk; actual CDN delivery (Cloudflare, Fastly, etc.) is infrastructure the operator adds on top. No first-party CDN integration documented. |
| **Analytics** | README describes "real analytics" as upcoming (pre-1.0 roadmap item). Current dashboard widgets are unknown. |
| **Image CDN / transformation** | WebP variants are generated on-server via `sharp`; no third-party image CDN integration (Cloudinary, Imgix, etc.) documented. |
| **A/B testing** | No mention in docs or releases. |
| **Product Hunt / npm listing** | Not verified. The repo is a private monorepo package; no public npm package listing. |
| **Blog posts or external coverage** | Not checked (WebFetch permission denied for instatic.com). |
| **Windows support stability** | Several v0.0.17–v0.0.19 fixes targeted Windows-specific bugs (port probing, path separators, CRLF). Windows support appears functional but is a secondary platform. |

---

## 6. Release Timeline / Maturity

| Version | Date | Milestone |
|---|---|---|
| v0.0.1 | 2026-06-08 | Initial public release |
| v0.0.2 | 2026-06-09 | — |
| v0.0.3 | 2026-06-10 | Plugin sandbox hardening, security hardening, Railway deploy |
| v0.0.4 | 2026-06-13 | Inline text edit, saved layouts, perf critical paths, 404 template |
| v0.0.5 | 2026-06-17 | Granular site export, data table capabilities split |
| v0.0.6 | 2026-06-26 | Fluid typography/spacing tokens, agent code asset tools |
| v0.0.7 | 2026-06-29 | MCP connectors (external AI clients); Core Framework onboarding |
| v0.0.8 | 2026-07-01 | Framework panel consolidation, Explorer panel consolidation, media drag-to-canvas |
| v0.0.9 | 2026-07-01 | Interactive AI assistant panel |
| v0.0.10 | 2026-07-01 | OpenAI-compatible provider; CSP module sources |
| v0.0.11 | 2026-07-01 | AI image paste, context meter, MCP headless list; E2E coverage |
| v0.0.12–v0.0.14 | (between Jul–Aug) | Not individually detailed in fetched data |
| v0.0.15 | 2026-08-11 | Real-time collaborative editing (Yjs CRDT); MCP stateless protocol; Selectors hover preview |
| v0.0.16 | 2026-08-11 | MCP `media_upload` tool; cross-origin media CSP |
| v0.0.17 | 2026-08-30 | TypeScript script tooling; loop filter/order; SEO token interpolation; large security batch |
| v0.0.18 | 2026-09-01–02 | Coordinated security release (8 CVEs); panel undocking |
| v0.0.19 | 2026-09-10 | Security follow-up; runnable server artifacts; plugin media ingest |
| v0.0.20 | 2026-09-13 | Site branches + 3-way merge; version history; npm Dependencies panel |
| v0.0.21 | 2026-10-12 | Multi-select class apply; security fixes (3 CVEs); onboarding fix |

**Cadence:** approximately monthly minor releases; patch releases in between for security. The project went from zero to 9,063 GitHub stars and 872 forks in roughly five months (April–November 2026). That is an unusually fast community uptake for a self-hosted tool. ([repo metadata](https://github.com/corebunch/instatic/))

**Maturity assessment:**
- Pre-1.0 by design. The team acknowledges breaking changes may appear in minor/patch releases.
- Core editing, CMS, and publishing are functionally complete enough for real use cases.
- Security posture has been actively worked: eight CVEs addressed in v0.0.18 alone, with responsible disclosure, security advisories published, and multiple external researchers credited. This indicates a growing attack surface from public exposure and a team responding to it.
- Collaboration, branching, and AI tooling are features ahead of the maturity curve relative to the stated "pre-1.0" label.
- The tech stack (Bun, React 19, TypeScript strict, Vite 8, TypeBox not Zod, in-house router, React Compiler, Zustand-Mutative) reflects deliberate architectural choices rather than defaults, suggesting a team with strong opinions rather than rapid prototypers.

**Pre-1.0 roadmap signals (from README):** real analytics, expanded module ecosystem, enhanced AI capabilities, API stabilisation before 1.0.

---

## Summary for Competitive Parity Mapping

The table below identifies areas where Instatic has shipped features that AtomCrafter should evaluate for parity, differentiation, or strategic response.

| Area | Instatic Has Shipped | AtomCrafter Parity Note |
|---|---|---|
| Design mode: multi-breakpoint side-by-side canvas | Yes | Evaluate whether single-frame or multi-frame is a better UX default |
| Core Framework design token system in editor | Yes (built-in) | Design system depth is a key differentiator claim |
| Real-time CRDT collaboration | Yes (v0.0.15) | Key for team plans/pricing |
| Site branches + 3-way merge review | Yes (v0.0.20) | Unusual for a visual builder; appeals to developer workflows |
| AI agent (multi-provider, 35+ tools, MCP server) | Yes | Category is evolving rapidly; MCP server pattern is novel |
| npm browser in editor | Yes (v0.0.20) | Developer-audience differentiator |
| TypeScript language service in script editor | Yes (v0.0.17) | Developer-audience differentiator |
| Super Import (ingest static sites) | Yes | Migration story for new users |
| Plugin system with sandboxed server code | Yes (QuickJS-WASM) | Extension ecosystem potential |
| Scheduled publish with HA leader election | Yes | Infrastructure maturity signal |
| Self-hosted / open-source MIT | Yes | Core positioning; different target audience to SaaS tools |
| E-commerce | Not found | Potential gap AtomCrafter could exploit |
| Multi-language / i18n | Not found | Potential gap |
| CDN integration | Not found | Potential gap |
| Managed SaaS tier | Not found | Different buyer motion entirely |
