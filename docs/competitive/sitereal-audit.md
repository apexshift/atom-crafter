# SiteReal Competitive Audit

**Audited:** 2026-11-05
**Latest version at audit:** 1.0.1 (released 2026-11-03)
**Sources:** sitereal.app, github.com/meinaufwind/sitereal-releases, npm.io/package/sitereal, tortoiseandhare.studio/blog/astro-visual-builder

---

## 1. Core Value Proposition

SiteReal is a **desktop/CLI visual builder for Astro** that writes ordinary `.astro` files, stylesheets, components, and content directly into the user's repository. The deployed site carries no sitereal runtime — only the Astro output ships.

The marketing framing (from [sitereal.app](https://sitereal.app/)) is:

> "A visual builder for Astro that keeps the project open."

The three-part promise:
1. **Real files** — every edit produces a commit-ready `.astro` file; nothing is locked in a proprietary format.
2. **Full code access** — the user's editor and the canvas are two views of one source tree; changes sync in both directions.
3. **Host anywhere** — no sitereal server is involved at runtime; deploy to Vercel, Netlify, Cloudflare, or any FTP/SSH host.

A secondary value proposition targets agent-driven workflows: sitereal exposes an MCP (Model Context Protocol) server so a compatible coding agent (demonstrated with Claude Code) can drive builder operations through structured tools rather than a prompt box.
([sitereal.app](https://sitereal.app/), [tortoiseandhare.studio](https://www.tortoiseandhare.studio/blog/astro-visual-builder/))

---

## 2. Feature Inventory

### 2.1 Editing Canvas

| Feature | Detail | Source |
|---|---|---|
| Multi-breakpoint canvas | Desktop, tablet, and phone shown side by side simultaneously — not a single-viewport switcher | [sitereal.app](https://sitereal.app/) |
| Layer tree | Carries the user's own class names; no builder-owned wrapper elements or generated names | [sitereal.app](https://sitereal.app/) |
| Style panel | Writes into one CSS rule that actually styles the element; can toggle between token-layer and raw CSS — both are views of one stylesheet | [sitereal.app](https://sitereal.app/) |
| Code mode | Splits the screen to show the `.astro` file beside the canvas; editable inline or in an external editor simultaneously | [sitereal.app](https://sitereal.app/), [npm.io](https://npm.io/package/sitereal) |
| Live preview | "Play button" saves, starts a full preview server for the site, and opens the current page in-browser with scripts running | [sitereal.app](https://sitereal.app/) |
| Bidirectional sync | Editing a file in an external editor causes sitereal to read the change back onto the canvas in real time | [sitereal.app](https://sitereal.app/) |
| No build step for canvas render | The canvas draws pages instantly without a build; production build only runs at publish time | [sitereal.app](https://sitereal.app/) |

### 2.2 Components, Templates, and Reuse

| Feature | Detail | Source |
|---|---|---|
| Components | Reusable Astro components (`src/components/<Name>.astro`) | [sitereal.app/docs/install](https://sitereal.app/docs/install) |
| Layout templates | Per-page layout files (`src/layouts/<Name>Layout.astro`) | [sitereal.app/docs/install](https://sitereal.app/docs/install) |
| Snippets | Insertable code snippets usable during page composition | [sitereal.app](https://sitereal.app/) |
| Presets | Pre-configured element configurations | [sitereal.app](https://sitereal.app/) |
| Interactive islands | Interactivity is modeled as an Astro island; sitereal's own runtimes (motion, navigation, forms, overlays) are emitted only on pages that use them, a few KB each | [sitereal.app](https://sitereal.app/) |

**File layout written by sitereal:**
- `src/pages/<route>.astro` — pages
- `src/components/<Name>.astro` — components
- `src/layouts/<Name>Layout.astro` — templates
- `src/styles/generated/` — generated stylesheets
- `public/scripts/` — small runtime scripts
- Ordinary files for content and media

([sitereal.app/docs/install](https://sitereal.app/docs/install))

### 2.3 CMS and Content

| Feature | Detail | Source |
|---|---|---|
| Astro content collections | Built-in; sitereal writes the schema and collection files as standard Astro content collections | [sitereal.app](https://sitereal.app/) |
| Single schema model | "One schema gives you types, forms and queries" — schema defines content types, their edit forms, and the query interface | [sitereal.app](https://sitereal.app/) |
| Sanity integration | Sanity can be the authoritative CMS while sitereal handles visual composition around it; sitereal's content panel shows pages and routes while Sanity owns posts, projects, template records, and localised articles | [tortoiseandhare.studio](https://www.tortoiseandhare.studio/blog/astro-visual-builder/) |
| Headless WordPress | Listed as a supported data source; queries WordPress as a headless backend | [sitereal.app](https://sitereal.app/) |
| Other data sources | Generic "and other data sources" listed — scope not fully detailed in public docs | [sitereal.app](https://sitereal.app/) |
| Media library | Built-in media management | [sitereal.app](https://sitereal.app/) |

### 2.4 Design System

| Feature | Detail | Source |
|---|---|---|
| Opinionated starter | Foundations for palette, tokens, typography, spacing, and shared components included out of the box | [sitereal.app](https://sitereal.app/) |
| 18 token modules | Eighteen switchable token modules; individual modules can be disabled | [sitereal.app](https://sitereal.app/), [tortoiseandhare.studio](https://www.tortoiseandhare.studio/blog/astro-visual-builder/) |
| Token categories | Colours, themes, typography, spacing & layout, buttons, element defaults, navigation, motion, effects & states, overlays | [sitereal.app](https://sitereal.app/) |
| Component-level controls | Buttons, forms, navigation, and more each have dedicated design-system controls | [sitereal.app](https://sitereal.app/) |
| CSS custom properties | Style panel writes into a single stylesheet rule; token and raw CSS are views of the same file | [sitereal.app](https://sitereal.app/) |

### 2.5 Integrations

| Integration | Type | Detail | Source |
|---|---|---|---|
| Sanity | Headless CMS | Full content panel integration; Sanity remains authoritative for content while sitereal handles layout | [tortoiseandhare.studio](https://www.tortoiseandhare.studio/blog/astro-visual-builder/) |
| WordPress | Headless CMS | Data source for querying WP content | [sitereal.app](https://sitereal.app/) |
| Vercel | Deploy target | Sign in via token; build happens locally, only changed files uploaded | [sitereal.app](https://sitereal.app/) |
| Netlify | Deploy target | OAuth sign-in supported | [sitereal.app](https://sitereal.app/) |
| Cloudflare | Deploy target | OAuth sign-in supported | [sitereal.app](https://sitereal.app/) |
| FTP / SFTP | Deploy target | Enter credentials; tokens stored in OS keychain, site uploaded directly | [sitereal.app](https://sitereal.app/) |
| SSH | Deploy target | Same keychain-based credential model | [sitereal.app](https://sitereal.app/) |
| MCP server | Agent protocol | Exposes builder operations as MCP tools; documented with Claude Code, compatible with any MCP client | [sitereal.app](https://sitereal.app/), [tortoiseandhare.studio](https://www.tortoiseandhare.studio/blog/astro-visual-builder/) |
| Homebrew | Install | `brew install meinaufwind/tap/sitereal` | [sitereal.app/download](https://sitereal.app/download) |
| npm / pnpm / yarn / bun | Install | `npx sitereal` / `pnpm add sitereal` etc. — opens builder in browser | [npm.io/package/sitereal](https://npm.io/package/sitereal) |

### 2.6 Publishing and Deploy

The publish flow is explicitly designed to bypass CI/CD complexity:

> "Publish builds the site on your machine and uploads it to Vercel, Netlify, Cloudflare or the web hosting a client already has — no repository, no build settings on the host, and only the files that changed."
([sitereal.app](https://sitereal.app/))

Credential security: tokens and SSH keys stay in the OS keychain and are never transmitted through sitereal's servers.

Incremental deploy: only changed files are uploaded on subsequent publishes.

Git-based deploy is also listed as an option alongside direct upload.
([sitereal.app](https://sitereal.app/))

### 2.7 i18n / Multilingual

Sites in multiple languages are listed as a feature. AI translation (or agent-driven translation) is the stated mechanism.
([sitereal.app](https://sitereal.app/))
Exact implementation detail (Astro i18n routing vs. a custom model) is not fully documented in public-facing pages.

### 2.8 Pricing

Source: [sitereal.app/pricing](https://sitereal.app/pricing) and [sitereal.app/license](https://sitereal.app/license)

| Tier | Price | Term | Notes |
|---|---|---|---|
| Trial | Free | 7 days | Every feature unlocked; account required, no payment method needed; does not auto-convert to paid |
| Yearly | €69/year | Rolling annual | Covers all versions released during the subscription; cancel any time |
| Lifetime | €199 once | Perpetual | Covers all versions ever released; never expires |

All tiers include:
- Every feature (no feature gating between tiers)
- macOS, Windows, Linux support
- Unlimited projects
- MCP / agent support
- Offline operation
- Real `.astro` files the user owns
- Up to 3 machines per licence (1 person)

---

## 3. UX / UI Observations

### 3.1 Navigation and Onboarding

- Product is a **native desktop app** (signed/notarized on macOS, signed on Windows) that also runs in-browser via the `sitereal` CLI command — not a web SaaS.
- Installation is single-command: `curl -fsSL https://get.sitereal.app | sh` (Linux/macOS) or a PowerShell one-liner (Windows); also via Homebrew tap or npm. ([sitereal.app/download](https://sitereal.app/download))
- Onboarding starts with an account + 7-day trial, no credit card. The trial hard-stops at day 7 without converting automatically.
- Project model: open a folder. No proprietary project file format — the Astro repo **is** the project.

### 3.2 Canvas and Panel Layout

- **Three-column-ish layout**: layer tree on one side, canvas in the centre, page settings / style panel on the other. Multi-breakpoint viewports sit inside the canvas simultaneously.
- The canvas is a live render, not a screenshot or iframe approximation; the same builder runs locally without a build step.
- Style panel is dual-mode: token view and raw CSS are toggled without leaving the panel.
- Code mode tiles the editor beside the canvas rather than navigating away.

### 3.3 Agent / MCP Workflow

- The MCP server is a first-class surface: builder operations are exposed as structured tools so a coding agent can drive the builder without using a natural-language prompt box.
- Documentation explicitly demonstrates Claude Code; states other MCP clients can connect.
([sitereal.app docs](https://sitereal.app/docs/install), [tortoiseandhare.studio](https://www.tortoiseandhare.studio/blog/astro-visual-builder/))

### 3.4 Content Panel

- Separate "content panel" shows pages and routes; combined with CMS integration this gives a document-centric view alongside the canvas.

### 3.5 Deployment UX

- One-button publish with credential setup (OAuth for Netlify/Cloudflare, token paste for Vercel, field entry for FTP/SSH).
- Credentials stored in the OS keychain — no data routed through sitereal's infrastructure at deploy time.
- Incremental upload on subsequent deploys.

### 3.6 Developer Ergonomics

- Class names on the canvas are **the user's own class names** — no `.sitereal-wrapper-X-123` generated names.
- External editor changes are reflected on canvas in real time (bidirectional sync).
- The deployed Astro output has no sitereal runtime dependency — zero lock-in at the output layer.

---

## 4. Differentiators vs Generic Builders

| Differentiator | Description |
|---|---|
| Zero-runtime output | The built site has no dependency on sitereal; the output is vanilla Astro HTML/CSS/JS. No builder SDK or embed tag needed in production. |
| Real file ownership | Pages, components, stylesheets are ordinary checked-in files. Git history is clean. CI/CD pipelines work normally. |
| Bidirectional code-canvas sync | External editor changes are read back onto the canvas live; not one-way "export code" |
| Multi-breakpoint simultaneous view | All three viewports (desktop/tablet/phone) visible side by side — not a one-at-a-time switcher |
| Class-name transparency | Layer tree uses the developer's own class names, not generated identifiers |
| Native desktop + browser CLI modes | Signed native app AND `npx sitereal` browser mode — targets both developers and design-heavier users |
| MCP server as first-class surface | Purpose-built agent integration: coding agents drive the builder via structured MCP tools, not a chat box |
| Local build + direct deploy | No repository required at the host, no CI/CD pipeline required; build on local machine, upload only changed files |
| Keychain credential security | Host tokens/passwords stored in OS keychain; never transmitted through sitereal's servers |
| Offline capable | Full functionality without internet connection |
| Single-tier pricing (no feature gating) | Trial, Yearly, and Lifetime tiers all unlock identical features; pricing only controls duration/cost |
| Lifetime licence option | €199 perpetual licence is unusual for a SaaS-adjacent tool |
| Astro islands preserved | Interactive islands modelled correctly; sitereal's own runtimes are small (a few KB each) and only emitted for pages that use them |

---

## 5. Gaps and Unknowns

The following could not be confirmed from public sources at audit time:

| Item | Status |
|---|---|
| Full changelog detail per version | GitHub releases (meinaufwind/sitereal-releases) only carry install instructions, not feature notes. The sitereal.app/changelog page exists but was not crawlable. Version history spans v0.1.0 (2026-08-26) to v1.0.1 (2026-11-03) — 28 releases in ~10 weeks, indicating rapid iteration. |
| Exact "other data sources" beyond Sanity and WordPress | Listed as a feature but no detail on which APIs/CMSes are supported (e.g. Contentful, Storyblok, Hygraph, REST API, etc.) |
| Multilingual implementation detail | AI translation is the stated mechanism; whether this uses Astro's built-in i18n routing, a sitereal-custom model, or a third-party translation API is not documented publicly |
| Number and type of built-in components / blocks | "Snippets and presets" mentioned but no component library catalogue is public |
| Collaboration / team features | No mention of multi-user, shared workspaces, or role-based access — likely a solo-dev tool at present |
| Version control UI | No mention of git commit/branch/PR UI inside the builder; assumed to be handled externally |
| CMS beyond Sanity and WordPress | The generic "other data sources" claim is unspecified |
| Drag-and-drop vs click-to-select | Exact drag interactions not described in public docs |
| Form handling / submissions backend | sitereal has a forms runtime but submission backend (email, webhook, etc.) not documented |
| YouTube / video demos | No video content found in search results; no YouTube channel identified |
| Twitter/X presence | No @sitereal or @meinaufwind account surfaced in searches; social presence appears minimal |
| Product Hunt listing | No sitereal Product Hunt page found |
| Collaboration with Astro core team | Unclear if sitereal is an official or community-driven product; maintained under `meinaufwind` GitHub handle |
| Windows-specific UI parity | Described as signed on Windows; whether full feature parity with macOS is confirmed is unknown |
| Self-hosting of the builder | Not mentioned — the builder appears to be a closed-source distributed binary |

---

## 6. Release Timeline (from GitHub)

Source: [github.com/meinaufwind/sitereal-releases](https://github.com/meinaufwind/sitereal-releases)

| Version | Released |
|---|---|
| 0.1.0 | 2026-08-26 (first public release) |
| 0.1.x (5 patch releases) | 2026-08-28 – 2026-09-30 |
| 0.2.x (5 releases) | 2026-09-30 – 2026-10-07 |
| 0.3.x | 2026-10-10 |
| 0.4.x (5 releases) | 2026-10-15 – 2026-10-17 |
| 0.5.0 | 2026-10-20 |
| 0.6.x (3 releases) | 2026-10-23 – 2026-10-28 |
| 1.0.0 | 2026-11-01 (stable milestone) |
| 1.0.1 | 2026-11-03 (latest) |

The product went from first public release to v1.0 in approximately 10 weeks. The pace (28 releases) suggests active development with frequent fixes and feature additions.

---

## 7. Third-Party Coverage

- **Tortoise and Hare Studio** ([blog post](https://www.tortoiseandhare.studio/blog/astro-visual-builder/)): Agency review; author purchased a lifetime licence, using it on their studio site and evaluating for client work. Key observation: Sanity stays authoritative; sitereal handles visual composition "around" the CMS. MCP server singled out as a differentiator.
- **npm.io** ([package page](https://npm.io/package/sitereal)): Lists install methods and high-level feature description.
- **AeroLaunch blog** ([best no-code astro builders 2026](https://aerolaunch.app/blog/best-no-code-astro-builders-2026/)): Industry roundup context; confirms sitereal is in the conversation for Astro-native visual builders alongside Storyblok, Builder.io, and AeroLaunch's own tool.

---

*Sources (all claims inline above):*
- [sitereal.app](https://sitereal.app/)
- [sitereal.app/pricing](https://sitereal.app/pricing)
- [sitereal.app/license](https://sitereal.app/license)
- [sitereal.app/download](https://sitereal.app/download)
- [sitereal.app/docs/install](https://sitereal.app/docs/install)
- [github.com/meinaufwind/sitereal-releases](https://github.com/meinaufwind/sitereal-releases)
- [npm.io/package/sitereal](https://npm.io/package/sitereal)
- [tortoiseandhare.studio/blog/astro-visual-builder](https://www.tortoiseandhare.studio/blog/astro-visual-builder/)
- [aerolaunch.app/blog/best-no-code-astro-builders-2026](https://aerolaunch.app/blog/best-no-code-astro-builders-2026/)
