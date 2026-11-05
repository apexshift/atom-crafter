# Wayfinder — I7 Marketplace

## Prompt

A first-party and third-party marketplace for starters, component libraries, snippets, presets, plugins, and connectors. Two surfaces sharing one API: `atomcrafter.com/marketplace` (public, SEO-discoverable) and an in-app panel (browse, filter, one-click install). Free and paid listings with revenue sharing. Tiered curation: manual review at launch, automated gates + Official/Featured badges at scale. Plugins always require manual review. Before implementing, discover the in-app panel infrastructure, the listing data model, and the installation mechanism per listing type.

Specifically, answer:

1. **In-app panel registration** — From 3.1 and 2.1: find the right-rail panel registry. The marketplace panel is a new tab. Confirm the registration mechanism and whether a panel can be lazy-loaded (the marketplace panel fetches data remotely — it should not load until opened for the first time).

2. **Listing data model** — Each listing needs: `id`, `type` (starter | component-library | snippet | preset | plugin | connector), `name`, `description`, `author`, `version`, `price` (free | paid + amount), `badge` (official | featured | null), `installAction`, `previewImages`, `compatibleAstroVersions`. Find whether a listing schema exists anywhere in the codebase (from Phase 8.2 `component-sources.json`). This is the canonical schema the in-app panel and the website both consume.

3. **Remote manifest / API** — The in-app panel fetches listings from a remote API. Find the HTTP client pattern from 3.2. The API endpoint (hosted on `atomcrafter.com` or a CDN) returns a paginated, filterable listing index. Find whether any remote manifest fetch already exists in the app (the auto-updater from `electron-updater` checks a remote manifest — find that pattern).

4. **Install action per listing type** — Each listing type installs differently:
   - **Starter**: creates a new project from the starter package (from I1)
   - **Component library**: adds an entry to `.atom-crafter/component-sources.json` and runs `pnpm add <package>` (from Phase 8.2)
   - **Snippet / preset**: downloads a file to `src/snippets/` or `src/presets/` (from Phase 6.3 / 6.4)
   - **Plugin**: downloads, verifies, and registers a plugin (from Phase 8.1)
   - **Connector**: runs a setup wizard (from Phase 5.2 / 5.6 connection wizard pattern)
   Find the existing install action for each type and confirm the in-app panel can dispatch them.

5. **Search and filter** — The panel needs: keyword search, filter by type, filter by price (free/paid), filter by Official/Featured. Find whether a search/filter UI component exists in the app (the command palette from 1.10 has search; the components palette has categories). Find the most reusable pattern for a filterable list with type chips.

6. **Paid listing checkout** — Paid listings require a purchase flow before install. Find whether any in-app purchase or external checkout flow exists. The purchase link opens `atomcrafter.com/marketplace/<listing>/purchase` in the default browser (`shell.openExternal`). After purchase, a licence key or access token is returned — find the OAuth callback or deep-link mechanism that returns control to the app after the browser purchase.

7. **Version management** — Installed listings may have updates. Find whether the app has any update-check mechanism beyond the app's own auto-updater. The marketplace panel should show an "Update available" badge on installed listings when a newer version exists. Find the installed version tracking — `.atom-crafter/installed-listings.json` or equivalent.

8. **Offline behaviour** — The panel should degrade gracefully when offline. Find the network error handling pattern from 3.2. The panel must: show cached listing data if available (from a last-fetch cache), display an "offline" indicator, and still allow installing already-cached listings.

9. **Submission workflow (back office dependency)** — Third-party authors submit listings via `atomcrafter.com`. The back office (Idea 10) manages the approval queue. Find whether any webhook or notification mechanism exists in the app for when a submission is approved (the app doesn't need this for the in-app panel, but the marketplace website does). Note this as a back office dependency.

Conclude with a gap summary: remote manifest fetch pattern, install action dispatch table, paid listing deep-link return mechanism, and the Phase 8.1 plugin system dependency for plugin listings.
