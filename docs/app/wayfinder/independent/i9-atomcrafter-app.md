# Wayfinder — I9 `atomcrafter.app` Cloud Builder

## Prompt

A free, cloud-native version of AtomCrafter accessible in the browser — no installation, no local daemon. Projects live on the server; deployable to GitHub; downloadable as ZIP. Serves as the acquisition funnel driving users toward the paid Desktop app. Also the operational home of the email delivery infrastructure (Idea I6). Built on the portable Node.js layer from Phase 8.4 and 8.6. Before implementing, discover the portable server layer boundary, the cloud project storage model, and the free tier feature set.

Specifically, answer:

1. **Portable Node.js layer** — From Phase 8.4 and 8.6: find the boundary between Electron-specific code and portable Node.js code in the main process. List the main-process modules that are free of Electron imports (`app`, `BrowserWindow`, `ipcMain`, `shell`, `dialog`). The `atomcrafter.app` server runs this portable layer under a standard Node.js HTTP server instead of Electron. Confirm the portable layer is extractable without a full rewrite.

2. **Cloud project storage** — Projects on `atomcrafter.app` need persistent storage. The project files (`.astro`, CSS, assets) must live somewhere: a database (overkill for files), an S3-compatible object store, or a Git repository per project. Find whether Astro's `output: 'server'` mode and any file management utilities in the codebase suggest a preferred storage approach. Git-per-project (backed by GitHub or Gitea) is the most natural fit given AtomCrafter's existing Git integration.

3. **Build execution in the cloud** — `astro build` must run server-side for each project. Find the `astro build` invocation from Phase 3.3. In the cloud, this runs in the Container (Phase 8.4's Cloudflare Workers + Containers model). Confirm the build process is stateless enough to run in a containerised environment — specifically, find any build steps that assume a persistent local filesystem path.

4. **Git integration** — New projects on `atomcrafter.app` are backed by a Git repository. Find the existing Git IPC layer. The cloud builder must: create a new repo (GitHub API via `gh` or Octokit), commit project files, push on each save. Find whether the app's Git operations are parameterisable by remote URL (not just the local project's configured remote).

5. **ZIP export** — Users can download their project as a ZIP at any time. Find any ZIP generation utility in the codebase (from Phase 3.5 Cloudflare target's ZIP requirement). If none exists, find the Node.js `archiver` or `jszip` package — confirm it is or can be a dependency. The ZIP must contain the full project source (not the build output).

6. **Free tier feature set** — The free tier includes: create/build/deploy to GitHub/download as ZIP, full marketplace access, 500 emails/month. It strips out monetisation panels (licence management, upgrade prompts). Find where monetisation UI is rendered in the Desktop app (the licence management UI from Phase 8.7). The cloud builder must conditionally hide these panels for free tier users — find the feature-flag or role-check pattern.

7. **`atomcrafter.app` hosting infrastructure** — The cloud builder runs on Cloudflare Workers + Containers (from Phase 8.4). Find the Cloudflare Containers config (a `Dockerfile`, a `wrangler.toml` with `[containers]`). If Phase 8.4 is not yet shipped, note this as a hard dependency and find the minimum Dockerfile needed to run the portable Node.js server layer.

8. **Session and auth** — The cloud builder requires user accounts (to associate projects with owners). From Phase 7.5: find any session/auth infrastructure. If none exists, the cloud builder's initial auth model must be defined. Options: GitHub OAuth (natural given the Git integration), email/password, or magic link. Find whether Astro's auth integration (`@astrojs/auth`, Lucia, Auth.js) is already referenced in the site (`atomcrafter.app` is an Astro app per Phase 8.4).

9. **Desktop ↔ cloud parity** — Features must work consistently in both environments. From Phase 8.6: find the IPC → HTTP/WebSocket translation layer. Confirm the cloud builder's feature set is a subset of the Desktop app (no collaboration-only features gated to cloud, since `atomcrafter.app` is the free tier — collaboration requires Phase 7 + Phase 8.4's paid hosted Studio path).

Conclude with a gap summary: portable layer extraction readiness, cloud project storage decision (Git-per-project vs. object store), build execution containerisation constraints, and the Phase 8.4 hard dependency timeline.
