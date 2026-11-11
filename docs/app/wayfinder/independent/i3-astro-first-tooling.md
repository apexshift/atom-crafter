# Wayfinder — I3 Astro-First Tooling

## Prompt

We need visual tooling for all Astro-specific primitives, delivered incrementally as Astro ships them. The consistent model is: canvas badge/indicator showing state + panel giving precise control, working together. Exceptions: Middleware is panel-only (server-side, no DOM representation). Priority order: Islands → View Transitions → Actions → Server Islands → Middleware → Astro DB → `astro:env`. Before implementing, discover the canvas overlay model for badges, the Astro config parsing surface, and the existing client directive awareness.

Specifically, answer:

1. **Astro Islands — current client directive awareness** — Find where the app currently reads or renders Astro component usage in `.astro` files. When a component is used as `<MyComponent client:load />`, does the app parse the `client:*` directive? Find the AST node representation of a client directive in the Astro parser output. This is the data the Islands canvas badge and panel read from.

2. **Canvas badge system** — Find whether the canvas has any existing badge or annotation system for elements (e.g. a "component" badge, a "dynamic" indicator). If not, find the canvas overlay infrastructure from 1.3 and 1.4 — the badge layer for Islands, View Transitions, and Server Islands must sit in the same overlay. What is the minimum badge component needed (an icon + label, positioned relative to the element's bounding rect)?

3. **Client directive write-back** — When the user changes a client directive in the Islands panel (e.g. from `client:load` to `client:visible`), the `.astro` source must update. Find the AST write-back for JSX-like attributes on Astro component usage. Confirm whether `client:*` directives are treated as standard attributes by the Astro parser/serialiser.

4. **`client:only` framework argument** — `client:only="react"` requires a string value, unlike other directives which are boolean attributes. Find whether the existing attribute write-back handles valued attributes vs. boolean attributes differently. The Islands panel must render a framework selector (React / Vue / Svelte / Solid / Preact) when `client:only` is chosen.

5. **View Transitions — `transition:name` write-back** — `transition:name` is set as an attribute on an element (e.g. `<img transition:name="hero" />`). Find the attribute write-back path and confirm it handles Astro's `transition:*` directive namespace. This is a standard attribute write — confirm no special handling is needed.

6. **View Transitions — page-to-page preview** — Scrubbing or triggering a View Transition between two pages requires both page renders to be available simultaneously. Find how the canvas currently renders a single page. Can a second iframe be loaded alongside the main canvas iframe to serve as the "before" state? Find whether the canvas component supports multiple simultaneous iframes.

7. **Astro Actions — current awareness** — Astro Actions (stable in Astro 4.15, `src/actions/index.ts`) allow type-safe server functions called from the client. Find whether the app currently scans `src/actions/` or has any awareness of Astro Actions. This is the starting point for the Actions visual binding panel.

8. **Server Islands** — Server Islands (`server:defer` directive, Astro 5.x) render components on the server after the initial page load. Find whether the app's Astro version supports Server Islands. Find the `server:defer` directive in the AST — it follows the same pattern as client directives (Q1 above) and should reuse the same badge and panel infrastructure.

9. **Astro config version tracking** — The primitives to surface depend on the Astro version installed in the user's project. Find where the app reads the installed Astro version. Confirm that version-gating (e.g. only show Server Islands panel if Astro >= 5.0) is feasible with the existing Astro config parsing code.

10. **Middleware panel** — Middleware (`src/middleware.ts`) is panel-only. Find whether the app currently has any awareness of `src/middleware.ts`. The panel needs to: detect the file's existence, show the middleware function's exported sequence (if using `sequence()`), and allow adding/reordering middleware functions. Find the file-existence check and sequence parsing entry point.

Conclude with a gap summary: client directive AST representation, canvas badge layer, View Transitions dual-iframe feasibility, and Astro version-gating mechanism.
