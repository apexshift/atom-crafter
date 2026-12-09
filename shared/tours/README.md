# shared/tours/

This directory owns the tour catalog. `tours.ts` exports `TOUR_SCHEMA_VERSION`, the `Tour` and `TourStep` types, the `TOURS` list, and `BY_ID`. It does not draw the coach card, query the document, or record finished tours. That work lives under `src/tours/`.

## Files

- `tours.ts` declares six tours and gives steps only to `gettingStarted`, so `stylingAndDesignTokens`, `codeAndCustomisation`, `contentAndCms`, `assetsAndMedia`, and `gitAndVersionControl` ship with an empty `steps` array.

## How it relates to neighbors

`src/tours/useTourStore.ts`, `src/tours/tourEngine.ts`, and `src/features/tours/ToursPanel.tsx` import the catalog, and `src/ui/CoachMark.tsx` imports `TourStep`. `src/tours/useTourSync.ts` looks a step's `shortcutId` up in `shared/shortcuts/registry.ts` before it synthesizes a key event, and it skips `insert` and any id the registry does not have.
