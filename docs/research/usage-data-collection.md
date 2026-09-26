# Usage data collection: widget importer counts for the catalogue

Research for [#357](https://github.com/apexshift/atom-crafter/issues/357). Findings only; no decisions. Repo claims cite files at the time of writing.

## Context

The catalogue page (`catalogue.html` / `src/catalogue/`) uses `import.meta.glob('../**/*.examples.tsx', { eager: true })` in `src/catalogue/entries.ts` to discover all widget entries at build time. The open question is how to enrich each catalogue entry with the list of source files that import the widget, so the catalogue can display "imported by N files".

The result must be available to the catalogue browser page as JSON and collected at dev time, not in production builds.

---

## Approach 1 — Vite plugin using `configureServer` / `moduleGraph`

A plugin with `apply: 'serve'` and a `configureServer` hook can query `server.moduleGraph` and register a custom middleware endpoint (e.g. `GET /__widget-usage`).

### How it would work

```js
// vite.config.mjs (dev-only plugin)
const widgetUsagePlugin = {
  name: 'widget-usage',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__widget-usage', (_req, res) => {
      const usage = {};
      for (const [url, mod] of server.moduleGraph.urlToModuleMap) {
        for (const importer of mod.importers) {
          // url is the widget file; importer.url is the file that imports it
        }
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(usage));
    });
  },
};
```

The catalogue page fetches `/__widget-usage` on load or on widget selection and renders the list.

### Accuracy caveat — critical limitation

Vite's `moduleGraph` is populated **lazily**: a module node exists only once Vite has resolved and transformed that module during the current dev-server session. Modules that have never been requested (because no browser tab has loaded them yet) are absent from the graph entirely. Because the catalogue page uses `import.meta.glob` with `{ eager: true }`, all `*.examples.tsx` files _are_ loaded when the catalogue tab opens — but the widget files they reference only enter the graph if something has previously caused Vite to resolve them.

In practice, if the app tab (`index.html`) has been opened in the same session, most `src/ui/` widgets will already be in the graph. But on a cold start with only the catalogue tab open, only the modules the catalogue itself transitively imports will be present. Any widget not yet visited is invisible to the graph, so the importer count would be zero — silently wrong rather than loudly absent.

Vite 8 does not expose a way to pre-populate the module graph without making actual HTTP requests for every module. There is no "scan all importers across the whole project" API.

### Integration complexity

Low: one plugin object, ~30 lines, added to `vite.config.mjs` alongside `catalogueUrlPlugin`. The existing `catalogueUrlPlugin` already demonstrates `apply: 'serve'` + `configureServer` in this repo.

### Latency at dev-server start

Zero added latency: the plugin only registers a middleware; no scanning happens at startup.

### Summary

| | |
|---|---|
| Feasibility | High |
| Integration complexity | Low |
| Accuracy | **Partial** — only modules Vite has already resolved appear; cold-start gives wrong zeroes |
| Latency at startup | None |

---

## Approach 2 — Static AST/import walk script (ratchet pattern)

A Node.js script in `scripts/` walks every `.ts` / `.tsx` file under `src/`, parses `import` declarations with a regex or lightweight AST walk (similar to `scripts/ts-nocheck-ratchet.mjs`), and writes a JSON file (e.g. `src/catalogue/widget-usage.json`) that maps each widget path to its importers.

### How it would work

The script mirrors the ratchet's `walk()` + `readFileSync` pattern:

```js
// scripts/widget-usage.mjs
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// For each .ts/.tsx file, collect its static import specifiers.
// Build an inverted index: widgetPath → [importerPath, ...]
// Write to src/catalogue/widget-usage.json
```

The script is run once at dev-server start (e.g. via a `configureServer` hook that `execFileSync`s it, or by prepending it to the `dev` npm script). The catalogue page `fetch('/src/catalogue/widget-usage.json')` — or better, imports it as a static JSON module, since Vite serves files under `src/` in dev.

### Accuracy

Static import analysis is **complete and unconditional**: it does not depend on which modules Vite has resolved. Every `import Foo from '../ui/Foo'` in any `.tsx` file is counted, including files the user has never opened in a browser. Dynamic `import()` calls (used in Vite's own HMR machinery and in a few panels) would need a separate regex pass, but widget imports within `src/` are all static.

The ratchet script uses a plain regex (`/^\s*(\/\/|\/\*)\s*@ts-nocheck\b/`) rather than a full AST parser, which is fast and avoids a `ts-morph` / `@babel/parser` dependency. The same approach works here: a regex for `import ... from '...'` lines is sufficient for production code that follows consistent formatting.

### Integration complexity

Medium: a new `scripts/widget-usage.mjs` (~60–80 lines following the ratchet pattern) plus a small change to the dev startup (either the `dev` npm script or a Vite plugin `configureServer` that spawns the script once). The JSON output needs to be served at a URL the catalogue page can fetch — the simplest path is to write it to a file in `src/catalogue/` and import it as `import usage from './widget-usage.json'` (Vite serves JSON as a module in dev), or to write it to `public/` so it is served at a stable URL without going through module resolution.

Because the file is generated, it should be `.gitignore`d (or treated as a build artifact) to avoid noise in diffs. The ratchet baseline `ts-nocheck-ratchet.baseline.json` is committed because it is manually maintained; a generated usage JSON would not be.

### Latency at dev-server start

A walk of ~200–300 `.tsx` files using `readFileSync` and a regex takes roughly 100–300 ms on a warm filesystem. This is a one-time cost; no re-run is needed until the user explicitly refreshes the catalogue.

### Summary

| | |
|---|---|
| Feasibility | High |
| Integration complexity | Medium |
| Accuracy | **Complete** — all static imports across the whole `src/` tree, regardless of session state |
| Latency at startup | ~100–300 ms once, acceptable for a dev tool |

---

## Approach 3 — On-demand analysis triggered when a catalogue entry is selected

Rather than collecting usage data at startup, the catalogue page sends a fetch to a custom dev-server endpoint (registered with `configureServer`) each time the user selects a widget. The endpoint performs a scan of `src/` for that specific widget's importers on demand.

### How it would work

```
GET /__widget-importers?widget=src/ui/Button.tsx
→ { "importers": ["src/panels/InsertPanel.tsx", ...] }
```

The scan can be either a Vite module graph query (fast, same accuracy limits as Approach 1) or a fresh filesystem scan (slower per request, accurate).

### Feasibility

Feasible, but it combines the downsides of both prior approaches without adding meaningful benefits:

- If backed by `moduleGraph`: same accuracy gap as Approach 1 (only resolved modules appear).
- If backed by a fresh filesystem scan per selection: accurate, but adds latency to every navigation event in the catalogue. A scan of 200+ files per click adds 50–150 ms of noticeable UI delay.
- The endpoint still needs `configureServer`, so the Vite plugin boilerplate is needed either way.
- The on-demand model also means the catalogue nav sidebar cannot show importer counts in the widget list — counts are only available after clicking into a widget.

### Summary

| | |
|---|---|
| Feasibility | High |
| Integration complexity | Medium–High (per-request scan or graph query + endpoint) |
| Accuracy | Partial (graph-backed) or Full-but-slow (filesystem-backed) |
| Latency | Added per navigation action |

---

## Recommendation: Approach 2 (static AST walk script)

**Use a startup script following the `ts-nocheck-ratchet.mjs` pattern.**

Reasons:

1. **Accuracy is unconditional.** The module graph approach silently returns wrong zeroes for modules Vite has not yet resolved; the static walk always sees the full picture. For a dev tool whose purpose is to surface coupling information, silent inaccuracy is worse than a 200 ms startup pause.

2. **The pattern already exists in this repo.** `scripts/ts-nocheck-ratchet.mjs` demonstrates exactly this shape: `walk()` + `readFileSync` + regex, invoked from a script. The new script is ~60–80 lines with no new dependencies beyond what the ratchet already uses (`node:fs`, `node:path`).

3. **Latency is acceptable.** ~200 ms at dev-server start is imperceptible for a catalogue that is opened infrequently. On-demand per-click latency (Approach 3) is more disruptive to the user's flow.

4. **Vite integration is minimal.** The script can be triggered by a `configureServer` hook (a few lines added to the existing `catalogueUrlPlugin`, or a new sibling plugin) that runs `node scripts/widget-usage.mjs` once when the dev server starts and optionally re-runs it via a `handleHotUpdate` hook when any `.tsx` file changes.

5. **Output is a simple JSON file**, importable directly by `src/catalogue/entries.ts` or `Catalogue.tsx` as a static module (`import usage from './widget-usage.json'`). No client-side fetch, no async waterfall, no new endpoint.

### Suggested shape

```
scripts/widget-usage.mjs          ← the scanner, follows ratchet pattern
src/catalogue/widget-usage.json   ← generated output, gitignored
src/catalogue/entries.ts          ← augments CatalogueEntry with usage data from the JSON
vite.config.mjs                   ← catalogueUrlPlugin gains a configureServer call to run the script
```

### Trade-offs to note

- The JSON file must be regenerated whenever source files change. If a developer has the dev server running and edits imports, the count will be stale until the next HMR cycle triggers a re-run. This is tolerable for a "how is this widget used?" reference view; it is not a live dependency tracer.
- Dynamic `import()` calls are not captured by a static regex walk. In this codebase, widget-level dynamic imports within `src/ui/` are not observed (all `entries.ts` usage is via the eager glob), so this is not a material gap.
- The generated file should be added to `.gitignore` to avoid spurious commit noise. A CI step that wants the data would need to run the script before reading it.
