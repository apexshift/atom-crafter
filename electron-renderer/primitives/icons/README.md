# Icons

Complete, previewable SVG files for the editor UI, plus the TypeScript that
turns each one into a sized React component. Open the `.svg` files in
Finder, Figma, or a browser — you do not need to run the app to see a
drawing.

## Folders

- `ui/` — shared controls (plus, close, trash, grip, …)
- `elements/` — tag glyphs, named for the tag (`div.svg`, `h1.svg`)
- `style-panel/<control>/` — glyphs that belong to one style-panel control
- `brand/` — logo and Astro-asset mark

## Key files

- [`index.ts`](./index.ts) — the barrel. Imports every `.svg` via SVGR
  (`?react`) or as a raw string (`?raw`), wraps each with `wrapIcon`, and
  exports one named component per file (`ui/plus.svg` → `PlusIcon`). Also
  hosts the small lookup helpers built on top of the catalog: `elementIcon`
  (tag name → glyph, via the `TAG_ICONS` map, falling back to `CustomIcon`),
  `astroAssetIcon` (Image vs. Picture), and `variableTypeIcon` /
  `variableTypeGlyph` (variable kind → glyph or raw markup, for contexts that
  need a markup string instead of a component).
- [`wrapIcon.tsx`](./wrapIcon.tsx) — the thin runtime wrapper every icon goes
  through: sets `aria-hidden`, `display:block`/`flex-shrink:0` (so a glyph is
  never inline), and turns an optional `size` prop into `width`/`height` (the
  raw SVG file's own dimensions are the default when `size` is omitted).
- [`breakpointIconCatalog.ts`](./breakpointIconCatalog.ts) — the breakpoint
  picker's icon list. Deliberately scoped to `ui/` only (`elements/` and
  `style-panel/*` glyphs don't suit a breakpoint's meaning). A breakpoint
  persists the icon's kebab-case *id*, not the component; this module is the
  one place that id resolves back to a component, and it always resolves to
  something (`DesktopIcon` as fallback) so a stale id from an older saved
  project never throws.

## Naming

Kebab-case, named for the meaning. Do not put `icon` in the file name:
`plus.svg`, not `plus-icon.svg` or `PlusIcon.svg`. Element files do not get
an extra `element-` prefix; the folder already says what they are.

Each file is a complete SVG: view box, `currentColor` (or a real brand
fill), and the stroke or fill that drawing uses. The SVG's own `width`/
`height` become the component's default size when a caller doesn't pass
`size`.

## Adding an icon

1. Add the file in the folder that matches the product surface.
2. Import it in `index.ts` and export a named component from the barrel.
   `ui/plus.svg` becomes `PlusIcon`.

That is the whole process. `test/icons/icon-catalog.test.ts` walks `electron-renderer/primitives/icons` on
disk and fails if a `.svg` file has no matching barrel export — so a seed
file added without step 2 is caught by the test suite, not by CI convention
alone. Engineers import named components from the barrel (`PlusIcon`), not a
path and not a name string.

## Compile-time SVGO

`vite.config.mjs` runs `@svgr/plugin-svgo` + `@svgr/plugin-jsx` scoped to
`electron-renderer/primitives/icons/**/*.svg(?react)`, optimising what the app ships in both the dev
server and the production build. It never writes that output back to these
files. Do not run SVGO (or any optimiser) on the files on disk — the source
should stay editable.

## Runtime SVGs that stay in code

Two drawings are generated at runtime and do not belong here:

- the easing-curve bezier, which is built from the current timing value
- user-supplied clip-path markup
