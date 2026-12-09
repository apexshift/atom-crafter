# electron-main/content/

Astro **content collections** only (`content:*` IPC channels) — schema-defined
collections declared in `src/content.config.ts`. JSON/JS "CMS" collections
that aren't Astro content collections stay on [../project.ts](../project/project.ts)
(`cms:*`).

## Files

- [contentRequests.ts](./contentRequests.ts). Parse functions for `content:*` payloads. `content.ts` passes them to `handle()`.
- [content.ts](./content.ts) — registers the `content:*` IPC handles. Thin
  glue over the other files here: reads the config, lists/writes/renames
  entries. Writes go through `projectFs`, which records a digest so the
  watcher does not treat the app's own edit as an external file change.
- [contentConfig.ts](./contentConfig.ts) — reads a project's
  `src/content.config.ts` (or the pre-Astro-5 `src/content/config.ts`) and
  reports what collections it declares. The config is real TypeScript that
  imports the virtual `astro:content` module and builds real zod schemas —
  parsing it as text would be guesswork, so it's **bundled with esbuild and
  run in a child process**, with `astro:content`/`astro/loaders` pointed at
  the stubs in `content-config-stubs/`. Child process because this executes
  arbitrary project code (a throwing config or hanging loader must not take
  the app down).
- [contentEntries.ts](./contentEntries.ts) — finds, reads and writes entries
  of a collection. Where an entry lives depends on the loader (glob = one
  file per entry; file = all entries in one data file); what it looks like
  depends on the file's format, so every write goes through `../formats/`
  rather than re-serializing. Also computes each entry's `id` the same way
  Astro would (from path, from a field, from the key it sits under) since
  `reference()` calls resolve against that id.
- [contentRefs.ts](./contentRefs.ts) — plans and applies entry **renames**.
  An id is not just a label — `reference("authors")`, dynamic routes, and
  other entries' fields all point at it, and Astro fails *silently*
  (`getEntries()` returns holes) if a rename misses one. So every field in
  every collection that could reference the entry is found first, by walking
  the JSON Schema, and the plan says exactly what will change before
  anything is written.
- [cmsRefs.ts](./cmsRefs.ts) — finds the files that `import` a JSON
  collection and rewrites the import to `const x = []` when the collection
  is deleted, so a page that loops over the now-missing data still renders
  (empty) instead of failing to build. Also resolves TS path aliases from
  `tsconfig.json`.
- [content-config-stubs/](./content-config-stubs) — the virtual-module stubs
  fed to the esbuild-bundled config (see contentConfig.ts above):
  `stub-astro-content.mjs` (stands in for `astro:content`, using the
  project's own `zod` instance), `stub-astro-loaders.mjs` (tags `glob()`/
  `file()` calls without running them; anything else is treated as a custom
  loader whose collection is read-only), and `introspect.mjs` (turns the
  loaded config into a JSON Schema manifest, the editor's actual contract).

## How it relates to neighbors

- Depends on `../../engine/formats` for the actual byte-level entry edits (JSON,
  YAML, TOML, CSV, NDJSON, frontmatter).
- Depends on `../watch.ts` (self-write marking) and `../app/appPaths.ts`
  (`MODULE_EXT`, to require sibling modules correctly from source vs. the
  dist emit).
- `../project.ts` explicitly does *not* handle Astro content collections —
  read the comment at the top of content.ts and project.ts if the split
  between `content:*` and `cms:*` is ever unclear.

## Gotcha

Running the project's own config in a child process means a slow or
misbehaving loader can make `content:*` calls hang or time out
(`RUN_TIMEOUT` in contentConfig.ts) rather than crash the app — if a
collection stops appearing, check the config with the app's own dev
tooling before assuming the introspection code is wrong.
