# AtomCrafter

Visual Builder for Astro.

A Mac & Windows desktop app for editing [Astro](https://astro.build) projects visually.

MIT licensed — fork it, build on it, ship your own version.

## Features

- **Pages** — browse every page in `src/pages`, create new pages (including nested routes like `blog/post-1`), and delete pages.
- **Layouts** — choose which layout from `src/layouts` wraps each page, and edit the layout's props (e.g. `title`).
- **Components** — every component in `src/components` appears in the palette. Drag one into the page structure (or double-click to append), drag to reorder, click ✕ to remove.
- **Props** — the props panel reads each component's `interface Props` / `Astro.props` destructure and generates typed fields (text, number, checkbox). Defaults are shown as placeholders.
- **Prop schema editor** — rename props, change their type, add/remove/reorder options, and have every call site updated automatically across the project.
- **Live preview** — the app runs `astro dev` for the opened project and embeds it. Edits are auto-saved (300 ms debounce), so Astro's hot reload updates the preview as you type.
- **Git & GitHub** — the branch chip in the title bar shows the current branch and dirty state. From its dropdown you can switch branches, create branches, commit, push, or publish a brand-new repo to GitHub (via the `gh` CLI).
- **Tell an AI what's selected** — **⇧⌘C** copies whatever the canvas has selected as the trail of `file:line-range` pointers that leads to it: the page, each component drilled into on the way down, then the node itself. Paste that into Claude Code or any AI chat that can read the project and it knows exactly which markup you mean.
- **Code fallback** — pages with markup too complex for the visual model open in a code editor instead, still with live preview.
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

Pushing the tag triggers `.github/workflows/release.yml`, which:

1. Pre-creates a single draft release on `atom-crafter-releases`
2. Builds a macOS universal DMG and a Windows NSIS installer in parallel
3. Uploads both platforms' assets into that shared draft
4. Publishes the release only once every required asset (`latest-mac.yml`,
   `latest.yml`) is present — ensuring the auto-updater never sees a
   half-complete release

Shipped apps pick up the new version automatically via `electron-updater`.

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
