# prototypes

Throwaway UI/UX explorations, one subdirectory per design question. Each was
built to answer a specific GitHub issue by putting 2-5 competing variants in
front of a real decision-maker, then keeping (or discarding) the loser. This
is **not** a shared library — nothing here is meant to be imported by
production code as a dependency; when App.tsx does import from here, it's a
narrow, deliberate exception (see `animations/` below), not the norm.

## Directories

- **[`animations/`](./animations)** — answers "what should the in-app GSAP
  interactions editor look like?" Still live: `App.tsx` imports
  `AnimationsInspector`, `AnimationsTimeline`, and `useAnimations` through
  [`boundary.ts`](./animations/boundary.ts), a typed wrapper around the
  untyped `.jsx`/`.js` prototype code (App must not import the `.jsx`/`.js`
  files directly). [`AnimationsCombo.jsx`](./animations/AnimationsCombo.jsx)
  is the chosen combination (Variant B's inspector + Variant A's timeline
  dock) and is what's actually wired in. `AnimationsPrototype.jsx` (the
  original A/B/C switcher harness, toggled with `?variant=`) is now
  orphaned — nothing imports it. [`model.js`](./animations/model.js) is pure
  in-memory state (`useAnimations`); it does not run GSAP, it only *infers*
  the GSAP code a real implementation would produce (`toGsap`), so nothing
  here persists to the actual page/component data.

- **[`component-props/`](./component-props)** — answered #261 (ComponentPropertiesPanel
  placement/interaction). Resolved on Variant E. Was briefly mounted in
  `App.jsx` directly; removed once the decision was made. Excluded from
  TypeScript checking (see `tsconfig.renderer.json`). Per the commit that
  resolved it, meant to be **deleted once the real implementation lands** —
  it hasn't been yet, so the files are still here as a design reference.

- **[`merge-conflict/`](./merge-conflict)** — answered #263 (merge conflict
  resolution UX: split view vs. step-by-step wizard vs. side tray). Resolved
  on Variant B (step-by-step wizard). Also excluded from TS checking, also
  removed from `App.jsx` after the decision. Unlike component-props, the
  commit that resolved this one says the files are being **kept intentionally**
  as an implementation reference, not slated for deletion.

- **[`props-gate/`](./props-gate)** — answers #385 (props-parity props gate
  in Atom Crafter chrome: no Props|Content toggle; prop schema only while
  drilled into a component/layout; instance props on Settings; nested case).
  Four variants (A faithful props-gate, B–D improvements). Run with
  `pnpm props-gate:proto` → `props-gate.html`. Excluded from TS checking;
  throws if imported in a prod build. Verdict goes in [`NOTES.md`](./props-gate/NOTES.md).

- **[`token-stack/index.html`](./token-stack/index.html)** — a single
  self-contained HTML file (no build step, no React) answering #238: does a
  three-tier primitive → semantic → component CSS variable chain feel right
  for Button/Input/Select before speccing 50+ components. Open it with
  `npm run tokens:proto` (just `open`s the file in a browser). Excluded from
  TS checking, not wired into the app at all.

## Conventions / gotchas

- Every prototype file opens with a `// PROTOTYPE (throwaway)` comment
  naming the design question and/or issue it answers, plus a resolution note
  once a variant is chosen. Read that comment before the code — it tells you
  whether the directory is still "live" or is dead weight waiting to be
  deleted.
- Multi-variant prototypes (`component-props`, `merge-conflict`, `props-gate`,
  and `animations`'s original harness) follow the same shape: a `*Prototype.jsx`
  entry that mounts a `Switcher` and swaps between `VariantA.jsx`,
  `VariantB.jsx`, etc., all reading one shared `model.js`. `component-props`,
  `merge-conflict`, and `props-gate` guard their entry with
  `if (import.meta.env.PROD) throw new Error(...)` so a prod build fails
  loudly if one is ever left wired in; `animations`'s harness checks
  `import.meta.env.PROD` inline instead.
- `tsconfig.renderer.json` excludes `merge-conflict`, `component-props`,
  `props-gate`, and `token-stack` entirely from type checking — those
  directories are pure JS/HTML scratch work, not held to the app's `strict`
  TS settings. `animations` is deliberately *not* excluded, because
  `boundary.ts` (typed) is a real import path from `App.tsx`.
- Don't assume a directory is unused just because there's no top-level
  export used elsewhere — check whether `App.tsx`/`App.jsx` history ever
  mounted the `*Prototype.jsx` entry point directly (`git log -- <dir>` shows
  this) even if it's since been removed.
