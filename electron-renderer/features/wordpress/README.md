# WordPress

This directory owns the WordPress collection view, the entry detail, the fields tab, the field rules, the mapping state, and the welcome-screen wizard. The files are `WpCollectionView.tsx`, `WpEntryDetail.tsx`, `WpFieldsTab.tsx`, `wpEntryFields.ts`, `useWpFieldMappings.ts`, and `WpWizard.tsx`.

A file here does not import another feature, `electron`, or `electron-main`. There is no manager body. The CMS panel's WordPress group stays in `features/cms`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` renders `WpCollectionView` on the canvas. App passes `WpWizard` into the welcome screen, because that screen already imports the git feature. Field types and key labels come from `shared/`.
