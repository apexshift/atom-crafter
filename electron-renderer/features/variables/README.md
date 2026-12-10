# Variables

This directory owns the variables panel, the variables sheet, and the manager body. The files are `VariablesPanel.tsx`, `VariablesView.tsx`, and `variables.tsx`.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` loads `variables.tsx` and passes the style-panel swatch, curve editor, and variable field into `VariablesView`.
