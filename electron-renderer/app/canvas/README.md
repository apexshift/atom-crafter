# Canvas

This directory owns `PreviewPane.tsx`, `CanvasView.tsx`, and the canvas decisions those views use. The decisions are clicks, outlines, spacing bands, the iframe query, breakpoint view modes, and generation reports.

`useCanvasStore.ts` stays in `electron-renderer/client/canvas`. That module owns the canvas store.

A file here must not import `electron` or `electron-main`. `canvasClick.ts`, `outlineBoxes.ts`, `spacingBands.ts`, `activeBreakpoint.ts`, `canvasQuery.ts`, `generationReport.ts`, `viewingEditing.ts`, and `checkEditable.ts` must not import a feature.

A feature must not import this directory. The style panel imports `electron-renderer/app/styleCanvasHost.ts`. The framework panel imports `electron-renderer/app/frameworkCanvasPreview.ts`.
