# test/shell/

Tests for the title bar, preview start, session derivations, and app mount. Most production code lives in [electron-renderer/shell](../../electron-renderer/shell). The child directory [fixtures](fixtures) holds a licence file for the notice check. This folder does not own page-tree mutations.

## What these tests lock

- `address-field.test.tsx` checks the address field in [electron-renderer/shell/Titlebar.tsx](../../electron-renderer/shell/Titlebar.tsx) and [electron-renderer/shell/EditorTitlebar.tsx](../../electron-renderer/shell/EditorTitlebar.tsx). It holds status, reload, the address, preview, and open-in-browser. IDE mode has no address field. Code and Terminal are not dock buttons in the title bar.
- `app-renders.test.ts` mounts [electron-renderer/App.tsx](../../electron-renderer/App.tsx) with no project open and fails if render throws. It also checks that `src/` does not call `confirm` or `alert`.
- `bottom-dock-height.test.ts` checks `readDockHeight`, `writeDockHeight`, and `clampDockHeight` against an in-memory store. A missing or corrupt value falls back to the default. Write stores the clamped height.
- `close-project.test.ts` mounts `App` and fires the menu. With nothing open, close does nothing. Close of an open project tells the host to drop it and open nothing next. Switch names the next project and does not open it in the window that is leaving. A cancelled picker leaves the project alone.
- `devServer.test.ts` checks `startPreview`, `diagnoseDev`, `subscribeDevEvents`, and `attachPreviewRecovery` with injected workspace functions. A start failure is logged. Recovery does not watch when there is no preview URL.
- `goToUrl.test.ts` checks `goToUrl`. A typed path or a preview URL selects the matching page. Query and hash are stripped. No match raises a toast.
- `home-button.test.tsx` checks the title-bar home button. It flushes unsaved work and closes the project. It stays in IDE mode and is absent on the welcome screen.
- `mode-toggle.test.tsx` checks `ModeToggle` in the title bar. It shows Visual and Code and sits in the trailing cluster beside the git chip.
- `product-identity-residue.test.ts` walks `src/`, `electron-main/`, [CONTEXT.md](../../CONTEXT.md), and [GLOSSARY.md](../../GLOSSARY.md). It fails on Webflow, Stacki, or Moden wording. A legacy `moden.` preference key is allowed, as is a comment about that key that does not also name Webflow or Stacki.
- `session-view.test.ts` checks [electron-renderer/shell/sessionTreeView.ts](../../electron-renderer/shell/sessionTreeView.ts) and [electron-renderer/shell/sessionInspectorView.ts](../../electron-renderer/shell/sessionInspectorView.ts). It covers tree lookup, breadcrumbs, canvas reports, selection keys, inspector schema, slots, binding scope, the tag picker, and `routeToPath`.
- `stacki-mit-notice.test.ts` checks [scripts/check-stacki-notice.mjs](../../scripts/check-stacki-notice.mjs). The working tree has no notice problems. The proprietary licence in [fixtures](fixtures) fails that check.
- `useWorkspaceStore.test.ts` checks dev server status and the log, CMS open and close, code dock versus terminal, preview, and dock height, plus `setView` and `toggleView` on [electron-renderer/client/workspace/useWorkspaceStore.ts](../../electron-renderer/client/workspace/useWorkspaceStore.ts).

## How it relates to neighbors

`App` is the compositor these mount tests render. A narrower `toggleView` case lives in [test/workspace](../workspace). The licence bytes live in [fixtures](fixtures).
