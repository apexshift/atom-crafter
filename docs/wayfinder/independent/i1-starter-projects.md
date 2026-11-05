# Wayfinder — I1 Starter Projects

## Prompt

We need a set of official starter projects delivered as npm packages bundled inside the app and surfaced in the new project wizard. Three initial starters: (1) SEO/AIO/GEO performance default, (2) awwwards-style (extends #1 with Lenis + GSAP pre-configured), (3) Sanity headless (Shopify and WooCommerce to follow as contingencies). Before implementing, discover the current new project flow, the app's package bundling model, and the smooth scroll detection infrastructure.

Specifically, answer:

1. **New project wizard** — Find the new project creation flow. What steps does it currently have — a directory picker, a project name input, a template selector? Is there already a template or starter selection step, even a stub? Find the component and understand what adding a template gallery card grid would require.

2. **Current project scaffold** — When a new project is created today, what files are written? Find the scaffold generation code — what is the base template it copies from, and where does that template live in the app bundle (the `resources/` directory, an embedded asset, or a fetched remote)? This is the mechanism each starter will plug into.

3. **npm package structure** — Each starter must be an npm package from day one (e.g. `@atom-crafter/starter-seo`). Find the monorepo's package structure (`pnpm-workspace.yaml`, `packages/` directory). What naming convention is used? Confirm where a new `packages/starter-seo/` (or equivalent) would live and be picked up by the workspace.

4. **Bundling packages into the Electron binary** — The starters must be available offline, bundled inside the app. Find how `electron-builder` currently bundles assets into the binary (`extraResources`, `asarUnpack`, or a `resources/` directory). Confirm the mechanism for including npm package directories as bundled assets that the main process can read and copy at project creation time.

5. **SEO/performance starter essentials** — The SEO starter needs: `sitemap.xml` generation, `robots.txt`, schema.org JSON-LD, OpenGraph meta tags, Core Web Vitals–friendly layout, structured heading hierarchy. Find whether any of these are already present in the current project scaffold or Astro integration config. Astro ships `@astrojs/sitemap` — find whether it is already a default dependency.

6. **Lenis setup** — For the awwwards starter, Lenis needs to be installed and initialised globally. Find the standard Lenis + Astro setup pattern (a client-side script in the root layout, a `<ViewTransitions />` compatibility shim). Confirm the package name (`lenis` or `@studio-freight/lenis`) and whether a version is already referenced anywhere in the codebase.

7. **GSAP setup** — GSAP requires a licence for certain plugins (ScrollTrigger is free; premium plugins are not). Find whether the awwwards starter should use the free GSAP tier only, or whether a Club GSAP token configuration needs to be part of the setup. Find the standard GSAP + Astro initialisation pattern (a layout script, `gsap.registerPlugin(ScrollTrigger)`).

8. **Smooth scroll detection** — For projects not created from the awwwards starter, the GSAP timeline editor (Idea 3) needs to detect Lenis or GSAP ScrollSmoother from `package.json`. Find the `package.json` read path from 3.8 (publish hooks) or 8.3 (npm Dependencies panel). Confirm a `detectSmoothScrollLibrary(projectRoot)` utility can be derived from the same read.

9. **Starter preview in wizard** — The new project wizard should show each starter with a name, description, and ideally a screenshot or illustration. Find whether the wizard currently renders any visual preview. Find the image/asset serving mechanism for bundled assets — previews must work offline from the bundle.

Conclude with a gap summary: scaffold generation mechanism, npm package bundling approach, and the awwwards starter's GSAP licence decision.
