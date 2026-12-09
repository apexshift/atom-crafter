# shared/domain/

This directory owns the `Node` union, `PageModel` and `decodePageModel`, and the branded `ProjectRoot`, `HostRoot`, `ProjectPath`, and `Digest` strings. `engine/astro/parsePage.ts`, `engine/markdown/parse.ts`, and `electron-main/parse/pages.ts` import the tree. This directory does not read the disk and does not render a page.

## Files

- `pageNode.ts` defines the `Node` union, `PropValue`, and the readers `childrenOf`, `propsOf`, `nameOf`, and `chunkFileOf`, and `childrenOf` returns null when a parent stores null `children` and undefined for a kind that has none.
- `pageModel.ts` defines `PageModel` and `PageImport`, and `decodePageModel` returns the model when every node kind is in `NODE_KINDS` from `shared/nodeKinds.ts` and the required fields match, without rejecting extra fields.
- `paths.ts` brands `ProjectRoot`, `HostRoot`, `ProjectPath`, and `Digest`, and `parseDigest` and `parseProjectRoot` return a `Result` from `shared/result.ts`.

## How it relates to neighbors

`electron-renderer/page/node.ts` re-exports the node readers, `electron-renderer/repos/pageRepo.ts` runs `decodePageModel` on a `page:read`, and `electron-main/ipcRequests.ts` throws in `parsePageWrite` when a `set-page` model fails that decode. `paths.ts` does not parse `ProjectPath`, so `electron-main/fs/confine.ts` checks that brand itself, and `isHostRoot` calls `isProjectRoot`.
