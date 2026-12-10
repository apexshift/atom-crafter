# Design system

This directory owns the design-system panel, its tabs, and the manager body. The files are `FrameworkPanel.tsx`, `FrameworkColorsTab.tsx`, `FrameworkTypographyTab.tsx`, `FrameworkSpacingTab.tsx`, `FrameworkPreferencesTab.tsx`, `FrameworkScaleEditor.tsx`, and `framework.tsx`.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` loads `framework.tsx` and passes the style-panel color swatch into `FrameworkPanel`.
