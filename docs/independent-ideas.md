# AtomCrafter — Independent Ideas

**Recorded:** 2026-11-05  
**Status:** All ideas assessed go/no-go. To be converted into wayfinder prompts.  
**Note:** These are original product ideas independent of the 8-phase competitive parity roadmap. They extend AtomCrafter beyond parity into differentiated territory.

---

## Idea 1 — Starter Projects

### Summary
A curated set of official starter projects aimed at specific site types, delivered as npm packages bundled in-app and surfaced in the new project wizard.

### Starters (priority order)
1. **SEO/AIO/GEO performance default** — essentials only (sitemap, `robots.txt`, schema.org JSON-LD, OpenGraph, Core Web Vitals config, structured heading hierarchy), architected for easy expansion
2. **Awwwards-style** — extends #1, pre-installs and configures Lenis + GSAP ready to use; wired for GSAP visual timeline editor (Idea 3) when it ships
3. **Sanity headless** — depends on Phase 5.2 shipping first
4. **Shopify headless** — contingency, after Sanity
5. **WooCommerce headless** — contingency, after Shopify
6. Others (Contentful, Prismic, Payload, Medusa) — contingencies based on time/resource

### Delivery mechanism
- Each starter is an npm package (e.g. `@atom-crafter/starter-seo`) from day one
- Bundled inside the app binary for offline reliability
- In-app new project wizard as the primary UX surface
- When Phase 8.6 (CLI) ships, same packages become `npm create atom-crafter --template <name>` compatible at no extra cost
- Long-term: surfaced via the marketplace (Idea 4) as the catalogue grows

### Smooth scroll detection
- Starter selection sets the initial smooth scroll library (Lenis vs GSAP ScrollSmoother)
- For existing projects: detect Lenis or ScrollSmoother from `package.json` — same pattern as GSAP detection
- GSAP timeline editor generates correct scroll integration code based on detected library

### Feasibility
**GO** — Low complexity, high immediate value.

### Dependencies
- Phase 5.2 (Sanity integration) before Sanity starter
- Idea 3 (GSAP timeline editor) for awwwards starter's full value
- Idea 4 (marketplace) for long-term distribution

---

## Idea 2 — Internal Dev-Only Design System Panel

### Summary
A dev-only panel inside AtomCrafter that provides a live, interactive editor for the app's own UI design tokens. Available only when running in development mode — never ships in production builds.

### Behaviour
- Gated behind a build-time env flag or dev mode check
- Edits the app's own three-tier token spec (which governs AtomCrafter's UI, not user projects)
- Changes reflect live in the app's UI via CSS variable hot-reload
- Writes directly to source token files — changes are immediately `git`-trackable
- MCP-addressable: AI agents and MCP tools (Phase 4.1) can interact with this surface programmatically, enabling AI-driven UI iteration

### Use cases
- Quickly iterate on AtomCrafter's own branding, spacing, typography, colour
- AI agent restyling workflows (agent edits tokens → views result → commits)
- Onboarding new designers to the token architecture

### Feasibility
**GO** — The three-tier token spec already governs the app's UI. This is largely turning the Framework panel inward. Main risk: hard build-time gate to ensure it never reaches production builds.

### Dependencies
- Phase 4.1 (MCP server) for agent/MCP access

---

## Idea 3 — GSAP Visual Timeline Editor

### Summary
An integrated visual animation editor for projects with GSAP installed. Canvas + timeline working together, inspired by Webflow's GSAP integration but Astro-native.

### Editing model
- **Canvas**: element selection shows animation state at current scrub position; animated elements are visually badged
- **Timeline panel**: horizontal scrubbing, keyframe tracks per element, easing controls
- Both surfaces work together — canvas selection drives timeline focus; timeline scrub updates canvas

### Scope
- **Day one**: time-based `gsap.timeline()` + `ScrollTrigger`
- **Incremental**: `Draggable`, `MotionPath`, and other GSAP plugins added over time

### Smooth scroll integration
- Detects Lenis or GSAP ScrollSmoother from `package.json`
- Starter selection sets the default; detector covers projects not created from a starter
- Generates correct scroll integration code based on detected library

### Code output
- Generates GSAP code directly into the component's `<script>` block
- Output is readable, portable, and editable by developers — no proprietary abstraction
- Available in any AtomCrafter project with GSAP installed (detected from `package.json`)

### Feasibility
**GO, scope carefully** — Genuine competitive differentiator. Recommend: timeline + basic tweens first → ScrollTrigger second → additional plugins incrementally.

### Dependencies
- Idea 1 (awwwards starter) for the primary target audience
- Phase 1.1 (canvas inline text editing) for canvas interaction patterns

---

## Idea 4 — Marketplace

### Summary
A first-party and third-party marketplace for starters, component libraries, snippets, presets, plugins, and connectors/integrations. Two surfaces: a public website and an in-app panel sharing one API.

### Surfaces
- **`atomcrafter.com/marketplace`** — public, SEO-discoverable, shareable listing URLs, third-party author submission and management, community browsing
- **In-app panel** — browse, filter by type and project context, one-click install
- Both powered by the same API; website listing URLs can deep-link into the in-app installer

### Listing types
Starters, component libraries, snippets/presets, plugins (Phase 8.1), connectors/integrations.

### Monetisation
- Free and paid listings
- Revenue sharing with third-party authors
- AtomCrafter takes a percentage cut (standard marketplace model)
- Revenue sharing pairs with the payment infrastructure from Phase 8.7

### Curation model
- **Launch**: curated — team reviews all submissions (quality over volume while catalogue is small)
- **At scale**: tiered — open submissions with automated quality gates (Lighthouse threshold for starters, security scan for plugins) + **Official** badge (first-party) + **Featured** badge (vetted third-party)
- **Plugins always require manual review** regardless of tier — code running in someone's editor needs human eyes
- Featured/Official authors receive a higher revenue share percentage as a quality incentive

### Feasibility
**GO, phased** — Launch with starters and components only. Add plugins after Phase 8.1 ships.

### Dependencies
- Phase 8.1 (plugin system) before plugin listings go live
- Phase 8.2 (package component libraries) for in-app panel pattern
- Idea 9 (`atomcrafter.app`) and Idea 10 (back office) for marketplace operations

---

## Idea 5 — Forms + Email Delivery Service

### Summary
A first-party form processing and email delivery service, operated by AtomCrafter using AWS SES as the backbone. No dependency on third-party providers. CF7 (and equivalent) form hydration from connected WordPress backends.

### Form delivery
- **Phase 1**: user's own server/hosting — generated Astro API route (extends Phase 5.5)
- **Phase 2**: AtomCrafter-hosted submission infrastructure via `atomcrafter.app` (Idea 9), tied to hosted Studio

### Email delivery backbone
- AWS SES as the backbone, presented as AtomCrafter's own service
- AtomCrafter owns domain reputation, DKIM/DMARC/SPF, bounce handling, deliverability monitoring
- Operational concern: deliverability monitoring workflow must be planned from day one
- Additional providers (Resend, Postmark, Mailgun, SendGrid) available as marketplace plugins (Idea 4)

### CF7 form hydration
- **Source of truth**: CF7 (and equivalents) owns processing logic; AtomCrafter owns visual presentation
- Import CF7 field definitions via WP REST API (`/wp-json/contact-form-7/v1/contact-forms`) — natural extension of the existing WordPress connector
- Submission proxied to CF7's endpoint — WordPress handles spam protection (Akismet, Flamingo), email routing, and validation
- Import is on-demand pull, not bidirectional sync — no source-of-truth conflicts
- **Priority**: CF7 first; Gravity Forms, WPForms, Ninja Forms, etc. as marketplace plugins (Idea 4)

### Monetisation
- **Trial**: 500 emails/month included
- **Yearly licence**: 5,000 emails/month included
- **Lifetime licence**: 5,000 emails/month rolling
- **Credit top-ups**: purchasable at all tiers for high-volume needs
- Two revenue streams: stable (licence allowance) + variable (credit top-ups)

### Feasibility
**GO, with operational readiness planning** — AWS SES is reliable and cost-effective. Email deliverability requires ongoing operational discipline, not just engineering.

### Dependencies
- Phase 5.5 (forms with submission backend) as the foundation
- Phase 5.2 (WordPress connector) for CF7 field import
- Idea 9 (`atomcrafter.app`) for hosted submission infrastructure (Phase 2)

---

## Idea 6 — Astro-First Tooling

### Summary
Visual tooling for all Astro-specific primitives, delivered incrementally as Astro ships them. AtomCrafter is the only visual builder that surfaces Astro's own concepts as first-class UI.

### Model (applies to all primitives)
- **Canvas**: visual indicator/badge showing the primitive's state on the selected element
- **Panel**: precise control over configuration
- Both surfaces work together — exception: **Middleware** is panel-only (runs server-side, no DOM representation)

### Primitives (delivery order)
1. **Astro Islands** — canvas badge showing client directive; panel to set `client:load` / `client:idle` / `client:visible` / `client:media` / `client:only`; `client:only` requires framework argument (special case in panel)
2. **View Transitions** — set `transition:name` on elements visually; page-to-page transition preview (scrub or trigger between two pages in canvas)
3. **Astro Actions** — visual action binding panel
4. **Server Islands** — canvas indicator for server-rendered island components
5. **Middleware** — panel-only middleware chain editor showing execution order and scope
6. **Astro DB** — schema and query visual tooling
7. **`astro:env`** — environment variable management panel
8. Additional primitives as Astro ships them

### Feasibility
**GO** — Standing commitment to track Astro's release cadence. Treat as a recurring workstream, not a one-time project.

### Dependencies
- Astro's own release schedule drives delivery order
- Phase 4.3 (TypeScript language service) supports richer tooling for script-side Astro primitives

---

## Idea 7 — Multi-Framework Support

### Summary
Extend AtomCrafter beyond Astro-only. Astro remains the primary focus permanently. Two distinct expansion paths with different feasibility horizons.

### Path A — Richer island tooling within Astro (GO)
Better first-class visual tooling for React, Vue, Svelte, Solid, and Preact components used as Astro islands. Richer props panel, framework-aware completions, component-specific style tooling. Straightforward extension of existing canvas and panel work.

### Path B — Non-Astro meta-frameworks (CONDITIONAL)
Supporting Next.js, SvelteKit, Nuxt, Remix as standalone targets. Requires fundamental changes to the AST parser, file watcher, and canvas rendering — all currently Astro-specific. 2–3 year horizon item. Revisit after the Astro-first tooling workstream (Idea 6) is mature.

### Feasibility
- Path A: **GO** — incremental, low disruption
- Path B: **CONDITIONAL** — major architectural work, long horizon, revisit after Idea 6 matures

### Dependencies
- Idea 6 (Astro-first tooling) must be mature before Path B is prioritised
- Phase 4.3 (TypeScript language service) benefits Path A immediately

---

## Idea 8 — `atomcrafter.com` Marketing Site

### Summary
A redesigned `atomcrafter.com` targeting designers, developers, and vibe-coders. Design direction inspired by `gsap.com` — dark, typographically confident, technically expressive. Positioned against predictable SaaS-style competitor sites.

### Approach
- **Phased rollout**: marketing/landing page first; documentation, marketplace, and blog added as the product matures
- **Extend existing site**: a basic Astro site already lives at `atomcrafter.com` — refactor/extend rather than rebuild from scratch
- **Dogfooding**: the site is Astro-based, can eventually be built and maintained inside AtomCrafter itself
- **Separate repository**: lives in its own repo (`atomcrafter.com.astro` or similar), not inside the main app monorepo

### Brand signal
The gsap.com aesthetic signals "this tool is for people who care about craft" — directly aligned with the awwwards starter (Idea 1) and the GSAP editor (Idea 3) as proof points.

### Feasibility
**GO** — No technical risk. Marketing website with clear design direction and existing codebase to extend. Can be worked on in parallel with any phase.

### Dependencies
- Idea 4 (marketplace) before marketplace section is added
- Phase 8.6 (CLI mode) before CLI documentation is added

---

## Idea 9 — `atomcrafter.app` Cloud Builder

### Summary
A free, cloud-native version of AtomCrafter accessible in the browser — no installation required. Serves as the acquisition funnel driving users toward the paid Desktop app. Also the operational home of the email delivery infrastructure (Idea 5).

### Model
- **Cloud-native**: projects live on `atomcrafter.app` servers — no local daemon, no filesystem access from the browser
- **Project creation**: create new projects in the browser; backed by Git on GitHub/GitLab
- **Import existing projects**: ZIP upload (extends Phase 5.8 Super Import) or Git repository connection
- **Export**: ZIP download at any time; push to GitHub
- **Deploy**: same Phase 3 deploy pipeline, cloud-triggered
- **Email backbone**: `atomcrafter.app` hosts the AWS SES infrastructure (Idea 5)

### Free tier (no monetisation panels)
- Create, build, deploy to GitHub, download as ZIP
- Full access to marketplace (Idea 4)
- Email delivery allowance (Idea 5 — 500 emails/month)
- AtomCrafter subdomain only (no custom domain on free tier)

### Pricing alignment
- `atomcrafter.app` free tier is the acquisition funnel; no separate paid subscription
- Desktop licence holders get full `atomcrafter.app` capabilities included
- `atomcrafter.app` free users are encouraged to graduate to Desktop for local-first, full-featured workflows
- Email delivery credits purchasable independently at all tiers

### Surface split

| Surface | Primary user | Storage | Revenue |
|---|---|---|---|
| `atomcrafter.com` | Anyone | — | Marketplace revenue share |
| `atomcrafter.app` | Designer / vibe-coder | Cloud | Email delivery credits |
| Desktop app | Developer / hybrid | Local | Licence (free/annual/lifetime) |
| Back office | AtomCrafter team | — | — |

### Feasibility
**GO, Phase 8.4/8.6 dependent** — Cloud-native model is clean and avoids local daemon complexity. Don't build in isolation — shares the portable Node.js server layer with Phase 8.4 and 8.6.

### Dependencies
- Phase 8.4 (hosted Studio) for the server infrastructure model
- Phase 8.6 (CLI / portable Node.js layer) for the server codebase
- Idea 5 (email delivery) co-located here
- Idea 10 (back office) for user and project management

---

## Idea 10 — Back Office (Admin Panel)

### Summary
An internal third surface for the AtomCrafter team to manage the business. Required from day one of any server-side feature going live. Without it, all operational tasks require direct database access.

### Scope at launch (all required from day one)
- **Users & licences** — activation, seat management, trial status, churn tracking, deactivation
- **Marketplace** — listing submissions queue, approval/reject workflow, author payout management, listing analytics
- **Email delivery** — send volume per account, bounce rates, delivery health dashboard, credit usage, SES cost tracking
- **Billing & revenue** — MRR, LTR, licence tier breakdown, credit top-up revenue, marketplace revenue share reporting
- **Analytics** — product usage metrics, feature adoption rates, conversion (free `atomcrafter.app` → Desktop licence), retention, funnel analysis

### RBAC (internal, separate from Phase 7.4)
Phase 7.4 governs site collaborator roles. The back office has its own internal RBAC:
- **Admin** — full access to all sections
- **Support** — user management, no billing or financial data
- **Billing** — financial reporting only, no user data
- **Marketing** — marketplace listing management, analytics

### Hosting
- Internal tool — not public-facing
- Likely `admin.atomcrafter.com` or `admin.atomcrafter.app` behind Cloudflare Access or equivalent

### Feasibility
**GO, start early** — Standard admin panel technology. The risk is building it reactively. Start back office development in parallel with the marketplace (Idea 4) — the moment any server-side feature goes live, operational tooling is needed.

### Dependencies
- Idea 4 (marketplace) is the trigger to start building
- Idea 5 (email delivery) adds the SES monitoring section
- Idea 9 (`atomcrafter.app`) adds the cloud project management section

---

## Cross-Cutting Implication

Ideas 4, 5, 9, and 10 collectively represent a shift from a Desktop-only product to a company running live services. This requires:
- DevOps and infrastructure management
- Monitoring and alerting
- Incident response procedures
- Uptime SLAs
- Data privacy and security posture (user data, payment data, email content)

Plan for this operational layer before any of these four ideas go live — not after.

---

## Next Step

Convert each idea into a wayfinder prompt set following the same structure as `docs/wayfinder/phase-1/` through `docs/wayfinder/phase-8/`.
