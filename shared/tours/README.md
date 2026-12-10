# shared/tours/

This directory owns the tour catalog. `tours.ts` exports `TOUR_SCHEMA_VERSION`, the `Tour` and `TourStep` types, the `TOURS` list, and `BY_ID`. It does not draw the coach card, query the document, or record finished tours. That work lives in `electron-renderer/features/tours/` and `electron-renderer/client/tours/`.

## Files

- `tours.ts` declares six tours and gives steps only to `gettingStarted`, so `stylingAndDesignTokens`, `codeAndCustomisation`, `contentAndCms`, `assetsAndMedia`, and `gitAndVersionControl` ship with an empty `steps` array.

## How it relates to neighbors

`electron-renderer/client/tours/useTourStore.ts`, `electron-renderer/features/tours/tourEngine.ts`, and `electron-renderer/features/tours/ToursPanel.tsx` import the catalog, and `electron-renderer/primitives/ui/CoachMark.tsx` imports `TourStep`. `electron-renderer/features/tours/useTourSync.ts` looks a step's `shortcutId` up in `shared/shortcuts/registry.ts` before it synthesizes a key event, and it skips `insert` and any id the registry does not have.
