# Data sources

This directory owns the data-sources panel, the add-source flow, the content-type manager, the URL check, and the manager body. The panel also shows the Upgrade styles to cascade layers… button, which calls `openLayerUpgrade` from the panel context. The files are `DataSourcesPanel.tsx`, `DataSourceSetup.tsx`, `DataSourceTypeManager.tsx`, `dataSourcesModel.ts`, and `data-sources.tsx`.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` loads `data-sources.tsx`.
