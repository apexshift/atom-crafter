# Icons

Complete, previewable SVG files for the editor UI. Open them in Finder, Figma, or a browser — you do not need to run the app to see a drawing.

## Folders

- `ui/` — shared controls (plus, close, trash, grip, …)
- `elements/` — tag glyphs, named for the tag (`div.svg`, `h1.svg`)
- `style-panel/<control>/` — glyphs that belong to one style-panel control
- `brand/` — logo and Astro-asset mark

## Naming

Kebab-case, named for the meaning. Do not put `icon` in the file name: `plus.svg`, not `plus-icon.svg` or `PlusIcon.svg`. Element files do not get an extra `element-` prefix; the folder already says what they are.

Each file is a complete SVG: view box, `currentColor` (or a real brand fill), and the stroke or fill that drawing uses.

## Adding an icon

1. Add the file in the folder that matches the product surface.
2. Export a named component from `index.ts`. `ui/plus.svg` becomes `PlusIcon`.

That is the whole process. CI fails if a file is not exported from the barrel.

Engineers import named components from the barrel (`PlusIcon`), not a path and not a name string.

## Compile-time SVGO

The bundler optimises what the app ships, in both the dev server and the production build. It never writes that output back to these files. Do not run SVGO (or any optimiser) on the files on disk — the source should stay editable.

## Runtime SVGs that stay in code

Two drawings are generated at runtime and do not belong here:

- the easing-curve bezier, which is built from the current timing value
- user-supplied clip-path markup
