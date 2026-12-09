# electron-main/content/content-config-stubs/

These modules stand in for `astro:content` and `astro/loaders` while `electron-main/content/contentConfig.ts` loads a project's content config. They record what the config asked for. They do not load entries or run a loader. `getCollection` and the other runtime helpers throw if the config calls them. `introspect.mjs` emits JSON Schema for the input side of each zod schema, and stamps dates, references, and transforms that JSON Schema cannot say.

## Files

- `stub-astro-content.mjs` exports the project's `astro/zod` `z`, returns `defineCollection` unchanged, and tags `reference()` as a string schema.
- `stub-astro-loaders.mjs` tags `glob()` and `file()` with the loader arguments and does not call `load`.
- `introspect.mjs` turns the loaded config into a collection manifest and validates an entry with the real zod schema.

## How it relates to neighbors

`contentConfig.ts` copies these three files into `node_modules/.atomcrafter` and points the esbuild aliases `astro:content` and `astro/loaders` at the stubs. A loader that is not `glob` or `file` is custom, and `introspect.mjs` marks that collection as not editable.
