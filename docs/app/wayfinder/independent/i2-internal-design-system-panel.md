# Wayfinder — I2 Internal Design System Panel

## Prompt

We need a dev-only panel inside AtomCrafter that provides a live, interactive editor for the app's own UI design tokens. It is gated behind a build-time dev flag, writes directly to source token files, reflects changes live via CSS variable hot-reload, and is MCP-addressable via the Phase 4.1 tool surface. Before implementing, discover the app's own token file structure, the build-time gate mechanism, and the CSS variable hot-reload path.

Specifically, answer:

1. **App's own token files** — Find the source CSS or JS/TS files that define the AtomCrafter app's own design tokens (the three-tier token spec: primitive → semantic → component). These are the files that govern the app's UI — not user project tokens. What are the file paths, what format are they in (CSS custom properties, a JS object, a JSON file), and how are they imported into the renderer?

2. **Token categories** — From the token files: what categories of tokens exist today (colour, spacing, typography, radius, shadow, motion)? Map each category to the Framework panel sections that already exist — the internal design system panel reuses the same section components turned inward.

3. **Build-time dev gate** — Find how the app currently conditionally includes dev-only code. Is there a `process.env.NODE_ENV === 'development'` check, a Vite `import.meta.env.DEV` flag, or a custom `ATOM_DEV_MODE` env var? Find the pattern so the panel registration uses the same mechanism and is tree-shaken out of production builds entirely.

4. **CSS variable hot-reload** — When a token value is changed in the panel, the app's UI must update live without a reload. Find whether the renderer already has any mechanism to update CSS custom properties at runtime (e.g. `document.documentElement.style.setProperty('--token-name', value)`). If not, find where the app's root CSS variables are injected into the document — this is where the live update would call `setProperty`.

5. **Write-back to source files** — Changes must persist to the token source files so a `git diff` reflects them. Find the IPC call that writes to a file in the app's own source tree (not a user project file). The main process must resolve the token file path relative to the app's development source root (not `app.getPath('userData')` or the user's project root). Find whether a dev-mode source path is available to the main process.

6. **Panel registration** — From 3.1 and 2.1: find the right-rail panel registry. The internal design system panel registers here behind the dev gate. Confirm the registration API accepts a conditional (e.g. only register if `import.meta.env.DEV`).

7. **MCP tool surface** — From Phase 4.1: find the MCP server's tool registration API. The internal panel must expose at minimum: `get_app_tokens` (returns all token names and current values), `set_app_token` (sets a single token value, triggers live update and write-back). Confirm the MCP server can register new tools without a full restart.

8. **Framework panel reuse** — Find the Framework panel components for colour, typography, spacing, and radius controls. Can they be instantiated pointing at the app's own token data rather than a user project's token data? Find what data source each section reads — if it's a prop or a store selector, swapping the source may be straightforward.

Conclude with a gap summary: token file format and hot-reload path, build-time gate pattern, and write-back source path resolution in dev mode.
