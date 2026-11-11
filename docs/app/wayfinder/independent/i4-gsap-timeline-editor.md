# Wayfinder — I4 GSAP Visual Timeline Editor

## Prompt

We need an integrated visual animation editor for projects with GSAP installed: canvas and timeline working together, ScrollTrigger from day one, Lenis/ScrollSmoother detection, code generated directly into the component's `<script>` block. Inspired by Webflow's GSAP integration but Astro-native and framework-agnostic. Before implementing, discover the canvas overlay model for animation state, the timeline panel architecture, and the script block code generation path.

Specifically, answer:

1. **GSAP detection** — Find the `package.json` read path from 3.8 and 8.3. Confirm a `detectGSAP(projectRoot)` check can be derived: read `dependencies` and `devDependencies`, check for `gsap`. Find where in the app's startup or project-open sequence this check should run so the GSAP editor surfaces (or hides) automatically without a restart.

2. **Smooth scroll detection** — From Idea 1 (starter projects): find or confirm the `detectSmoothScrollLibrary(projectRoot)` utility. It must distinguish between `lenis` / `@studio-freight/lenis` and `gsap`'s own ScrollSmoother (part of the Club GSAP `ScrollSmoother` plugin, registered separately). The timeline editor generates different scroll integration code for each.

3. **Canvas animation overlay** — When an element has a GSAP tween or timeline targeting it, the canvas must show a visual badge (from I3's badge layer). Find the canvas overlay infrastructure. The animation badge needs: an indicator that the element is animated, the animation type (tween, timeline, ScrollTrigger), and a click target that focuses the timeline panel on that element's tracks.

4. **Timeline panel architecture** — The timeline is a new panel — not a right-rail tab but a bottom dock (like the terminal, Phase 1 — `⌘J`). Find the bottom dock panel system. What panels currently live there? Can a new dockable panel be registered? The timeline needs: a horizontal time axis, per-element tracks, keyframe markers (draggable), a scrub playhead, and a ScrollTrigger section for scroll-driven animations.

5. **GSAP tween AST detection** — When a component is selected, the timeline panel must find any existing GSAP calls targeting that element in the component's `<script>` block. Find the `<script>` block extraction from 2.3 and 4.3. The detector must parse `gsap.to('.selector', {...})`, `gsap.timeline().to(...)`, and `ScrollTrigger.create({...})` calls — find whether the existing AST parser (TypeScript compiler API or Babel) can traverse these call expressions.

6. **Script block code generation** — New animations created in the timeline editor must be written back as GSAP code into the component's `<script>` block. Find the script block write-back path (from 2.3 prop write-back, 4.3 TypeScript service). The generator must produce idiomatic GSAP code: `gsap.to(element, { duration, ease, ...props })` or `gsap.timeline({ scrollTrigger: {...} }).to(...)`. Find whether an AST builder or string template is used for other script block insertions.

7. **ScrollTrigger configuration panel** — ScrollTrigger has many options: `trigger`, `start`, `end`, `scrub`, `pin`, `markers`. The panel needs controls for each. Find any existing multi-field property panel (e.g. the shadow editor, the gradient editor from the roadmap) to use as a UI pattern for the ScrollTrigger configuration section.

8. **Canvas scrub** — Scrubbing the timeline playhead must update the canvas to show the animated state at that time position. For time-based tweens: inject a GSAP script into the iframe that creates the tween paused and seeks to the scrub position. For ScrollTrigger: simulate scroll position in the iframe. Find the canvas script injection mechanism (from 1.1 contenteditable injection, or the patch DOM updater) — this is what the scrub playhead drives.

9. **Easing visualisation** — Keyframes have easing. The app already ships `EasingEditor.tsx`. Find it. Confirm it can be embedded inline in a keyframe popover within the timeline panel, and that it outputs a GSAP-compatible ease string (e.g. `"power2.inOut"`, `"elastic.out(1, 0.3)"`).

10. **Club GSAP plugins** — ScrollTrigger is free; premium plugins (ScrollSmoother, MorphSVG, SplitText) require a Club GSAP licence. Find whether the editor should: (a) only surface controls for installed plugins (detected from `package.json`), (b) show all controls but gate premium ones behind an "Install Club GSAP" prompt. Confirm the detection approach.

Conclude with a gap summary: bottom dock panel registration, script block code generation approach (AST builder vs. string template), and canvas scrub injection mechanism.
