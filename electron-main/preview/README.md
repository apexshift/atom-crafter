# electron-main/preview/

This directory runs the canvas Astro process, a preview of an old commit, the project terminal, and the start-screen photograph. `electron-main/git` runs the git commands and calls `previewWorktree.ts` to place the checkout. The temporary server for a recent-project photograph stays in `electron-main/app/main.ts`. `dev:start` returns the start already in flight instead of spawning a second process.

## Files

- `dev.ts` starts and stops the canvas server, probes a URL, diagnoses Node and Astro, and serves `preview:atCommit`, `preview:stop`, and `project:injectedRoutes`.
- `devRequests.ts` parses those dev and preview payloads.
- `devProbe.ts` fetches a URL, reports whether the status is successful, and discards the body.
- `netProbe.ts` finds a free localhost port and checks whether a URL's port accepts a connection.
- `run.ts` reads a login shell `PATH` and runs a command with that `PATH`.
- `terminal.ts` starts a node-pty login shell only when the working directory is inside the open project, and stores a pasted image in the system temp directory.
- `terminalRequests.ts` parses terminal start, resize, close, and clipboard-image payloads.
- `thumbs.ts` renders a URL in a hidden 1440 by 900 window, resizes the capture to 720 pixels wide, and stores the PNG under the app user-data directory.
- `previewWorktree.ts` keeps one git worktree at `.atomcrafter/preview` and hides `.atomcrafter/` in `.git/info/exclude`.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerDev`, `registerTerminal`, and `thumbs.capture`. `dev.ts` calls `install` from `electron-main/project/project.ts` when the Astro binary is missing, and it reads injected routes from `electron-main/project/injectedRoutes.ts`. `trailingSlash` trusts `node_modules/.atom/resolved.json` only while this app's own server is running for the open project.
