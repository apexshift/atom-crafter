# shared/shortcuts/

This directory owns the command list and the lookup of each command's primary accelerator. `registry.ts` holds the records and `acceleratorFor`. It does not listen for key events, detect the platform, or check collisions. The file says that work belongs in `electron-renderer/shortcuts/`.

## Files

- `registry.ts` exports `Shortcut`, `CATEGORIES`, `SHORTCUTS`, `BY_ID`, `MANAGER_MENU_IDS`, `INSPECTOR_MENU_IDS`, and `acceleratorFor`, which returns `keys[0]` or throws when the id is unknown or `keys` is empty.

## How it relates to neighbors

`electron-main/app/menuTemplate.ts` and `electron-renderer/shortcuts/ShortcutTooltip.tsx` import `acceleratorFor`, `electron-renderer/shortcuts/matcher.ts` imports `SHORTCUTS`, `electron-renderer/shortcuts/validateRegistry.ts` imports `CATEGORIES`, and `shared/ipcContracts.ts` uses `MANAGER_MENU_IDS` and `INSPECTOR_MENU_IDS` on `MenuChannel`. An entry is one command, so `redo` has two bindings and the four canvas widths are four commands.
