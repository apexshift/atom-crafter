# Wayfinder — I5 Multi-Framework Support

## Prompt

Two distinct expansion paths. Path A (GO): richer visual tooling for React, Vue, Svelte, Solid, and Preact components used as Astro islands — incremental, low disruption. Path B (CONDITIONAL, 2–3 year horizon): non-Astro meta-frameworks (Next.js, SvelteKit, Nuxt, Remix) as standalone targets — requires fundamental AST, file watcher, and canvas changes. This wayfinder focuses on Path A, with a section scoping the Path B architectural gap. Before implementing Path A, discover the current island component handling and the framework-aware tooling surface.

Specifically, answer:

1. **Current island component handling** — From I3 (Astro-first tooling): find how the app detects and renders island components in the canvas. When `<MyReactComponent client:load />` is in a `.astro` file, how does the canvas render it — does it use the Astro dev server's React renderer, or does it treat it as a black box? Find the component type detection (is there a "this is a React component" vs. "this is an Astro component" distinction anywhere)?

2. **Framework detection per component** — When a component file is selected or inspected, find whether the app determines its framework (React `.tsx`, Vue `.vue`, Svelte `.svelte`, Solid `.tsx` with Solid imports). Find the file extension and import analysis code. This drives which framework-specific tooling surfaces.

3. **React components — props panel** — Find the Props panel from 2.3. When a React component (`.tsx`) is used as an island, does the props panel currently parse its `interface Props` or `type Props`? React prop types use different conventions than Astro's `interface Props`. Find whether the existing TypeScript prop introspection handles React's prop patterns (destructured props, `React.FC<Props>`, `ComponentProps`).

4. **Vue components — props panel** — Vue SFCs (`.vue`) define props via `defineProps<Props>()` or `defineProps({ ... })`. Find whether the existing prop introspection code handles Vue SFC `<script setup>` blocks. If not, find the SFC parser entry point (`@vue/compiler-sfc` or equivalent) — this would need adding to support Vue component props.

5. **Svelte components — props panel** — Svelte components export props via `export let propName`. Find whether the app has any Svelte file awareness today. Svelte's prop model is simpler than React/Vue — `export let` declarations in the `<script>` block are the props. Find whether the script block extractor from 4.3 could handle Svelte files.

6. **Framework-specific style scoping** — React/Vue/Svelte all have different style scoping models (CSS Modules, `<style scoped>`, `<style>` in Svelte). Find how the Style panel currently handles styles for island components. Does it read the island component's own styles, or only the parent `.astro` file's styles? Framework-aware tooling must surface the component's own scoped styles correctly.

7. **Framework-specific canvas interactions** — React, Vue, and Svelte components may have internal state that affects their rendered output. Find whether the canvas currently re-renders island components when their props change (via the Astro dev server) or whether they are treated as static. Framework-aware tooling should trigger a component re-render when a prop is changed from the Props panel.

8. **Path B — architectural gap scope** — Find the three systems that would need fundamental changes for non-Astro meta-framework support:
   - **AST parser**: currently Astro-specific. Find the parser entry point and confirm whether it has any abstraction layer that could support swapping in a Next.js/SvelteKit parser.
   - **File watcher**: currently watches `src/pages/*.astro`. Find the glob patterns. Confirm what changes for a Next.js project (`app/` directory, `.tsx` pages).
   - **Canvas renderer**: currently points at an Astro dev server. Find the canvas iframe `src` construction. Confirm what a Next.js dev server equivalent would require.
   Document the scope honestly — this is not a trivial extension.

Conclude with a gap summary: framework detection coverage (React/Vue/Svelte/Solid today), prop introspection extension points per framework, and the Path B architectural change scope.
