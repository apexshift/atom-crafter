# App

This directory owns the list of features the editor loads. `scripts/new-feature.mjs` is the only writer of `loadFeatures.ts`.

A file here may import `electron-renderer/features`. It does not import `electron` or `electron-main`.
