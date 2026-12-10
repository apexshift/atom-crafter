# Shortcuts

This directory owns the editor shortcut resolver and the shortcuts dialog. `matcher.ts` decides which command a keypress runs. `ShortcutsPanel.tsx` lists the commands. The command records stay in `shared/shortcuts/registry.ts`.

A file here may import `electron-renderer/client`, `electron-renderer/primitives`, `electron-renderer/platform`, `electron-renderer/drag`, and `shared`. It must not import `electron`, `electron-main`, or a directory under `electron-renderer/features`.

A feature must not import this directory. A feature imports `electron-renderer/app/shortcutHost.ts` for `matchEvent`, `isInTextField`, and `register`.

`ShortcutTooltip.tsx` and `KeycapChip.tsx` live in `electron-renderer/primitives/shortcuts`. `tooltipTimings.ts` lives next to `Tooltip.tsx`. `acceleratorParts.ts` lives in `shared/shortcuts`.
