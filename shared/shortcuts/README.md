# shared/shortcuts/

This directory owns the command list, the lookup of each command's primary accelerator, and the display parts of an accelerator. `registry.ts` holds the records and `acceleratorFor`. `acceleratorParts.ts` turns an accelerator into ordered glyphs for one platform. It does not listen for key events or check collisions. Matching lives in `electron-renderer/app/shortcuts/matcher.ts`.

## Files

- `registry.ts` exports `Shortcut`, `CATEGORIES`, `SHORTCUTS`, `BY_ID`, `MANAGER_MENU_IDS`, `INSPECTOR_MENU_IDS`, and `acceleratorFor`, which returns `keys[0]` or throws when the id is unknown or `keys` is empty.
- `acceleratorParts.ts` exports `Platform` and `acceleratorParts`. An unknown token throws.

## How it relates to neighbors

`electron-main/app/menuTemplate.ts` and `electron-renderer/primitives/shortcuts/ShortcutTooltip.tsx` import `acceleratorFor`. `electron-renderer/app/shortcuts/matcher.ts` imports `SHORTCUTS`. `electron-renderer/app/shortcuts/validateRegistry.ts` imports `CATEGORIES`. `shared/ipcContracts.ts` uses `MANAGER_MENU_IDS` and `INSPECTOR_MENU_IDS` on `MenuChannel`. An entry is one command, so `redo` has two bindings and the four canvas widths are four commands.
