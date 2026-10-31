# AtomCrafter

Visual Builder for Astro.

A Mac & Windows desktop app for editing [Astro](https://astro.build) projects visually.

MIT licensed — fork it, build on it, ship your own version.

See [CHANGELOG.md](CHANGELOG.md) for the full version history.

## Features

### Editing

- **Pages** — browse every page in `src/pages`, create new ones (including nested routes like `blog/post-1`), and delete them.
- **Layouts** — choose which layout from `src/layouts` wraps each page and edit its props.
- **Components** — every component in `src/components` appears in the palette. Drag to insert or reorder, double-click to append, click ✕ to remove. New Component creates a file from scratch; "Convert to component" wraps any selection and renames the new file.
- **Props** — the props panel reads each component's `interface Props` / `Astro.props` destructure and generates typed fields (text, number, checkbox, enum dropdowns, boolean toggles, array lists). Defaults are shown as placeholders.
- **Prop schema editor** — while a component definition is open, a dedicated Prop Schema rail tab lets you rename props (every call site across the project updates automatically), change their type from a curated catalogue, add/remove/reorder literal-union options, and mark props as restricted or advanced.
- **Style panel** — a visual CSS editor driven by the project's own stylesheets and page `<style>` blocks. Edits write back to the source file; CSS custom properties are surfaced as design variables.
- **Code dock** — a workspace for editing a component's frontmatter, CSS, JS, and HTML as live, bound panes. Edits apply immediately and invalidate the affected modules in the preview.
- **Code fallback** — pages with markup too complex for the visual model open in a built-in code editor, still with live preview.
- **Astro Islands & Slots** — the canvas identifies client directive islands (`client:load`, `client:idle`, etc.) and named slots, so the visual structure stays accurate for component-heavy pages.

### Code editor

Switch to a full Monaco-based code editor with **⌘\\**. The same toggle returns you to Visual mode; entering Code mode always opens the current Visual canvas page as the active tab.

- **File tree** — scoped to project content by default, with an "All files" toggle. Create, rename, and delete files and folders from the toolbar. The tree is resizable via a drag handle and scrolls horizontally for deep paths.
- **Tabs and session** — open buffers are remembered between sessions; the file list and active tab are restored on re-entry. **⌘S** saves the active buffer to disk.
- **Astro syntax** — `.astro` files get dedicated frontmatter syntax highlighting. Expand and collapse all regions with the toolbar toggle.
- **Cmd+click navigation** — jump to any imported file by Cmd+clicking its path, including ES imports, CSS `@import`, Sass `@use`, CommonJS `require`, and tsconfig path aliases (`@/…`).
- **Problems panel** — **⌘⇧M** lists all Monaco diagnostics. HTML and `.astro` files are also checked for unclosed or mismatched tags.
- **Apply-on-exit** — leaving Code mode with unsaved changes prompts you to apply or discard them.

### Preview & Responsive

- **Live preview** — the app runs `astro dev` for the opened project and embeds it. Edits are auto-saved (300 ms debounce), so Astro's hot reload updates the preview as you type.
- **Breakpoints** — a breakpoint manager lets you add, rename, reorder, and assign icons to breakpoints. The preview toolbar has W/H/% numeric fields, a width-lock toggle, and auto-fit zoom for over-wide frames. Style-panel fields show a responsive indicator when a breakpoint owns a value.
- **Patch-based preview updates** — most edits diff and patch the live DOM in place rather than reloading the iframe, preserving scroll position, open dropdowns, and running animations.

### Content & Assets

- **CMS panel** — browse, create, and delete entries in JSON collections, with reference tracking to keep bindings pointed at the right entries.
- **Assets panel** — browse and manage media under both `public/` and `src/assets`. Assets can be deleted (moved to trash with confirmation) from their tile.
- **Variables panel** — reads CSS custom properties directly from the project's existing stylesheets and exposes them as editable design tokens.
- **Framework panel** — a project-wide design system editor with Colours, Typography, and Spacing tabs. Generates CSS from a schema, with colour ramps, typography scales, and copy-variable affordances.
- **Integrations panel** — browse and manage Astro integrations configured in `astro.config.mjs`.
- **Site Map panel** — a top-level view of every page and route in the project.

### Git & Collaboration

- **Git & GitHub** — the branch chip shows the current branch and dirty state. Switch or create branches, commit, push, or publish a brand-new repo to GitHub (via the `gh` CLI) from the same dropdown.
- **Merge conflict resolution** — a modal for resolving conflicts when switching branches with uncommitted changes, instead of failing silently.
- **Tell an AI what's selected** — **⇧⌘C** copies the canvas selection as a trail of `file:line-range` pointers. Paste into Claude Code or any AI chat that can read the project and it knows exactly which markup you mean.

### Shell

- **Terminal** — an embedded terminal (**⌘J**) powered by node-pty and xterm, so you can run Astro CLI commands, install packages, or run scripts without leaving the app.
- **Command Palette** — **⌘K** opens a searchable list of every registered command.
- **Keyboard shortcuts** — every bound command is listed in a Shortcuts panel and the Help menu, with accelerator chips and scope labels.
- **New project** — "New Project…" scaffolds a minimal Astro starter (layout + 5 components + home page) and runs `npm install` for you.

## Requirements

- [Node.js](https://nodejs.org) 20+
- [pnpm](https://pnpm.io) (`npm install -g pnpm`)
- `git` for version control features
- [GitHub CLI](https://cli.github.com) (`gh`), authenticated via `gh auth login`, for "Publish to GitHub"

## Running in development

```bash
pnpm install
pnpm dev
```

`pnpm dev` starts Vite (renderer hot reload) and launches Electron against it.

To run against a production build of the UI:

```bash
pnpm start
```

## Packaging installers

If you're building for yourself or from a fork, use the unsigned build — it
needs no Apple Developer account and no certificates:

```bash
pnpm dist:mac:unsigned   # .dmg + .zip, no signing (build on macOS)
pnpm dist:win            # NSIS installer (build on Windows)
```

Output lands in `release/`. macOS will warn the first time you open an
unsigned build; right-click the app and choose Open to get past Gatekeeper.

The signed variant is for maintainers with the release certificates:

```bash
pnpm dist:mac   # requires a Developer ID cert + notarization credentials
```

## Releases

### Publishing a new version

One command handles the version bump, commit, tag, and push:

```bash
pnpm release patch   # 0.1.24 → 0.1.25  (bug fixes)
pnpm release minor   # 0.1.24 → 0.2.0   (new features, backwards-compatible)
pnpm release major   # 0.1.24 → 1.0.0   (breaking changes)
pnpm release 0.2.1   # explicit version
```

The script guards against common mistakes before touching anything — it
will refuse to run if you're not on `main`, the working tree is dirty, or
local `main` is behind `origin/main`. If the push fails for any reason,
the local commit and tag are rolled back automatically.

Before releasing, fill in the `[Unreleased]` section of `CHANGELOG.md` with
what changed. The release script promotes that section to the new version
heading automatically as part of the release commit.

Pushing the tag triggers `.github/workflows/release.yml`, which:

1. Pre-creates a single draft release on `atom-crafter-releases`
2. Builds a macOS universal DMG and a Windows NSIS installer in parallel
3. Uploads both platforms' assets into that shared draft
4. Publishes the release only once every required asset (`latest-mac.yml`,
   `latest.yml`) is present — ensuring the auto-updater never sees a
   half-complete release

Shipped apps pick up the new version automatically via `electron-updater`.
The `atom-crafter-releases` feed repo must remain **public**: the updater
checks GitHub without a token, and a private feed returns `HttpError: 404`
from **Check for Updates…**.

macOS auto-update also requires a **Developer ID–signed** app (Squirrel.Mac).
Unsigned builds (`pnpm dist:mac:unsigned`, or CI without `MAC_CSC_*` secrets)
cannot use the built-in updater; **Check for Updates…** explains that and
offers the latest GitHub release page instead.

### Mac signing

The macOS build automatically uses signed + notarized builds when the
`MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, and Apple notarization secrets are
present in GitHub Actions. Without them it falls back to an unsigned DMG —
users see a one-time Gatekeeper prompt (right-click → Open) on first
launch.

To enable signing, add these secrets to the repository:

| Secret | What it contains |
|---|---|
| `MAC_CSC_LINK` | Base64-encoded Developer ID `.p12` certificate |
| `MAC_CSC_KEY_PASSWORD` | Password for that `.p12` |
| `APPLE_ID` | Apple ID email |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password from appleid.apple.com |
| `APPLE_TEAM_ID` | 10-character Apple Developer Team ID |

### Required secrets

| Secret | Purpose |
|---|---|
| `GH_TOKEN` | Uploads release assets to `atom-crafter-releases` |
| `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD` | Windows code signing (optional) |

Signing and notarization credentials are never stored in this repository.
GitHub does not expose them to workflows triggered from forks — so a fork
can build and run everything here, but cannot produce a build signed with
the official identity. That's intended.

If you fork this and publish your own builds, change `build.appId` and
`build.publish` in `package.json` to your own identifiers so your releases
don't collide with the official update feed.

## Contributing

Issues and pull requests are welcome. A few notes:

- `pnpm dev` is all you need for day-to-day work — no credentials required.
- Please don't add workflows that use `pull_request_target`, or any workflow
  that exposes secrets to code from a fork.
- Report security issues privately to the maintainer rather than opening a
  public issue.

## How editing works

Pages are parsed into a simple model: optional layout wrapper + a flat list of
self-closing component instances with props. The editor writes that model back
as clean `.astro` source. Pages containing arbitrary HTML, expressions, or
nested children fall back to the built-in code editor — nothing is ever
rewritten destructively.
