# test/icons/

These tests lock the icon barrel in `electron-renderer/primitives/icons/` and the two panel registries that take those icons. They do not draw the panels. They do not snapshot SVG path data.

## What these tests lock

- `breakpoint-icon-catalog.test.ts` locks `electron-renderer/primitives/icons/breakpointIconCatalog.ts`. Every catalog id names a file in `electron-renderer/primitives/icons/ui` and resolves to a component. An unknown id falls back to `DesktopIcon`. A saved old page-tree id still draws that glyph. `breakpointIconComponentFor` uses the historical icon for a default breakpoint, lets an explicit icon field win, and falls back for a custom id with no icon.
- `icon-barrel.test.tsx` locks the wrappers in `electron-renderer/primitives/icons/index.ts`. Omitting `size` keeps the file default. `size` sets width and height. `className`, `style`, and extra SVG attributes pass through. `elementIcon` looks up a tag glyph and falls back to the custom glyph. `astroAssetIcon` maps Image and Picture to different drawings.
- `icon-catalog.test.ts` locks the barrel contract. Every authored SVG under `electron-renderer/primitives/icons/` is exported from `electron-renderer/primitives/icons/index.ts`. Importing the file from outside the barrel does not count. The renderer has no authored inline SVG outside the allowlist, and every allowlisted file still exists.
- `panel-body-registry.test.ts` locks `electron-renderer/app/PanelBodyRegistry.ts`. A body registers by view id, lists in rail priority order, follows the rail visibility query, skips an unknown rail id, keeps a hidden view such as `prop-schema`, and replaces a body on a second register of the same id.
- `panel-view-registry.test.ts` locks `electron-renderer/primitives/ui/PanelViewRegistry.ts`. `getViews` keeps registration order by ascending priority and drops entries whose `visibleFor` returns false. `getRailGroups` groups visible views in stable group order. A footer slot stays out of the grouped rail. Re-registering an id replaces the entry.

## How it relates to neighbors

The catalog walks `electron-renderer/primitives/icons/` and `electron-renderer/`. The registries live in `electron-renderer/primitives/ui/PanelViewRegistry.ts` and `electron-renderer/app/PanelBodyRegistry.ts` and only borrow icons from this folder's tests.
