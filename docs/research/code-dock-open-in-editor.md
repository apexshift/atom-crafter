# Research: launch project folder in an external code editor

Research for [#563](https://github.com/apexshift/atom-crafter/issues/563). Part of map [#561](https://github.com/apexshift/atom-crafter/issues/561). Findings only; no product decisions. Repo claims cite files at the time of writing. Electron version in tree: `^44.5.1` (`package.json`).

## Question

On macOS, Windows, and Linux, what are the concrete, evidence-backed options for Atom Crafter (Electron) to open the **project root folder** in a code editor — including common CLI binaries (`cursor`, `code`, etc.), spawn/`execFile` patterns, and what Electron `shell.openPath` / `showItemInFolder` / `openExternal` actually do for folders?

## Repo surface today

| Surface | Present? | Notes |
| --- | --- | --- |
| `ipc.shell.openExternal` | Yes | Only shell IPC exposed to the renderer |
| `shell:openExternal` allowlist | `^https?:\/\/` | Non-http(s) strings are dropped; handler still returns `{ ok: true }` |
| `shell.openPath` | **No** | Not referenced under `electron/` |
| `shell.showItemInFolder` | **No** | Not referenced under `electron/` |
| `shell.trashItem` | Yes | Used for deletes (`assets`, `project`, `content`) — unrelated to open |
| `ipc.src.*` | read/write/resolve only | **No list-dir channel** |

Citations:

- Renderer seam — [`src/ipc/ipc.ts`](../../src/ipc/ipc.ts): `shell: { openExternal }`; `src: { readSymbolSource, resolvePath, readText, writeText, copySelection }`.
- Host allowlist — [`electron/main.ts`](../../electron/main.ts):

```ts
// Only web links leave the app; anything else is dropped.
function parseExternalUrl(value: unknown): string | null {
  return typeof value === 'string' && /^https?:\/\//.test(value) ? value : null;
}

ipcMain.handle('shell:openExternal', async (_e, arg: unknown) => {
  const url = parseExternalUrl(arg);
  if (url) void shell.openExternal(url);
  return { ok: true };
});
```

- Preload bridge — [`electron/preload.ts`](../../electron/preload.ts): `openExternal: invoke('shell:openExternal')` only.
- Src handlers — [`electron/project.ts`](../../electron/project.ts): `src:readSymbol`, `src:resolvePath`, `src:readText`, `src:writeText` (no `src:list` / readdir IPC).
- PATH repair for CLI discovery when the packaged app is launched from Finder/Dock — [`electron/run.ts`](../../electron/run.ts) `ensureToolPath()` (login-shell PATH probe + common bin guesses; skipped on Windows). Already used by git/npm/astro spawn paths via `run()`.

---

## Electron `shell` APIs (primary docs + platform source)

Official API: [Electron `shell`](https://www.electronjs.org/docs/latest/api/shell).

| API | Signature (docs) | Intended effect | Folder behaviour (platform source) |
| --- | --- | --- | --- |
| `shell.openPath(path)` | `Promise<string>` — `""` on success, error message on failure | “Open the given file in the desktop's default manner.” | **Default folder handler = file manager**, not a code editor |
| `shell.showItemInFolder(fullPath)` | `void` | “Show the given file in a file manager. If possible, select the file.” | Reveals/selects in Finder / Explorer / file manager — **not** “open as editor workspace” |
| `shell.openExternal(url[, options])` | `Promise<void>` | “Open the given external **protocol URL** in the desktop's default manner.” | Expects a URL (`https:`, `mailto:`, custom schemes). A `file://` folder URL still hits the OS default for directories (file manager). |

### Platform implementations of `openPath` (Electron `main` tree)

**Windows** — [`platform_util_win.cc`](https://github.com/electron/electron/blob/main/shell/common/platform_util_win.cc): directories are an explicit branch:

```cpp
if (base::DirectoryExists(full_path))
  success = ui::win::OpenFolderViaShell(full_path);
else
  success = ui::win::OpenFileViaShell(full_path);
```

So `openPath(projectRoot)` opens **Explorer** on the folder.

**macOS** — [`platform_util_mac.mm`](https://github.com/electron/electron/blob/main/shell/common/platform_util_mac.mm):

```objc
bool success = [[NSWorkspace sharedWorkspace] openURL:ns_url];
```

`NSWorkspace` opens with the default application for that URL/path. For directories that is **Finder** unless the user has changed the folder handler (unusual).

**Linux** — [`platform_util_linux.cc`](https://github.com/electron/electron/blob/main/shell/common/platform_util_linux.cc): `OpenPath` calls `xdg-open` on the path (via `XDGOpen`). For a directory, the desktop’s default directory handler runs — typically the file manager (Nautilus, Dolphin, etc.).

### `showItemInFolder` vs “open project”

- macOS: `NSWorkspace selectFile:inFileViewerRootedAtPath:` — Finder selection UI.
- Windows: `SHOpenFolderAndSelectItems` (with Explorer fallback).
- Linux: FreeDesktop FileManager / portal helpers, with folder-open fallbacks.

Useful as a **Reveal in Finder/Explorer** control; wrong primary mechanism for **Open in editor**.

### `openExternal` and editor URL schemes

VS Code documents custom URLs ([CLI docs — Opening VS Code with URLs](https://code.visualstudio.com/docs/configure/command-line)):

```
vscode://file/{full path to project}/
vscode://file/c:/myProject/
```

Insiders uses `vscode-insiders://…`. That is a viable *alternate* launch path **if** the host allowlists those schemes. This repo’s `parseExternalUrl` currently rejects them. `file://…` is also rejected today, and would not target a code editor for folders anyway.

---

## Editor CLIs (primary docs)

These open a **folder as a workspace** when given a directory path — the behaviour product intent wants.

### Visual Studio Code — `code`

Source: [VS Code Command Line Interface](https://code.visualstudio.com/docs/configure/command-line).

| Item | Fact |
| --- | --- |
| Binary | `code` (Insiders: `code-insiders`) |
| Open folder | `code /abs/path/to/project` or `code .` |
| Multi-folder | Multiple folder args → multi-root workspace |
| Window flags | `-n` / `--new-window`, `-r` / `--reuse-window` |
| macOS PATH | User must run **Shell Command: Install 'code' command in PATH** (Command Palette); not automatic on macOS |
| Windows PATH | Installer normally adds `…\Microsoft VS Code\bin` (contains `code.cmd`) |
| Linux PATH | Packages normally put `code` on `$PATH` |
| URL alternative | `vscode://file/{full path}/` |

Local `code --help` (VS Code 1.141.0) confirms `code [options] [paths…]` with `-n` / `-r` / `-w`.

### Cursor — `cursor` (and optional `code` shim)

Source: Cursor docs / help previously published under configuration shell commands (install via Command Palette: **Install 'cursor' to shell**, optionally **Install 'code' to shell** for VS Code–compatible shim). Usage documented as:

```
cursor path/to/folder/
code path/to/folder/   # when Cursor’s code shim is installed — opens Cursor, not VS Code
```

Options commonly mirrored from VS Code-family CLIs: `-n` / `--new-window`, `-w` / `--wait`.

**Gotcha:** If both Microsoft VS Code and Cursor install a `code` shim, **whichever wins on `PATH` order** receives `code <folder>`. Prefer probing `cursor` before `code` when Cursor is a first-class target, or require an explicit Settings override.

Note: Cursor’s separate **`agent`** CLI ([cursor.com/docs/cli/overview](https://cursor.com/docs/cli/overview)) is the headless/agent terminal product — **not** the “open folder in the GUI editor” launcher.

### Zed — `zed`

Sources: [Zed macOS setup](https://zed.dev/docs/macos), [Zed getting started](https://zed.dev/docs).

| Item | Fact |
| --- | --- |
| Binary | `zed` (Linux distro packages may use another name such as `zeditor`) |
| Open folder | `zed ~/projects/my-app` |
| New window | `zed -n ~/projects/my-app` |
| macOS install | Command Palette `cli: install` → symlink at `/usr/local/bin/zed` (may need admin); alias to `Zed.app/Contents/MacOS/cli` is the documented fallback |
| Linux | CLI ships with the package |
| Windows | `zed.exe`; may need install dir on `PATH` |

### Other common CLIs (secondary but widely shipped)

| Editor | Typical CLI | Folder open |
| --- | --- | --- |
| Sublime Text | `subl` | `subl /path/to/project` |
| JetBrains (IDEA / WebStorm / …) | `idea`, `webstorm`, toolbox scripts | `webstorm /path/to/project` |
| VSCodium / Code OSS | `codium`, `code-oss` | Same argv shape as `code` |

Not required for a minimal probe list; useful if Settings lets the user type an arbitrary command.

---

## Spawn / detection patterns (Node in Electron main)

### Recommended shape for “open and return”

Do **not** await the editor process exiting. Detach and ignore stdio:

```ts
import { spawn } from 'node:child_process';
import { ensureToolPath } from './run'; // existing PATH repair

ensureToolPath(); // macOS/Linux: Finder-launched apps have a bare PATH

const bin = process.platform === 'win32' ? 'code.cmd' : 'code'; // example
const child = spawn(bin, [projectRoot], {
  detached: true,
  stdio: 'ignore',
  env: process.env,
  windowsHide: true,
});
child.on('error', (err) => { /* ENOENT → try next candidate */ });
child.unref();
```

Repo precedents:

- Detached-ish long-lived children: `electron/dev.ts`, `electron/project.ts` (`spawn` + Windows `taskkill` cleanup patterns).
- Windows `.cmd` shims: `electron/project.ts` uses `isWin ? `${pm}.cmd` : pm` for package managers — same issue applies to `code.cmd` / `cursor.cmd`.
- PATH repair: call `ensureToolPath()` (or `run()`) before `which`-style probes so Homebrew `/opt/homebrew/bin` and user shell PATH are visible.

### Probe candidates (factual inventory, not a locked product order)

A practical detection set for “common editors”:

1. **Settings override** — absolute path or argv template supplied by the user (always wins).
2. `cursor`
3. `code` (may be VS Code **or** Cursor’s shim)
4. `code-insiders`
5. `zed` (and optionally `zeditor` on Linux)
6. **Fallback:** `shell.openPath(projectRoot)` → OS file manager

Detection options:

| Method | Pros | Cons |
| --- | --- | --- |
| `execFile('which'/'where', [bin])` after `ensureToolPath` | Cheap existence check | Windows `where`; macOS/Linux `which`/`command -v` via shell |
| Attempt `spawn` and treat `error`/`ENOENT` as miss | Matches real launch | Must not leave zombie listeners; first success stops the chain |
| Fixed absolute paths (`/Applications/…`, `%LocalAppData%\Programs\…`) | Works when CLI not on PATH | Brittle across install locations / portable installs |

### Platform-specific launch alternatives (without editor CLI)

| Platform | Mechanism | Opens editor? |
| --- | --- | --- |
| macOS | `/usr/bin/open -a "Visual Studio Code" --args <folder>` or `open -b com.microsoft.VSCode <folder>` | Yes, if that app is installed — bypasses `code` PATH install |
| macOS | `open <folder>` / `shell.openPath` | **Finder** |
| macOS | `open -R <path>` | Reveal in Finder (akin to `showItemInFolder`) |
| Windows | `explorer.exe <folder>` | Explorer (same class as `openPath` on dirs) |
| Windows | Full path to `Code.exe` / `Cursor.exe` with folder argv | Yes |
| Linux | `xdg-open <folder>` | File manager |
| Linux | Direct binary under `/usr/bin/code`, etc. | Yes |

`open -a` / absolute `.app` / `.exe` paths are good **Settings override** backends when the shell shim was never installed.

---

## Factual options matrix

| Approach | Opens code editor workspace? | macOS | Windows | Linux | Fits current IPC? | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Spawn `cursor` / `code` / `zed` / … with project root | **Yes** (if CLI installed) | Needs PATH repair + often manual CLI install | Usually on PATH after install; prefer `.cmd` | Usually on PATH | **No** — needs new main-process channel | Primary path for the feature |
| Settings override (custom argv / absolute binary) | **Yes** | Same spawn | Same | Same | **No** — new channel + settings key | Covers exotic editors / missing shims |
| macOS `open -a '…' --args <folder>` | **Yes** for that app | Native | N/A | N/A | **No** | Good override without `code` on PATH |
| `vscode://file/<abs>/` via `openExternal` | **Yes** if VS Code (or handler) registered | Scheme handler | Scheme handler | Scheme handler | **Blocked** by http(s)-only allowlist | Documented by VS Code; expand allowlist carefully |
| `shell.openPath(projectRoot)` | **No** (file manager) | Finder | Explorer | xdg-open → FM | **No API wired** | Correct **fallback** / “Reveal project folder” |
| `shell.showItemInFolder(projectRoot)` | **No** | Finder select | Explorer select | FM select | **No API wired** | Reveal UX, not editor open |
| `shell.openExternal('file://…')` | **No** for folders | Finder | Explorer | FM | **Blocked** today | Wrong tool; still not an editor |
| `shell.openExternal('https://…')` | N/A | Browser | Browser | Browser | **Yes** (current) | Unrelated to local folders |

---

## Platform gotchas (summary)

1. **Folder default app ≠ editor.** `openPath` / `xdg-open` / `NSWorkspace openURL` on a directory open the file manager. Confirmed explicitly on Windows in Electron source; macOS/Linux follow OS defaults.
2. **macOS GUI apps inherit a minimal PATH.** Atom Crafter already repairs this via `ensureToolPath()` in [`electron/run.ts`](../../electron/run.ts). Editor CLI probes must use the same repair or absolute paths.
3. **macOS `code` / `cursor` / `zed` often require a one-time “install shell command” step.** Absence of the shim is normal, not an Atom Crafter bug — surface a clear error or fall back.
4. **Windows shim extensions.** Prefer `code.cmd` / spawn rules consistent with existing `npm.cmd` patterns; bare `code` without `shell: true` can fail depending on how Node resolves PATHEXT.
5. **`code` ambiguity with Cursor.** Cursor can install a `code` command that launches Cursor. Probe order and Settings matter.
6. **Do not use `--wait` / `-w` for this UX.** That flag blocks until the editor closes (git-editor style). Open-in-editor should `detached` + `unref`.
7. **Current `shell:openExternal` cannot grow into this feature without an allowlist change**, and even then URL schemes are a secondary path compared to spawning CLIs.
8. **`ipc.src` has no directory listing** — irrelevant to open-in-editor itself, but relevant to the sibling src-tree ticket on map #561.

---

## Implications for a later Open in editor decision (non-binding)

Evidence supports a **main-process** “open project path” capability that:

1. Resolves the open project root (already known to the host).
2. Tries Settings override, then an ordered CLI probe (`cursor`, `code`, …) with `ensureToolPath` + detached `spawn`/`execFile`.
3. Falls back to `shell.openPath(projectRoot)` (file manager) when no editor CLI is found — matching the map note “OS folder/Finder-style open as fallback”.
4. Does **not** overload today’s http(s)-only `ipc.shell.openExternal` for local folders.

Exact probe order, Settings shape, and whether reveal-in-folder is a separate control remain map/product decisions (#561 / follow-on tickets) — outside this research ticket’s destination.

## Sources

- Electron shell API: https://www.electronjs.org/docs/latest/api/shell
- Electron platform sources: `shell/common/platform_util_{mac.mm,win.cc,linux.cc}` on `electron/electron` `main`
- VS Code CLI: https://code.visualstudio.com/docs/configure/command-line
- Zed macOS / CLI install: https://zed.dev/docs/macos
- Zed open-from-CLI: https://zed.dev/docs
- This repo: `electron/main.ts`, `electron/preload.ts`, `electron/run.ts`, `electron/project.ts`, `src/ipc/ipc.ts`
