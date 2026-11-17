# Atom Crafter

Visual Builder for Astro.

A Mac & Windows desktop app for editing [Astro](https://astro.build) projects visually. Every edit writes ordinary, commit-ready `.astro`, CSS, and content files in the project you opened — no builder runtime ships with the site.

Proprietary software © 2026 Apex Shift Ltd and Aaron Smyth. See [LICENSE](LICENSE).

Current release: **0.3.4**. See [CHANGELOG.md](CHANGELOG.md) for the full version history. Work on `main` after that release includes Interaction, column guides, pseudo layers, and multi-select.

## Features

### Editing

- **Pages** — browse every page in `src/pages`, create new ones (including nested routes like `blog/post-1`), and delete them. Dynamic routes resolve real paths for preview; routes injected by Astro integrations appear in the Pages list.
- **Layouts** — choose which layout from `src/layouts` wraps each page and edit its props.
- **Components** — every component in `src/components` appears in the palette. Drag to insert or reorder, double-click to append, click ✕ to remove. New Component creates a file from scratch; "Convert to component" wraps any selection and renames the new file. Insert respects the current selection (including into a layout wrapper).
- **Inline text** — double-click a heading, paragraph, span, link, button, list item, or label on the canvas to edit its text in place. Enter (or clicking elsewhere) saves to source; Escape cancels. Shift+Enter inserts a line break (`<br />`). Text that contains a `{dynamic expression}` stays source-only.
- **Props** — the props panel reads each component's `interface Props` / `Astro.props` destructure and generates typed fields (text, number, checkbox, enum dropdowns, boolean toggles, array lists). Defaults are shown as placeholders.
- **Prop schema editor** — while a component definition is open, a dedicated Prop Schema rail tab lets you rename props (every call site across the project updates automatically), change their type from a curated catalogue, add/remove/reorder literal-union options, and mark props as restricted or advanced.
- **Style panel** — a visual CSS editor driven by the project's own stylesheets and page `<style>` blocks. Edits write back to the source file; CSS custom properties are surfaced as design variables. Spacing, sizing, and inset sides can be read and edited from CSS shorthands. A stylesheet change also refreshes `<style>` blocks in other Astro files. A class that exists only as an expression is labelled unknown until the preview reports it.
- **Style signals** — property rows show provenance (local vs inherited) and magenta Responsive dots when a breakpoint owns a value. A Style Signals drop-down in the title header explains the legend in plain language.
- **Code dock** — edit the open page's source in a staged dock editor with an explicit Apply (and undo/redo that patches the canvas in place). The dock keeps current after canvas edits and warns if the page moved under you. Switching pages or entering the code editor with unapplied dock text asks you to apply, discard, or stay.
- **Code fallback** — pages with markup too complex for the visual model open in a built-in code editor, still with live preview.
- **Astro Islands & Slots** — the canvas identifies client directive islands (`client:load`, `client:idle`, etc.) and named slots, so the visual structure stays accurate for component-heavy pages.
- **Undo / Redo** — title-bar Undo and Redo, Command Palette / keyboard bindings, and an Undo history list that names each recorded edit (with the element named the way the Navigator does).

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
- **Breakpoints** — a breakpoint manager lets you add, rename, reorder, pause, and assign icons to breakpoints. The preview toolbar has W/H/% numeric fields, a width-lock toggle, and auto-fit zoom for over-wide frames.
- **Viewing · Editing** — the toolbar shows which breakpoint you are viewing and which one receives style writes; paused breakpoints stay honest in the strip and cannot be edited into by accident.
- **All breakpoints** — an All mode lays out every breakpoint side by side on a pannable canvas.
- **Interaction** — a toolbar control lets the previewed page take the pointer the way a visitor would. Selection and hover hide while it is on. Escape turns it off. All turns it off.
- **Column guides** — a Guides control draws a column grid in the preview. Count can follow `--site-columns`. Gutter, colour, and opacity are project settings in `.atomcrafter/column-guides.json`.
- **Pseudo layers** — generated `::before` and `::after` boxes appear as Navigator rows. Selecting one scopes the Style panel to that box.
- **Multi-select** — Shift+click adds or removes an element. The Navigator highlights every selected row, and the canvas outlines each one. With more than one element, the Style panel shows Multi-select mode: add a class, or hide and show, for the whole selection in one undo step. Delete does the same. Escape clears the selection when it is not already leaving a component, preview, or code fullscreen.
- **Responsive indicators** — magenta dots mark breakpoint chips and style-panel property rows when a breakpoint owns a value that differs from the cascade you are looking at.
- **Patch-based preview updates** — most edits diff and patch the live DOM in place rather than reloading the iframe, preserving scroll position, open dropdowns, and running animations.

### Content & Assets

- **CMS panel** — browse, create, and delete entries in Astro content collections (including glob JSON collections), with schema-driven fields from `content.config.ts` and reference tracking to keep bindings pointed at the right entries.
- **WordPress headless** — connect a public WordPress REST API as a content source: setup wizard, CPT discovery, soft-disconnect/re-enable, field inference (including ACF namespaces), Fields-tab mapping, and Zod schema generation for the Astro loader. At most one WP source per project in v1.
- **Data Sources panel** — manage connected sources (add, edit, remove, refresh CPT list, browse entries) from Project Settings.
- **Assets panel** — browse and manage media under both `public/` and `src/assets`. Assets can be deleted (moved to trash with confirmation) from their tile.
- **Variables panel** — reads CSS custom properties directly from the project's existing stylesheets and exposes them as editable design tokens.
- **Design System panel** — a project-wide design system editor with Colours, Typography, and Spacing tabs. It appears only for a project created from the Atom Design System starter. Generates CSS from a schema, with colour ramps, typography scales, and copy-variable affordances.

### Git & Collaboration

- **Git & GitHub** — the branch chip shows the current branch and dirty state. Switch or create branches, commit, push, or publish a brand-new repo to GitHub (via the `gh` CLI) from the same dropdown.
- **Merge conflict resolution** — a modal for resolving conflicts when switching branches with uncommitted changes, instead of failing silently.
- **Tell an AI what's selected** — **⇧⌘C** copies the canvas selection as a trail of `file:line-range` pointers. Paste into Claude Code or any AI chat that can read the project and it knows exactly which markup you mean.

### Shell

- **Terminal** — an embedded terminal (**⌘J**) powered by node-pty and xterm, so you can run Astro CLI commands, install packages, or run scripts without leaving the app.
- **Command Palette** — **⌘K** opens a searchable list of every registered command.
- **Keyboard shortcuts** — every bound command is listed in a Shortcuts panel (**⌘/**) and the Help menu, with accelerator chips and scope labels.
- **Tours** — coach-mark walkthroughs from the Tours menu; Getting Started auto-opens on first launch.
- **New project** — the welcome Start split creates an Atom Design System project, or a Lumos, WordPress Headless, or empty Astro site, and installs dependencies for you. Open from GitHub clones a repository through the GitHub CLI.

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

For local or unsigned builds (no Apple Developer account required):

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
pnpm release patch   # 0.3.4 → 0.3.5  (bug fixes)
pnpm release minor   # 0.3.4 → 0.4.0   (new features, backwards-compatible)
pnpm release major   # 0.3.4 → 1.0.0   (breaking changes)
pnpm release 0.3.5   # explicit version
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
GitHub does not expose them to workflows triggered from outside the
trusted maintainers path — so only the official release identity can produce
signed builds. That's intended.

If you publish alternate builds from this codebase, change `build.appId` and
`build.publish` in `package.json` to your own identifiers so those releases
don't collide with the official update feed.

## Contributing

This is private, proprietary software. Internal contributors:

- `pnpm dev` is all you need for day-to-day work — no credentials required.
- Please don't add workflows that use `pull_request_target`, or any workflow
  that exposes secrets to untrusted code.
- Report security issues privately to the maintainer rather than opening a
  public issue.

## How editing works

The visual canvas maps Astro markup into a typed node model (components, HTML
elements, text, expressions, slots, and islands). Simple pages round-trip as
clean `.astro` source; richer trees stay editable where the model understands
them. Inline text and style writes go straight back to the project files.
Markup the visual model cannot own opens in the code editor or code dock —
nothing is rewritten destructively just to fit the canvas.
