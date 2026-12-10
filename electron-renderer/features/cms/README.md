# CMS

This directory owns the CMS panel, the JSON collection editor, the content-collection editor, the grouping model, and the two schemas those editors render. The files are `CmsPanel.tsx`, `CmsView.tsx`, `CmsContentSection.tsx`, `CmsWordPressSection.tsx`, `ContentView.tsx`, `cmsPanelModel.ts`, `cms.tsx`, `cmsSchema.ts`, and `contentSchema.ts`.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` composes the canvas covers and loads `cms.tsx`. The WordPress feature does not import this directory. `CmsFieldType` and `labelize` live in `shared/`.
