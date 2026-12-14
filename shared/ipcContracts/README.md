# shared/ipcContracts/

This directory owns the IPC payload types that outgrew `shared/ipcContracts.ts`. Each file exports one channels map, and the prefixes in that map can differ from the file name. `app.ts`, `content.ts`, `css.ts`, `git.ts`, `project.ts`, and `styles.ts` still give some types an index signature, so a value may carry fields the named keys do not list. This directory does not register handlers and does not declare `BridgeApi` methods. `shared/ipcContracts.ts` re-exports every type here and intersects the 15 maps into `IpcChannels`.

## Files

- `app.ts` types `project:pending`, `project:close`, the project dialogs, `native` undo and clipboard, `settings:get`, the `recents` channels, `selection:copy`, and `shell:openExternal`.
- `assets.ts` types asset listing, upload, move, rename, delete, mkdir, text read and write, and image dimensions.
- `breakpoints.ts` types breakpoint read, write, remove, and the list of CSS and Astro model files, and re-exports `Breakpoint` from `shared/breakpoints.ts`.
- `columnGuides.ts` types column guide read and write with `ColumnGuidesSettings` from `shared/columnGuides.ts`.
- `componentProperties.ts` types `component:properties`, `component:editProperties`, and `component:renameProperty`, using `ComponentProperties` and `PropertyChange` from `shared/componentProperties.ts`, and types the two mutation results as `Result` from `shared/result.ts`.
- `content.ts` types content config, collections, entries, writes, validation, rename, create, delete, targets, and a sample entry.
- `css.ts` types the css variable read and the edit envelopes for set, move, add, rename, section title, remove section, add section, and move heading.
- `designSystem.ts` types `design-system` entitlement, read, write, and remove, and exports `FrameworkWriteRequest` with `settings` typed as `FrameworkSettings` from `shared/frameworkSettings.ts`.
- `devServer.ts` types `dev:start`, `dev:stop`, `dev:probe`, `dev:diagnose`, `preview:atCommit`, `preview:stop`, and `project:injectedRoutes`.
- `git.ts` types git info, GitHub status, init, checkout, log, file lists, merge, park, commit, restore, push, and publish.
- `layerUpgrade.ts` types `layer-upgrade:plan`, `apply`, `restore`, and `decline`, and re-exports the plan types from `engine/css/layerUpgrade.ts`. A plan answer carries the `cssLayers` marker. Apply answers a receipt with the writes and the previous project meta text, and restore takes that receipt.
- `project.ts` types project create, clone, scan, and class lists, plus `cms`, `component:create`, `component:usage`, and `src` text channels, using `Node` and `PageImport` from `shared/domain/pageNode.ts` and `shared/domain/pageModel.ts`.
- `styles.ts` types style file lists and CSS read and write, and types a digest mismatch as `WriteConflict` with `Digest` from `shared/domain/paths.ts`.
- `terminal.ts` types terminal start, resize, close, and clipboard image save.
- `wordpress.ts` types `wp:readSources`, `wp:init`, and the `wordpress` test, save, enable, sync, collection, schema, and scaffold channels, and types a mapping's field type as `CmsFieldType` from `shared/cmsFieldType.ts` except `code`.

## How it relates to neighbors

`shared/ipcContracts.ts` is the only importer of this directory, keeps page, folder, and watch channels in `CoreChannels`, and is where `electron-main/style/cssVars.ts` imports the css edit types. `shared/bridgeApi.ts` types `designSystemWrite` with `FrameworkWriteRequest`, while `design-system:write` in `designSystem.ts` uses `DesignSystemWritePayload`, whose `settings` field is `object`.
