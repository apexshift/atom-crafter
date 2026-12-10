# Stage 5 module paths

Stage 5 moved the iframe program and the app host. Comments that named the old files were pointing at paths that no longer exist.

- Canvas iframe modules live in `frame/`. `electron-main/preload.ts` is the only file under `electron-main/` that imports them. `vite.preload.config.mjs` bundles that preload with `frame/`.
- The Electron window host is `electron-main/app/main.ts`. `ASSET_SCHEME` is declared there.
- The project breakpoint list is `.atomcrafter/breakpoints.json`, read and written by `electron-main/style/breakpoints.ts`. `atomcrafter.breakpoints.json` is only the legacy file `electron-main/design-system/designSystemMigrate.ts` moves. The seeder writes defaults when the file is missing. It does not add an `icon` field to a list that already exists. `electron-renderer/primitives/icons/breakpointIconCatalog.ts` keeps the historical icon for those default ids.
- The design system files are `.atomcrafter/design-system.json` and `src/styles/design-system.css`, written by `electron-main/design-system/framework.ts`. `atomcrafter.framework.json` and `framework.css` are migration sources.
- CSS custom-property grouping is `electron-main/style/cssVars.ts`. `fluidCheck` is `electron-renderer/primitives/tokens/fluid.ts`.
