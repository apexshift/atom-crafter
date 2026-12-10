# electron-renderer/schema

This directory owns HTML element attribute schemas. CMS JSON inference and Astro content-collection forms live in `electron-renderer/features/cms` (`cmsSchema.ts` and `contentSchema.ts`).

Nothing here touches the filesystem or the main process. The parsing of a component's `interface Props` / `Astro.props` lives in `engine/astro/propSchema.ts`. The host wrappers are `electron-main/properties/readComponentProperties.ts` and `electron-main/properties/propertyDefinitions.ts`.

## Files

- [`elementSchemas.ts`](./elementSchemas.ts) — hand-written attribute schemas
  for built-in HTML tags (`button`, `input`, `img`, etc.), since plain
  elements have no `interface Props` to parse from. Also owns HTML content-model
  data used by the structure panel/tree: `HTML_TAGS` (insertable tag list),
  `VOID_TAGS`, `PHRASING_TAGS`, and `canContainTag()`, which decides whether a
  tag is legal as a direct child of another (fixed-children parents like
  `<ul>`/`<table>`/`<select>` are whitelisted; unknown/custom tags are always
  allowed — "better to allow than block a valid page"). `GLOBAL_ATTRS` lists
  attributes considered valid regardless of tag, e.g. when a tag is swapped.
  `elementSchemas.ts` mirrors the `{name, type, options, default}` shape used
  for component props, so `PropsPanel` can render both through one code path.

## How this fits with the rest of the app

`PropsPanel`, `StructurePanel`, and `electron-renderer/primitives/ui/InsertSearch.tsx` use `elementSchemas.ts` for built-in tag attributes, insertable-tag lists, and content-model validation. `electron-renderer/page/pageModel.ts` uses it to decide legal drop targets. `CmsPanel`, `CmsView`, and `ContentView` render forms from `electron-renderer/features/cms`.
