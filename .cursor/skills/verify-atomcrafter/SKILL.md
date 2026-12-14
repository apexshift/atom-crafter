---
name: verify-atomcrafter
description: Drive the Atom Crafter Electron editor and prove a user-visible change. Use when a task changes the welcome screen, the editor chrome, the canvas, or a panel, and the proof has to be a real window rather than a unit test.
---

# Verify Atom Crafter

Atom Crafter is an Electron desktop app. The primary surface is that window. The Astro site inside the preview iframe is a second document and is not the app under test.

The control CLI is `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs`. Run it from the repo root. Paths passed to `--path` are resolved from this skill directory, so `artifacts/start-menu/menu.png` lands at `.cursor/skills/verify-atomcrafter/artifacts/start-menu/menu.png`.

This run owns one window. It uses Vite at `http://localhost:5174` and the Chrome debug port `9223`, with a private `--user-data-dir`. Port 5173 and port 9222 are left for the developer's `pnpm dev` and `pnpm dev:inspect`. The control CLI will not attach to those. Two verification windows are refused, because the app keeps one project root per process and the default user-data directory is shared.

## Launch

From the repo root:

```bash
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs launch
```

`launch` refuses, exit code 2, when port 5174 or 9223 is already open, or when a verification session is already recorded and alive. It does not attach to that process, and it does not take over a window on 5173 or 9222.

On a free machine it starts Vite from this repo's `vite` package on port 5174, then `node scripts/dev-electron.mjs` with `VITE_DEV_SERVER_URL=http://localhost:5174`, `--remote-debugging-port=9223`, `--remote-allow-origins=*`, and a user-data directory at `.cursor/skills/verify-atomcrafter/.run/user-data`. That environment variable is required. Without it, Electron loads the last production build instead of the Vite dev server (`electron-main/app/main.ts`). The Vite config fixes port 5173, so launch passes `--port 5174 --strictPort` and the window must load that URL.

Ready means the accessibility tree contains exactly one button named `Open Project…`. A debug port that answers before that button exists is not ready. `launch` waits up to 180 seconds, which covers the first TypeScript and preload compile inside `scripts/dev-electron.mjs`. It then prints the same JSON report as `doctor`. An empty user-data directory shows the welcome screen and no Recent projects strip (`electron-renderer/app/welcome/WelcomeScreen.tsx` renders that strip only when the recents list is non-empty).

`pnpm dev` is the README command and is the wrong launch for verification. It does not pass a debug port or a private user-data directory.

## Doctor

```bash
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs doctor
```

Run this before the first click, and again after any failed click. Exit 0 JSON is the only healthy result. It checks that the recorded Vite and Electron process groups are alive, that port 9223 serves a page whose URL starts with `http://localhost:5174`, and whether the welcome button and the Keyboard Shortcuts button are present. `welcomeButton: true` is the welcome screen. `editorButton: true` is the editor shell. A dead pid or a port with no Vite page is not healthy. Do not drive the window in that state.

## Open

```bash
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open
```

`launch` stays on the welcome screen. `open` is the later command that enters the editor. It writes a disposable Astro site at `.cursor/skills/verify-atomcrafter/.run/site` (`package.json` with `astro`, `astro.config.mjs`, `src/styles/verify.css` with `html { color: #111; }`, `:root { --verify-ink: #111; }`, and `.only-in-sheet { color: red; }`, `src/scripts/verify-classes.ts` which names the project class `button-primary`, `src/pages/index.astro` which imports that stylesheet, `src/layouts/VerifyLayout.astro`, `public/verify-public.png`, and `src/assets/verify-src.png`). The Style panel shows a prompt to create a stylesheet or a style block until the page has one of those. This site imports `verify.css`, so the panel has that file to edit. The Assets panel can list both asset roots because those placeholder PNGs exist. The Variables panel can list a stylesheet because that custom property exists. The Layouts panel can list a layout because `VerifyLayout.astro` exists. It then writes `{ "path": "<that site>" }` to `.run/user-data/dev-reopen.json` and reloads the page. In development, `project:pending` reads that file once and opens the path (`electron-main/app/main.ts`). Ready means exactly one button named `Keyboard Shortcuts`. Running `open` again rewrites `.run/site` and reloads, but keeps `.run/user-data`, so the panels and tabs a previous drive left open stay open. The app may install dependencies and may create `.atomcrafter/breakpoints.json` on that open. Both stay inside `.run/site`.

`open --scaffold` opens a new project instead of the seed site. It deletes `.run/site`, then runs the app's own `scaffoldProject` (`electron-main/project/scaffold.ts`) into it. This is the Empty Astro starter without its native folder dialog. The site has `src/layouts/BaseLayout.astro`, five components, `src/pages/index.astro`, and `.atomcrafter/project.json`. It has no `verify.css`. Run it on a fresh `launch`, because it deletes the folder an open project uses.

Do not point `open` at a project outside `.run`. A previous run that opened a real site wrote `.astro` cache files there.

## Drive

Read `features/README.md`, then the feature file. Prefer the accessible name printed by `snapshot` over a CSS selector or a coordinate.

```bash
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Other ways to start"
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser fill --role textbox --name "Filter shortcuts" --value "undo"
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "Escape"
```

`click` calls the DOM `click` on that accessible node. A pointer click at the box center missed the icon-only Keyboard Shortcuts button. `fill` focuses that node. On a contenteditable textbox it sets the text and dispatches `input`. On an input, textarea or select it sets the value through that element's native value setter, then dispatches `input` and `change`, so React controlled fields update. An empty `--value` clears the field. A select takes an option's `value`, not its text. Inserting text into the focused field missed the Pages search box, because that box was not focused. `click` and `fill` require exactly one accessibility node with that role and that exact name, unless `--index N` picks the Nth match in the order `snapshot` prints (1-based). Use that when two controls share a name, such as the canvas toolbar `Width` and the Size panel `Width`. `press` accepts one key, or modifiers `Alt`, `Control`, `Meta`, and `Shift` joined with `+`, as in `Meta+k`. Named keys such as `Enter` and `Escape` are sent with CDP virtual key codes so React `onKeyDown` handlers run. Roles and names come from the accessibility tree. The welcome face buttons are named by their text, `Open Project…` and `Atom Design System`. The chevrons are named `Other ways to open` and `Other ways to start` (`electron-renderer/app/welcome/WelcomeSplit.tsx`).

Do not click `Open Project…`, `Atom Design System`, `Empty Astro`, `Start from Lumos`, or `WordPress Headless` during verification. Those actions open a native folder dialog (`ipc.project.openDialog`, `newDialog`, or `parentDialog`). The in-app menu that lists them is the checkable step.

## Evidence

Proof is an action plus the state it caused, written under `.cursor/skills/verify-atomcrafter/artifacts/<feature-id>/`.

```bash
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/start-menu/menu.aria.txt
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser screenshot --path artifacts/start-menu/menu.png
```

The snapshot file starts with the window title and the page URL, then the accessibility tree. The screenshot is a PNG of that page. A screenshot alone is not proof.

To record a journey as video, start the recorder before the first step and stop it after the last:

```bash
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser record start --path artifacts/start-menu/journey.mp4
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser record stop
```

`start` runs a detached worker that streams the page's CDP screencast into `ffmpeg` and writes an H.264 MP4 at 10 frames per second. It needs `ffmpeg` on the `PATH`. The worker repeats the last frame while the page is still, so the video runs at wall-clock speed. `stop` waits for `ffmpeg` to finish the file, prints its path, and on macOS opens it in the default player. It fails if the file is empty. The stop inside `cleanup` does not open the file. One recording runs at a time. A second `start` is refused. The worker's errors go to `.run/record.log`. A video goes with snapshots. It is not proof on its own.

Drive the control a person uses. Do not call a store setter or an IPC method to open a panel. When a click writes a project file, read that file back. This welcome-screen seed does not write a project file. The editor features in the map do, and their files name the file to read.

There is no dry-run mode. `launch` starts a real Electron process.

## Cleanup

```bash
node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs cleanup
```

`cleanup` first stops a running recording, which finishes its file. It then sends `SIGTERM`, then `SIGKILL`, to the Vite and Electron process groups recorded in `.cursor/skills/verify-atomcrafter/.run/session.json`. It deletes that session file, the private user-data directory, and `.run/site`. It does not delete `artifacts/`. It does not kill processes by the name Electron. Run it after a failed launch too, so a half-started window does not keep the ports.

After cleanup, the proof files named in the feature you drove must still be on disk.

## Helpers

The only helper is the control CLI above. `launch`, `doctor`, `open`, `cleanup`, and the `browser` subcommands, `record start` and `record stop` included, are the whole interface. Logs from a run sit at `.cursor/skills/verify-atomcrafter/.run/vite.log` and `electron.log` until the next `launch` removes `.run`.
