# electron-renderer/canvas

Pure logic for the design canvas — the iframe that renders the live Astro dev
preview. Nothing here renders UI or issues IPC calls; it exists to handle the
hard geometry and protocol problems that the iframe boundary creates.

What lives here has **no dependency on `electron-renderer/panels`** (it is consumed by
`PreviewPane.tsx` there) and **no dependency on `electron-renderer/features/style-panel`** (which
consumes it via `lib/host.ts`'s `queryCanvas` call). The dependency runs one
way: panels → canvas.

## Files

- **[canvasQuery.ts](./canvasQuery.ts)** — the message-passing bridge between
  the app and the canvas iframe. The style panel's source-based selector
  matcher can't see past a component boundary, and runtime-added classes
  (`class:list`, scripted adds) don't appear in the AST at all. `queryCanvas`
  solves this: it posts an `atom:query` to the iframe, asking for a node's live
  identity (tag, id, classes, attributes), which of a given list of CSS
  selectors actually match it in the real DOM, and what its computed CSS
  values are — all answered by Chromium's own engine, not a re-implementation.
  `setCanvasFrame` registers the iframe; `tellCanvas` fires one-way messages
  (e.g. framework-preview CSS); `noteCanvasReady` re-sends any held questions
  when the page announces its markers are mapped. Falls back silently to null
  when the frame is absent or unresponsive — callers degrade to the source
  matcher.

- **[canvasClick.ts](./canvasClick.ts)** — decodes what a canvas click means
  in terms of editor navigation. The canvas reports the path of the deepest
  marked node under the pointer (or null). `canvasClickAction` maps that to one
  of five outcomes: `inner` (a node inside the component being drilled into —
  select it), `select` (a node on the open page), `layout` (chrome the layout
  renders, outside `<slot>` — select the layout node), `close` (the user clicked
  away from the current component — back out), or `nothing` (the canvas couldn't
  map the click; leave everything as it is). The key invariant: an unmappable
  click (null path, no `outside` flag) never closes a component — only a click
  the canvas *could* attribute to somewhere else justifies leaving.

- **[outlineBoxes.ts](./outlineBoxes.ts)** — deduplicates the bounding-rect
  list the canvas reports for a node. A node inside a loop renders once per
  item (correctly outlined separately), but a component's markup may span
  several marked runs, or a page script may clone an element, producing the
  same rect multiple times. Drawing translucent overlays on the same pixel
  area twice or more makes the overlay opaque — `onePerPlace` keeps only the
  first of any set of boxes where one covers another (1 px slack for float
  imprecision). Also exports `hoverIsSelection` (prevents drawing a second
  hover outline when it coincides exactly with the selection, occurrence-aware)
  and `sameCopy` (preserves which loop-item copy is selected when stepping with
  arrow keys, rather than jumping back to the first copy each time).

- **[spacingBands.ts](./spacingBands.ts)** — computes the coloured strips the
  canvas draws to visualise spacing when a padding/margin/gap property is
  hovered in the style panel. Converts computed pixel values (`ElementSpacing`)
  and the element's border box into `SpacingBand` rects — one strip per active
  side. Margin strips are drawn outside the border box; padding strips inside.
  Adjacent side strips own their corners (left/right run full height; top/bottom
  stop short when a side strip is also drawn) so strips never overlap. Gap bands
  (`row`/`column`) come as pre-measured rects from the canvas itself (`gapBandsFor`
  in `preload.js`) and are just filtered here — there's no geometry to compute
  since only the laid-out page knows where the children are.

## What this directory must NOT import

- `electron-renderer/panels/` — these are low-level primitives consumed by panels, not the
  other way round.
- `electron-renderer/features/style-panel/` — `canvasQuery.ts` is called from `style-panel/lib/host.ts`;
  a circular import here would be a build error.
- `electron-renderer/app/App.tsx`, `electron-renderer/platform/` — canvas logic is pure; IPC and top-level app state
  are the caller's responsibility.

## Conventions / gotchas

- **The canvas is a real iframe boundary.** Clicks inside it do not bubble to
  the parent document; message passing via `postMessage`/`atom:*` is the only
  channel. `iframeDismissBridge.ts` in `electron-renderer/primitives/ui` handles the side effect of that
  for popup dismissal — nothing in this directory does.
- **`queryCanvas` is best-effort, not a guarantee.** It resolves `null` on
  timeout (1500 ms), on a missing frame, or when the page reports it hasn't
  mapped its markers yet (held and re-sent on `atom:canvas-ready`). Every caller must
  have a fallback — typically the source-based style-panel matcher.
- **`data-atom-p` attributes are the node-identity protocol.** The preload script
  injects them at render time; `canvasQuery.ts` and `canvasClick.ts` both rely
  on the canvas having those markers present. A page that errors before the
  markers are injected results in null from all queries.
- **Occurrence vs. path.** A node path (e.g. `0.1.3`) is the same string for
  every copy of a node inside a loop. The canvas appends an occurrence counter
  when reporting a click or a box; `outlineBoxes.ts` and `canvasClick.ts` carry
  that `occ` field alongside `path` wherever "which copy" matters.
