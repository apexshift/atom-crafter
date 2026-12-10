# App

This directory owns the editor composer and the panel host. That is `App.tsx`, `main.tsx`, the shell that mounts the rails and docks, the panel body registry, and `loadFeatures.ts`. `scripts/new-feature.mjs` is the only writer of `loadFeatures.ts`. [`canvas/`](./canvas/README.md) owns the preview pane and the canvas decisions. [`shortcuts/`](./shortcuts/README.md) owns the shortcut resolver and the shortcuts dialog. [`welcome/`](./welcome/README.md) owns the screen before a project is open and the wizards that create a project.

A file here may import many directories under `electron-renderer/features`. It does not import `electron` or `electron-main`. A feature must not import `canvas/`, `shortcuts/`, or `welcome/`. The style panel uses `styleCanvasHost.ts`. The framework panel uses `frameworkCanvasPreview.ts`. Features use `shortcutHost.ts` for shortcut matching.
