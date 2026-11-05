# Wayfinder — I8 `atomcrafter.com` Marketing Site

## Prompt

A phased redesign of `atomcrafter.com` targeting designers, developers, and vibe-coders. Design direction inspired by `gsap.com` — dark, typographically confident, technically expressive. Extends the existing Astro site at `/Users/aaron/Sites/astro/atomcrafter.com.astro/src`. Separate repository from the main app monorepo. Before implementing, audit the existing site structure and identify what to keep, refactor, and add.

Specifically, answer:

1. **Existing site audit** — Read the existing site at `/Users/aaron/Sites/astro/atomcrafter.com.astro/src`. What pages exist, what components are defined, what Astro integrations are configured (`astro.config.*`)? What is the current design system — are CSS custom properties or a utility framework in use? Map what exists so the refactor starts from an accurate baseline, not assumptions.

2. **Astro version** — Find the Astro version in the site's `package.json`. Confirm it is current enough to support the primitives from Idea I3 (View Transitions for page navigation, Astro Actions for any interactive elements). Note any upgrade needed.

3. **Phase 1 content requirements** — The marketing site's first phase needs: hero/landing page, feature overview, pricing page (tied to Phase 8.7's model), download page (Desktop app), and a minimal footer with links. Find whether these pages already exist or are stubs. Map current pages to required pages.

4. **gsap.com design reference** — The design is inspired by `gsap.com`: dark background, strong typographic hierarchy, developer-confident aesthetic, animated but purposeful. Find the current site's colour scheme and typography. Identify what must change to reach the target aesthetic — specifically: background colour, primary typeface, heading scale, and accent colour usage.

5. **GSAP + Lenis on the site** — The marketing site itself should use GSAP and Lenis to demonstrate the awwwards starter (Idea 1) and GSAP editor (Idea 4) in practice — the site is a live proof-of-concept. Find whether GSAP and Lenis are already dependencies in the site's `package.json`. If not, note them as additions consistent with the awwwards starter setup.

6. **Dogfooding opportunity** — The site is Astro-based and can eventually be built and maintained inside AtomCrafter itself. Find whether the site's structure is compatible with AtomCrafter's project model (standard `src/pages/`, `src/components/` layout, Astro content collections for blog/changelog). Note any structural changes needed to make it AtomCrafter-editable.

7. **Marketplace section (Phase 2)** — The marketplace page at `atomcrafter.com/marketplace` will be added in Phase 2 of the site rollout. Find whether the existing site has any placeholder or routing for this path. Note the data fetching pattern needed (the marketplace API from Idea 7, server-side rendered with Astro's `getStaticPaths` or SSR).

8. **Documentation section (Phase 3)** — Docs will be added in Phase 3. Find whether a docs framework is already in use (`@astrojs/starlight`, custom MDX setup, or nothing). Note the preferred Astro docs pattern for a tool of this type. Starlight is the community standard for Astro-based docs — confirm whether it fits the gsap.com-inspired aesthetic or requires customisation.

9. **Separate repository** — The site lives in its own repo, not the main app monorepo. Find the current repo structure at `/Users/aaron/Sites/astro/atomcrafter.com.astro/`. Is it already a git repository? Is it connected to a remote? Note the deployment target (Vercel, Netlify, Cloudflare Pages) so the CI/CD setup is clear.

Conclude with a gap summary: existing pages to keep vs. replace, GSAP/Lenis dependency gap, dogfooding structural requirements, and the Starlight vs. custom docs decision.
