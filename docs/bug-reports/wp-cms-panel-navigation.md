# Bug Report: WordPress CMS Panel Navigation

**Project:** yoursuperstorage.co.uk.astro  
**Investigated:** 2026-11-04  
**Branch:** feature/wp-headless-connector

---

## Bug 1 — WordPress group row: "Manage" button intercepts row click

**Severity:** Medium  
**File:** `src/panels/CmsPanel.tsx` (lines 366–393)

### What happens

In the CMS panel, the WordPress group row (`div[role="button"]`) contains a "Manage" button placed between the group name and the collection count. When clicking the row, the click can land on the inner "Manage" button, which stops propagation and calls `onOpenDataSources()` — routing to Data Sources instead of expanding the WordPress group.

### Observed

Clicking `uid=68_31` (the outer WordPress row div) navigated to Data Sources. Direct dispatch of a `MouseEvent` to the row's right-side chevron area (away from the "Manage" button) correctly expanded the group to show 9 collections.

### Root cause

```tsx
// CmsPanel.tsx ~line 376
<span className="cms-collection-name">WordPress</span>
<button
  className="ghost row-action"
  title="Manage in Data Sources"
  onClick={(e) => { e.stopPropagation(); onOpenDataSources(); }}  // ← intercepts clicks in this zone
>
  Manage
</button>
<span className="cms-collection-count">9 collections</span>
```

The "Manage" button sits in the horizontal centre of the row, making it a large accidental target for a click anywhere near the label area.

### Fix suggestion

Move the "Manage" button to the far-right edge of the row (after the chevron, or as an icon-only button revealed on hover), so the majority of the row's click area safely reaches the outer `onClick` handler.

---

## Bug 2 — All WordPress collection rows are non-navigable for existing projects

**Severity:** High  
**File:** `electron/wp/wp.ts` (lines 155–163, `addWpImportBlock`)

### What happens

After opening `yoursuperstorage.co.uk.astro`, all 9 WordPress collection rows in the CMS panel show the tooltip **"Sync content types in Data Sources to browse entries"** and clicking any of them redirects to Data Sources rather than opening the collection browser.

### Root cause

`addWpImportBlock` chooses one of two strategies based on whether `content.config.ts` already has a `collections` export:

```ts
const block = hasCollectionsExport(src)
  ? `\n${WP_MARKER_BEGIN}\nimport * as _wp from './wordpress';\nObject.assign(collections, _wp);\n${WP_MARKER_END}\n`
  // ↓ This branch is used for existing projects with no prior collections export:
  : `\n${WP_MARKER_BEGIN}\nexport * from './wordpress';\n${WP_MARKER_END}\n`;
```

The `else` branch writes `export * from './wordpress'`. The content system's introspection (`describe()` in `introspect.mjs`) reads `mod.collections` — a **named `collections` export** — not top-level wildcard re-exports. With `export *`, `mod.collections` is `undefined`, so `ipc.content.collections()` returns `[]` WordPress collections.

As a result, `CmsPanel` takes the fallback path:

```ts
const wpRows: WpRow[] = wpCollections.length > 0   // ← always 0
  ? ... navigable: true ...
  : ... navigable: false ...   // ← always taken
```

Actual `content.config.ts` on disk for this project:

```ts
// @atomcrafter:wp-begin
export * from './wordpress';
// @atomcrafter:wp-end
```

### Fix

Change the `else` branch to also export a `collections` object so `mod.collections` is always defined:

```ts
: `\n${WP_MARKER_BEGIN}\nimport * as _wp from './wordpress';\nexport const collections = _wp;\n${WP_MARKER_END}\n`;
```

This mirrors what `generateWpProjectFiles` (the new-project scaffolder) already produces correctly:

```ts
// contentConfigTs() in wpProjectScaffolder.ts — correct:
`export const collections = {};\n${WP_MARKER_BEGIN}\nimport * as _wp from './wordpress';\nObject.assign(collections, _wp);\n${WP_MARKER_END}\n`
```

**Note:** Existing projects that already have `export * from './wordpress'` in their `content.config.ts` will need `addWpImportBlock` to run again (e.g. via `wp:init` on next project open) to get the corrected block written.

---

## Summary

| # | Symptom | Cause | Affected |
|---|---------|-------|----------|
| 1 | Clicking the WordPress CMS group row opens Data Sources | "Manage" button positioned in middle of row, intercepts click | All projects |
| 2 | All WordPress collections show "navigable: false"; clicking them opens Data Sources | `addWpImportBlock` writes `export *` (no `collections` export), breaking content system introspection | Existing projects without a prior `collections` export |
