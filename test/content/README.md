# test/content/

Tests for Astro content collections and for the format writers that patch an entry file. Collection IPC and disk edits live in [electron-main/content](../../electron-main/content). Byte patches live in [engine/formats](../../engine/formats). This folder does not render the content panel.

## What these tests lock

- `content.test.ts` checks `register` and `cleanup` on the content host. Handles ignore a renderer project path and read the open project. A malformed payload is rejected before the handler. `content:writeEntry` sends `cms:changed` only when the write changes the file.
- `content-create-delete.test.ts` checks `createEntry` and `writeEntry` in a temporary project. Slugs increment from `untitled-1`. Format follows existing entries, then an explicit option, then markdown. Required schema fields are scaffolded. A file-loader collection throws.
- `content-config.test.ts`, `content-entries.test.ts`, and `content-refs.test.ts` call `readContentConfig`, `listEntries`, `writeEntry`, `planRename`, and `applyRename`. The suite skips unless `ATOMCRAFTER_CONTENT_FIXTURE` or `~/Downloads/awesome-client-main` contains `src/content.config.ts`. Entry writes must leave the rest of the file. A rename rewrites references and refuses a path outside the project.
- `format-bytes.test.ts` checks JSON, YAML, TOML, CSV, NDJSON, and frontmatter writers, plus `transplant`. One edited value is patched back into the original bytes.
- `unknownAccess.ts` is not a test. `record` and `list` narrow `unknown` JSON for the entry and ref tests.

## How it relates to neighbors

The content view in [electron-renderer/features/cms](../../electron-renderer/features/cms) is locked in [test/panels](../panels). `content.ts` does not register a `cms:` handle.
