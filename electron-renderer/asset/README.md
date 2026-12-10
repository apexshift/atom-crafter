# electron-renderer/asset

Pure logic for how assets (images, video, audio, and Astro's built-in `<Image>`/
`<Picture>`) are named, requested, and represented — no UI, no IPC calls. The
actual browsing UI lives in [`electron-renderer/features/assets/AssetsPanel.tsx`](../features/assets/AssetsPanel.tsx)
and [`electron-renderer/primitives/ui/AssetField.tsx`](../primitives/ui/AssetField.tsx); those talk to the main
process via `ipc.ts` for the real file listing (`assets:list` etc.) and import
from here for path math and the pick-request protocol.

## Files

### [assetPath.ts](./assetPath.ts)

Converts between "however a value in the page/schema data names an image" and
"the project-relative rel the Assets panel deals in" (e.g. `public/logo.svg`,
`src/assets/hero.png`).

- `isExternalAsset` — true for `http(s)://`, protocol-relative `//`, `data:`, `blob:` URLs.
- `assetRelCandidates(value, baseDir)` — the rel(s) a raw value could point at,
  best guess first. Handles the `~/`/`@/` src aliases, rooted `/x` paths
  (→ `public/x`, except `/src/...` which is the dev-server's raw-source
  passthrough), explicit `public/`/`src/` prefixes, and bare/explicit-relative
  paths resolved against `baseDir` (the dir of the file the value lives in).
  A bare relative path (`hero.png`) is ambiguous — could be a sibling of the
  file or a `public/` path — so it returns multiple candidates; an
  explicit-relative one (`./hero.png`, `../x.png`) never falls back to `public/`.
- `assetRelOf` — first (best) candidate, for messages and for opening the
  picker in the right folder.
- `relativeAssetPath(fromDir, toRel)` — plain relative-path math (`../assets/a.png`).
- `assetValueFor(pickedRel, baseDir)` — the inverse: what to *write* back into
  the file once a rel is picked. `public/` rels become rooted URLs (`/x.svg`);
  everything else becomes a path relative to `baseDir` (the only form a
  bundler can resolve), since that's what Astro's `image()` schema expects.

Everything here is string manipulation over project-relative rels; it never
touches the filesystem itself (that's `electron-main/assets/assets.ts` on the main-process
side, via `ipc.ts`).

### [assetPick.ts](./assetPick.ts)

A tiny single-slot pub/sub bus for "please open the Assets panel and let me
pick something," used because the field asking (a `src` prop, a background,
etc.) can be many component levels away from the panel that answers.
`requestAsset(req)` sets the pending request and notifies the one registered
listener (App, via `onAssetRequest`); `clearAssetRequest()` clears it. Only
one request is ever in flight — there's no queue — which is what makes the
single global `pending` variable safe. `AssetPickRequest.onPick` receives both
the picked rel and the full `AssetEntry` (root + abs path), because whether
the value should become a URL string or an ESM import depends on which root
(`public` vs `src`) the file lives under.

### [astroAssets.ts](./astroAssets.ts)

Static definitions for `astro:assets`' `<Image>` and `<Picture>` components.
These aren't scanned from project files like normal components (they have no
`.astro` file), so their prop schemas are hand-declared here and the insert
palette ([`InsertSearch.tsx`](../primitives/ui/InsertSearch.tsx)) treats them as a third
category — not a project component, not a plain HTML tag.

Notable: `PLACEHOLDER_SRC`/`PLACEHOLDER_PROPS` — what a freshly-dropped
`<Image>` gets before a real asset is picked. It's a `data:image/svg+xml` URI,
not an empty or missing `src`, because Astro validates `src` at render time
and throws (`ExpectedImage`) on anything invalid, which would take down the
whole preview page rather than just showing a placeholder box.

## Gotchas

- `assetRelCandidates` returning more than one candidate is a real ambiguity,
  not a bug — callers (`assetRelOf`, `AssetField`) need to decide how hard to
  try each guess (e.g. checking existence) versus just taking the first.
- Path handling assumes everything stays inside the project; `normalizeRel`
  returns `null` (not a mangled path) if `..` segments would climb above the
  project root.
- `assetValueFor` and `assetRelCandidates` are not simple inverses of each
  other — round-tripping a value depends on `baseDir` being the same on both
  sides (the dir of the file being edited).
