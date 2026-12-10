# Element schemas

This directory owns the attribute schemas for built-in HTML tags and the content-model sets `HTML_TAGS`, `VOID_TAGS`, `PHRASING_TAGS`, and `GLOBAL_ATTRS`. `canContainTag` decides whether one tag may contain another.

A file here does not import `electron-renderer/`, `electron-main/`, `react`, `react-dom`, or a `node:` module.

CMS forms live in `electron-renderer/features/cms`. Component prop parsing lives in `engine/astro/propSchema.ts`.
