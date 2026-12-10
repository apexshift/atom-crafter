# shared/

Code and types imported by **both** the Electron main process (CommonJS,
`electron-main/`) and the Vite renderer (`src/`), so the two sides type — and in a
few cases literally run — against one definition instead of two copies that
can drift.

Two different sharing mechanisms live here, and which one a file uses matters:

- **Type-only** modules (`ipcContracts.ts`, `bridgeApi.ts`, `frameworkSettings.ts`,
  `componentProperties.ts`, `cmsFieldType.ts`, `result.ts`, `domain/pageNode.ts`) — imported for their
  types on both sides; nothing at runtime depends on them crossing the process
  boundary.
- **Data-only** modules (`breakpoints.ts`, `nodeKinds.ts`, `canvasProtocol.ts`,
  `shortcuts/registry.ts`) — actually
  `require()`d (main, CommonJS) and `import`ed (renderer, Vite) as the *same
  file*, deliberately placed in a top-level `shared/` rather than under
  `src/`: `src/` is not in electron-builder's `build.files`, so a shared data
  file living there would resolve fine in dev and throw on launch in a
  packaged build.

## Files

- [ipcContracts.ts](./ipcContracts.ts) — the inventory of every IPC channel's
  payload/result types. `bridgeApi.ts` and `electron-renderer/platform/ipc.ts` both type against
  this rather than one declaring the shapes and the other reaching into it.
  Error-code unions and the `Result`/`IpcError` wrapper are *not* here — they
  describe how the renderer wraps a call, and live in `electron-renderer/platform/ipc.ts`.
  `IpcChannels` maps a channel name to its `{ req, res }`; main's `handle`,
  preload's `relay` and `BridgeApi`'s `Invoke<C>` methods all key off it.
  Channel families too big to sit inline live in
  [ipcContracts/](./ipcContracts/README.md). That folder has 14 channel maps.
  `ipcContracts.ts` re-exports those types and intersects the 14 maps into
  `IpcChannels`. Always import from `ipcContracts.ts`. The domain files are
  where a type is declared, not where it is consumed.
- [bridgeApi.ts](./bridgeApi.ts) — the `window.bridge` contract (`BridgeApi`) the preload
  script implements (`electron-main/preload.ts`) and the renderer calls through.
  The `Window` augmentation and the `ipc` client that wraps each call in a
  `Result` stay in `electron-renderer/platform/ipc.ts` — that's the consumption point, not the
  contract.
- [frameworkSettings.ts](./frameworkSettings.ts) — the on-disk/IPC shape of a
  project's Core Framework config (colors, scales). The engine that
  interprets these settings lives in `src/framework-engine.ts` and imports
  the type back from here.
- [breakpoints.ts](./breakpoints.ts) — the `Breakpoint` type and the
  project-owned breakpoint list read by both the canvas (pins preview width)
  and the style panel (native styles at that width). See CONTEXT.md's
  **Breakpoint** entry for the vocabulary (it is not called a "device" in
  this codebase, deliberately).
- [canvasProtocol.ts](./canvasProtocol.ts) — every canvas↔app protocol name
  (`atom:*` postMessage types, `data-atom-*` markers, HMR events, virtual
  module ids, preview CSS hooks, drag MIME types). Main, preload, renderer,
  and the morph client all import from here so a rename cannot desync the
  iframe (#767). Values live only in this file; a ratchet test bans the
  retired historical prefix from creeping back.
- [nodeKinds.ts](./nodeKinds.ts) — `NODE_KINDS` / `NodeKind`, the page-tree
  node kinds. The `Node` union is tagged by the same list. The page model
  decoder tests kinds against the runtime list.
- [domain/pageNode.ts](./domain/pageNode.ts) — the page tree's `Node` union,
  its member types including `PropValue`, and the cross-kind readers
  (`childrenOf`, `propsOf`, `nameOf`). The parsers in `engine/` build it and
  `engine/page/node.ts` re-exports it.
- [domain/pageModel.ts](./domain/pageModel.ts) — `PageModel`, `PageImport`,
  and `decodePageModel`, which checks every node against its variant. The
  renderer decodes `page:read` through it. Main's `page:write` handler
  decodes the model in each `set-page` intent and rejects one it cannot
  decode before anything is written.
- [cmsFieldType.ts](./cmsFieldType.ts) — `CmsFieldType`, the CMS field-type
  union. The WordPress connector (`electron-main/wp/`) and `ipcContracts.ts` name
  it; `electron-renderer/features/cms/cmsSchema.ts` re-exports it alongside the inference that
  produces it, which stays renderer-side.
- [cmsLabel.ts](./cmsLabel.ts) — `labelize`, the label for a JSON file name or a field key. CMS and WordPress both use it, and neither feature imports the other.
- [componentProperties.ts](./componentProperties.ts) — shared types/limits
  for the Component Properties panel (`ComponentProperty`, `PropertyEditing`,
  max name/type/description lengths), used by both the renderer panel and
  `electron-main/property*.ts`.
- [result.ts](./result.ts) — the app's general `Result<T, E>` /
  `ok`/`err` helpers. Convention: **expected failures are values, programmer
  errors throw** — don't catch a throw into a `Result`.
- [shortcuts/registry.ts](./shortcuts/registry.ts) — the single place every
  keyboard accelerator string is declared. Data only — no `KeyboardEvent`
  handling, no platform detection, no validation logic; those live
  renderer-side in `electron-renderer/app/shortcuts/` (not packaged, since `validateRegistry`
  is a dev-time check with no business shipping to users). Entries are
  **commands, not key combinations**: Redo is one command with two bindings;
  the four breakpoint keys are four separate commands because their bindings
  aren't interchangeable. See CONTEXT.md's Keyboard Shortcuts section for the
  full vocabulary (Command, Accelerator, Scope, Collision, etc.) before
  touching this file.

## Subdirectories

- [domain/](./domain/README.md) owns the page tree, `decodePageModel`, and the branded path strings.
- [ipcContracts/](./ipcContracts/README.md) owns the 14 channel maps intersected into `IpcChannels`.
- [shortcuts/](./shortcuts/README.md) owns the command list, `acceleratorFor`, and `acceleratorParts`.
- [tours/](./tours/README.md) owns the tour catalog.

## Gotcha

Don't import from `src/` into anything here — `bridgeApi.ts`'s header comment
calls this out explicitly ("nothing at runtime — or in the type graph —
depends on `src/`"), because `shared/` has to stay loadable from the main
process, which never bundles the renderer. ESLint's `no-restricted-imports`
enforces this for `shared/` and `electron-main/` (#737).
