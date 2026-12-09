# test/wp/

Tests for the WordPress headless connector. Production code lives in [electron-main/wp](../../electron-main/wp). REST cases inject a fetcher and do not call the network. This folder does not run WordPress.

## What these tests lock

- `sources-json.test.ts` checks `readSources`, `writeSources`, `addSource`, `updateSource`, `setEnabled`, and `deleteSource`. A missing, invalid, or schema-mismatched `sources.json` reads as an empty file. Write round-trips and ends with a newline. Update and delete of an unknown id leave the file unchanged. Collection schemas round-trip, and an entry without schemas still reads.
- `wp-ipc.test.ts` loads `registerWp` from [electron-main/wp/wp.ts](../../electron-main/wp/wp.ts). Every `wordpress:` channel registers through `handle()`. A malformed payload names the channel and the field. `readSources` ignores the payload and reads the open project. Init with no project is false.
- `wp-rest-client.test.ts` checks `testConnection`, `discoverCpts`, `fetchPublishedPages`, `fetchCollection`, and `inferFieldSchema` with a fake fetcher. A bad URL, a thrown fetch, and a non-WordPress body return those errors. Discovery drops built-in types, including page, and keeps a public type `rest_base`. Published pages become a tree from parent ids, follow `X-WP-TotalPages`, and return a 30-page response in full. Field inference marks priority and ACF fields included and omits denylisted keys.
- `wp-loader-generator.test.ts` checks `generateLoader`. Every file starts with the soft header. Empty content types emit no import and no export. Each content type exports a loader that fetches `restBase`. A Zod object is emitted only for included mappings that are not code-typed.
- `wp-project-scaffolder.test.ts` checks `generateWpProjectFiles`. The tree always includes `sources.json`, `wordpress.ts`, `content.config.ts`, and `src/pages/[...slug].astro`. Each published page gets a stub that calls `getEntry`. Posts and other content types get their own stubs.

## How it relates to neighbors

`registerWp` is the host entry. It calls the sources, REST, loader, and scaffolder modules in [electron-main/wp](../../electron-main/wp). The generated project is Astro source, not a running site.
