# electron-main/wp/

This directory connects an open project to a WordPress site over the REST API. It stores sources in `.atomcrafter/sources.json`, writes `src/wordpress.ts`, and can scaffold a new Astro project from published pages. Local JSON and JavaScript collections stay in `electron-main/project`. Astro content entry edits stay in `electron-main/content`. `wp.ts` generates `src/wordpress.ts` from the first enabled source only.

## Files

- `wp.ts` registers the `wp` and `wordpress` handlers, regenerates the loader, and injects a marked block into `src/content.config.ts`.
- `wpRequests.ts` parses those IPC payloads and decodes content types and schemas through `sourcesJson.ts`.
- `sourcesJson.ts` reads and writes `.atomcrafter/sources.json`, drops an entry that is not a WordPress source with a string id and url, and treats a file whose version is not 1 as empty.
- `wpRestClient.ts` calls the WordPress REST API through an injected fetcher. It tests the host, lists public types, fetches pages and entries, and infers field types.
- `wpLoaderGenerator.ts` turns one source entry into `src/wordpress.ts` text that calls `defineCollection`.
- `wpProjectScaffolder.ts` returns the WordPress files for a new project, including `sources.json`, the loader, a catch-all page, and up to 20 page stubs.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerWp`. `wordpress:scaffoldProject` calls `scaffoldProject` from `electron-main/project/scaffold.ts` for the base Astro files and the `wordpress-headless` project meta, then writes the map from `wpProjectScaffolder.ts`. The content config block assigns onto `collections` when that export already exists, because `introspect.mjs` reads `mod.collections` and ignores a bare re-export.
