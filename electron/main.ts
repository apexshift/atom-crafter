import {
  app,
  BrowserWindow,
  screen,
  ipcMain,
  dialog,
  shell,
  Menu,
  protocol,
  net as enet,
  nativeImage,
  clipboard,
} from 'electron';
import type { MessageBoxOptions, MessageBoxReturnValue, OpenDialogOptions, OpenDialogReturnValue } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { autoUpdater } from 'electron-updater';
import {
  RELEASES_LATEST_URL,
  UNSIGNED_MAC_UPDATE_DETAIL,
  UNSIGNED_MAC_UPDATE_MESSAGE,
  isMacCodeSignatureError,
  verifyMacAppCodeSignature,
} from './autoUpdateSupport.ts';
import { appRoot, preloadPath } from './appPaths.ts';
import { locateSelection } from './astroParser.ts';
import * as thumbs from './thumbs.ts';
import type { CaptureResult } from './thumbs.ts';
import { menuTemplate } from './menuTemplate.ts';
import { openingBounds } from './windowBounds.ts';
import type { OpeningBounds } from './windowBounds.ts';
import { registerTerminal, cleanupTerminal } from './terminal.ts';
import { registerWatch, cleanupWatch } from './watch.ts';
import { registerGit, cleanupGit } from './git/git.ts';
import { registerPages, cleanupPages } from './pages.ts';
import { registerAssets, cleanupAssets } from './assets.ts';
import { registerStyles, cleanupStyles } from './styles.ts';
import { registerContent, cleanupContent } from './content/content.ts';
import { registerProject, cleanupProject } from './project.ts';
import { registerDev, cleanupDev } from './dev.ts';
import { registerFramework, cleanupFramework } from './framework.ts';
import { migrateDesignSystemFiles } from './designSystemMigrate.ts';
import { registerBreakpoints, cleanupBreakpoints } from './breakpoints.ts';
import { registerColumnGuides, cleanupColumnGuides } from './columnGuides.ts';
import { registerComponentProperties } from './componentPropertiesIpc.ts';
import { registerWp, cleanupWp } from './wp/wp.ts';
import { nodeCliCommand } from './nodeBin.ts';
import { findFreePort, serverAlive } from './netProbe.ts';
import { buildDepGraph } from './depGraph.ts';

let mainWindow: BrowserWindow | null = null;

// --- Dev reload ------------------------------------------------------------
// Only the renderer hot-reloads on its own (Vite). preload.js is re-read from
// disk on a window reload, but main.ts and astroParser.ts are bound into this
// process at require time and can only be picked up by starting over — which
// is what "Reload All Code" does. So the app relaunches itself, leaving the
// open project in a file for the next process to pick up (the supervisor
// re-spawns us with the same argv, so there's nothing to hand forward there),
// landing back where you were instead of on the welcome screen.
const isDev = !!process.env['VITE_DEV_SERVER_URL'];
// Exiting with this asks scripts/dev-electron.mjs to start us again. Not
// app.relaunch(): `npm run dev` runs us under `concurrently -k`, so quitting
// would take the Vite server down with us and the new process would load a
// dead localhost:5173.
const RELAUNCH_CODE = 42;
const reopenFile = (): string => path.join(app.getPath('userData'), 'dev-reopen.json');

function relaunchApp(): void {
  try {
    // Identity is the open project. Write it first: cleanupAll must not
    // clear it, and app.exit skips before-quit.
    if (openProjectRoot) {
      fs.writeFileSync(reopenFile(), JSON.stringify({ path: openProjectRoot }), 'utf8');
    }
  } catch {
    /* worst case the reload lands on the welcome screen */
  }
  cleanupAll();
  app.exit(RELAUNCH_CODE);
}

const isWin = process.platform === 'win32';

// ---------------------------------------------------------------------------
// Asset previews
//
// Thumbnails (Assets panel, the props panel's image field) read straight off
// disk. A bare file:// URL only loads when the document itself came from
// file://, which is true of a packaged build (loadFile) but not of `npm run
// dev`, where the renderer is served over http — Chromium blocks file://
// subresources from an http document, so every preview fell back to its
// extension badge. Serving them over our own scheme behaves the same in both.
// ---------------------------------------------------------------------------

const ASSET_SCHEME = 'atomcrafter-asset';
// Absolute path of the open project, or null. The host is the only writer.
let openProjectRoot: string | null = null;

// Must run before the app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: ASSET_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

function registerAssetProtocol(): void {
  protocol.handle(ASSET_SCHEME, (request) => {
    let abs: string;
    try {
      abs = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return new Response(null, { status: 400 });
    }
    // atomcrafter-asset://local/Users/… on posix, //local/C:/… on Windows.
    if (isWin) abs = abs.replace(/^\//, '');
    abs = path.resolve(abs);
    // Preview iframes run the user's own site; keep the scheme from being a
    // general-purpose file reader by serving only the open project's files.
    if (!openProjectRoot || !(abs + path.sep).startsWith(openProjectRoot + path.sep)) {
      return new Response(null, { status: 403 });
    }
    return serveFile(abs, request);
  });
}

async function serveFile(abs: string, request: Request): Promise<Response> {
  const res = await enet.fetch(pathToFileURL(abs).toString(), { headers: request.headers });
  // The renderer is a different origin from this scheme, and font loading is
  // CORS-checked (unlike <img>/<video>), so the Assets panel's "Aa" preview
  // needs this to fetch the face at all. Reach is already limited to the open
  // project by the check above.
  const headers = new Headers(res.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

const resource = (name: string): string => path.join(appRoot(), 'resources', name);

// electron-builder stamps the icon onto packaged builds (build.mac.icon), but
// `npm run dev` runs the bare Electron binary, which shows its own icon in the
// Dock. Set it explicitly so dev looks like the real app. macOS takes the
// padded icon-dock.png; elsewhere the Dock isn't a thing and the window icon
// below covers it.
function setApplicationIcon(): void {
  if (process.platform !== 'darwin') return;
  const img = nativeImage.createFromPath(resource('icon-dock.png'));
  if (!img.isEmpty()) app.dock?.setIcon(img);
}

function createWindow(): void {
  // Opened filled: the display the pointer is on, minus what the OS keeps (see
  // windowBounds.ts). The display under the pointer rather than the primary
  // one — on a laptop with a monitor beside it, the app should open where the
  // person is looking.
  let bounds: OpeningBounds;
  try {
    bounds = openingBounds(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea);
  } catch {
    // No display to ask about (a headless run, an unusual session): a laptop
    // sized window is a fine thing to fall back to.
    bounds = openingBounds({ width: 1480, height: 940 });
  }
  mainWindow = new BrowserWindow({
    ...bounds,
    title: 'AtomCrafter',
    backgroundColor: '#111111',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    // Windows/Linux taskbar + window chrome; macOS uses the Dock icon above.
    icon: resource(process.platform === 'darwin' ? 'icon.icns' : 'icon.png'),
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      // Run the preload in preview iframes too, so they can report their
      // page height for the canvas view (the preload guards what each
      // frame type gets).
      nodeIntegrationInSubFrames: true,
    },
  });

  if (process.env['VITE_DEV_SERVER_URL']) {
    void mainWindow.loadURL(process.env['VITE_DEV_SERVER_URL']);
  } else {
    void mainWindow.loadFile(path.join(appRoot(), 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  // Somebody closed the window. Whatever was open is over: the next window is a
  // fresh start and belongs on the welcome screen, not back in the project this
  // one had. (A reload doesn't come through here, which is the difference the
  // reopen above is asking about.) Teardown first, then identity — watchers
  // and timers must not run against null. window-all-closed follows with no gap.
  mainWindow.on('closed', () => {
    cleanupAll();
    openProjectRoot = null;
  });
}

// Custom menu: on macOS the native menu consumes ⌘Z/⌘C/⌘V before the page
// sees them, so Undo/Redo/Copy/Paste forward to the renderer, which decides
// between app-level actions (nodes) and native ones (text fields).
function buildMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      menuTemplate(process.platform === 'darwin', isDev, settings.sound, menuSend, {
        onUpdateCheck: () => void checkForUpdatesFromMenu(),
        onRelaunch: () => relaunchApp(),
        onReload: () => mainWindow?.webContents.reload(),
        onOpenCatalogue: () => {
          const dev = process.env['VITE_DEV_SERVER_URL'];
          if (dev) void shell.openExternal(new URL('catalogue.html', dev).href);
        },
        onOpenRegistryBrowser: () => {
          const dev = process.env['VITE_DEV_SERVER_URL'];
          if (dev) void shell.openExternal(new URL('registry-browser.html', dev).href);
        },
        onOpenDepGraph: () => {
          const dev = process.env['VITE_DEV_SERVER_URL'];
          if (!dev) return;
          const win = new BrowserWindow({
            width: 1200,
            height: 800,
            title: 'Dependency Graph',
            webPreferences: { preload: preloadPath() },
          });
          void win.loadURL(new URL('dep-graph.html', dev).href);
        },
      })
    )
  );
}

// The menu owns the sound setting: it is the only place it can be changed,
// so the tick is the state rather than a copy of it. Other channels are
// forwarded straight to the renderer.
function menuSend(channel: string, payload?: unknown): void {
  if (channel === 'menu:sound') {
    settings = { ...settings, sound: payload === true };
    writeSettings();
  }
  send(channel, payload);
}

// A project the app has been asked to open in the window it is about to load —
// set by `project:close` when somebody picks a different project, since letting
// go of one is done by reloading the window and the choice has to outlive that.
// Consumed on read.
let pendingProject: string | null = null;

// The project the renderer should pick up as it mounts, or null — which is the
// welcome screen, and is what a cold start gets.
//
// Three ways a renderer can come up wanting a project:
//   - it was told to: somebody chose one from the menu, and the window was
//     reloaded to let go of the last one (`pendingProject`).
//   - it reloaded but this process didn't — a Vite full page reload, or
//     "Reload Window Only" in dev. openProjectRoot is still in memory, so use
//     it. A window that a PERSON closed clears that memory (see createWindow),
//     because closing a window is not reloading it: the next one is a fresh
//     start and must land on the welcome screen.
//   - the whole process restarted ("Reload All Code"), and memory is gone —
//     relaunchApp left the path in a file. Consumed on read, so a later cold
//     start doesn't silently skip the welcome screen.
ipcMain.handle('project:pending', () => {
  const asked = pendingProject;
  pendingProject = null;
  if (asked && fs.existsSync(asked)) {
    setProjectRoot(asked);
    return asked;
  }
  if (!isDev) return null;
  if (openProjectRoot && fs.existsSync(openProjectRoot)) return openProjectRoot;
  let p: string | null = null;
  try {
    const saved: unknown = JSON.parse(fs.readFileSync(reopenFile(), 'utf8'));
    p = isRecord(saved) && typeof saved['path'] === 'string' && saved['path'] ? saved['path'] : null;
  } catch {
    return null;
  }
  try {
    fs.rmSync(reopenFile(), { force: true });
  } catch {
    /* non-fatal */
  }
  if (p && fs.existsSync(p)) {
    setProjectRoot(p);
    return p;
  }
  return null;
});

// Native clipboard actions on the focused element, requested by the renderer
// when a menu Copy/Paste lands while a text field has focus.
ipcMain.handle('native:copy', () => {
  mainWindow?.webContents.copy();
  return { ok: true };
});
ipcMain.handle('native:paste', () => {
  mainWindow?.webContents.paste();
  return { ok: true };
});
// Undo INSIDE a field. ⌘Z is a menu accelerator, so the key never reaches the
// page and a text field's own undo never runs — this is the app handing it
// back when that is what the shortcut meant.
ipcMain.handle('native:undo', () => {
  mainWindow?.webContents.undo();
  return { ok: true };
});
ipcMain.handle('native:redo', () => {
  mainWindow?.webContents.redo();
  return { ok: true };
});

void app.whenReady().then(() => {
  // Before the menu, which draws the sound item's tick from it.
  settings = readSettings();
  setApplicationIcon();
  registerAssetProtocol();
  buildMenu();
  createWindow();
  startAutoUpdateChecks();
  // Terminals open in the project the app has open — same reach as the asset
  // protocol, which is what `projectRoot()` already scopes.
  registerTerminal({ send, projectRoot, getWindow });
  registerWatch({ send, projectRoot, getWindow });
  registerGit({ send, projectRoot, getWindow });
  registerPages({ send, projectRoot, getWindow });
  registerAssets({ send, projectRoot, getWindow });
  registerStyles({ send, projectRoot, getWindow });
  registerContent({ send, projectRoot, getWindow });
  registerProject({ send, projectRoot, getWindow });
  registerDev({ send, projectRoot, getWindow });
  registerFramework({ send, projectRoot, getWindow });
  registerBreakpoints({ send, projectRoot, getWindow });
  registerColumnGuides({ send, projectRoot, getWindow });
  registerComponentProperties({ projectRoot });
  registerWp({ send, projectRoot });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Everything a project had running, let go of. The window reloads after this,
// which is the only way to be sure nothing of the last project is still being
// held — a page half-loaded, an undo stack, a watcher, a shell — and none of
// this survives the reload on its own: a pty outlives the window that opened
// it, and the dev server outlives everything.
// The project to open once the window has started over, if one was chosen.
function parseNextProject(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

ipcMain.handle('project:close', async (_e, next: unknown) => {
  pendingProject = parseNextProject(next);
  cleanupAll();
  // Nothing is open, so nothing is in reach: the asset protocol and the
  // terminals both scope themselves to this. After teardown, so watchers
  // still knew which project they were tearing down.
  openProjectRoot = null;
  // The window starts over. Done here rather than in the renderer because it
  // is the same act as the teardown above — the renderer holds a page, an undo
  // stack and forty pieces of state that belong to the project just closed, and
  // none of it should be in the window that opens the next one.
  mainWindow?.webContents.reload();
  return { ok: true };
});

// Every current teardown, any order. Each call is safe to run twice: close
// then quit, or closed then window-all-closed, both hit this.
function cleanupAll(): void {
  cleanupDev();
  cleanupTerminal();
  cleanupWatch();
  cleanupGit();
  cleanupPages();
  cleanupAssets();
  cleanupStyles();
  cleanupContent();
  cleanupProject();
  cleanupFramework();
  cleanupBreakpoints();
  cleanupColumnGuides();
  cleanupWp();
}

app.on('window-all-closed', () => {
  // The hidden window a thumbnail is captured in is still a window, and
  // destroying it fires this. That is not the app being closed — and treating
  // it as one killed the dev server (and, off macOS, quit) in the middle of
  // taking a picture.
  if (getWindow()) return;
  cleanupAll();
  if (process.platform !== 'darwin') app.quit();
});

// Teardown owned resources. Do not clear identity: relaunch still reads it.
app.on('before-quit', () => cleanupAll());

// ---------------------------------------------------------------------------
// Auto update
//
// Feed is the GitHub releases repo configured under `build.publish` in
// package.json. The appId must stay `com.atomcrafter.editor` so installs
// from earlier versions upgrade in place instead of landing beside
// themselves. (Earlier brandings used a different appId; those installs will
// not auto-update onto this one.)
// ---------------------------------------------------------------------------

const AUTO_UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
let autoUpdateInterval: NodeJS.Timeout | null = null;
let autoUpdateCheckInFlight = false;
let autoUpdateErrorDialogShown = false;
// A check somebody asked for, rather than the scheduled one. It answers in a
// dialog either way, so the error handler below leaves the talking to it.
let manualUpdateCheck = false;

// Update-check failures the user can do nothing about, and so should never
// see a dialog for: they're offline, or a release is mid-publish and its
// channel file for this platform hasn't uploaded yet. Both resolve on their
// own by the next check.
function isExpectedAutoUpdateNetworkError(error: unknown): boolean {
  const fields: Record<string, unknown> = isRecord(error) ? error : {};
  const code = String(fields['code'] || '').toUpperCase();
  const message = String(fields['message'] || error || '').toLowerCase();

  // A release whose other platform published first: the channel file is
  // briefly absent, which surfaces as a 404 on latest-mac.yml / latest.yml.
  // A bare 404 (error.message === "404") means no releases exist yet in the
  // releases repo — equally expected and not actionable by the user.
  if (message.includes('cannot find latest') || message.includes('404')) {
    return true;
  }

  if (
    [
      'ENOTFOUND',
      'EAI_AGAIN',
      'ECONNREFUSED',
      'ECONNRESET',
      'ETIMEDOUT',
      'ENETUNREACH',
      'EHOSTUNREACH',
      'ERR_INTERNET_DISCONNECTED',
      'ERR_NAME_NOT_RESOLVED',
    ].includes(code)
  ) {
    return true;
  }

  return [
    'internet disconnected',
    'name not resolved',
    'network',
    'offline',
    'socket hang up',
    'timed out',
    'getaddrinfo',
    'failed to fetch',
    'could not connect',
    'connection refused',
  ].some((fragment) => message.includes(fragment));
}

function formatAutoUpdateError(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

function logAutoUpdate(message: string, details?: unknown): void {
  const detailText =
    details === undefined
      ? ''
      : ` ${typeof details === 'string' ? details : JSON.stringify(details)}`;
  const line = `[${new Date().toISOString()}] ${message}${detailText}`;

  console.log(line);

  if (!app.isReady()) return;

  try {
    const logsDirectory = app.getPath('logs');
    fs.mkdirSync(logsDirectory, { recursive: true });
    fs.appendFileSync(path.join(logsDirectory, 'auto-update.log'), `${line}\n`);
  } catch (error) {
    console.warn('Failed to write auto update log:', error);
  }
}

async function promptToInstallDownloadedUpdate(version: string): Promise<void> {
  const { response } = await showMessageBox({
    type: 'info',
    title: 'Update Ready',
    buttons: ['Restart Now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    message: `AtomCrafter ${version} has been downloaded.`,
    detail: 'Restart AtomCrafter to install the update.',
  });

  if (response === 0) {
    cleanupDev();
    autoUpdater.quitAndInstall();
  }
}

function registerAutoUpdaterEvents(): void {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => logAutoUpdate('Checking for updates'));
  autoUpdater.on('update-available', (info) =>
    logAutoUpdate('Update available', { version: info.version }),
  );
  autoUpdater.on('update-not-available', (info) =>
    logAutoUpdate('No update available', { version: info.version }),
  );

  autoUpdater.on('update-downloaded', (info) => {
    logAutoUpdate('Update downloaded', { version: info.version });
    void promptToInstallDownloadedUpdate(info.version);
  });

  autoUpdater.on('error', (error) => {
    logAutoUpdate('Auto update error', formatAutoUpdateError(error));

    // A check from the File menu reports its own failure, and reports it even
    // when this dialog has already been shown once — two dialogs for the one
    // click would be worse than none.
    if (manualUpdateCheck) return;
    if (autoUpdateErrorDialogShown || isExpectedAutoUpdateNetworkError(error)) return;
    // Unsigned Mac builds always fail inside Squirrel; the scheduled check
    // stays quiet — File → Check for Updates explains and offers the DMG.
    if (isMacCodeSignatureError(error)) return;
    autoUpdateErrorDialogShown = true;

    void showMessageBox({
      type: 'warning',
      title: 'Update Check Failed',
      message: 'AtomCrafter could not check for updates.',
      // The raw error carries response headers and a stack trace; the full
      // text is in the log, so show the user only the first line.
      detail: `${firstLine(formatAutoUpdateError(error))}\n\nAtomCrafter will try again later.`,
    });
  });
}

async function runAutoUpdateCheck(): Promise<void> {
  if (!app.isPackaged || autoUpdateCheckInFlight) return;
  if (!(await verifyMacAppCodeSignature(process.execPath))) {
    logAutoUpdate('Skipping auto update check: macOS app is not code-signed');
    return;
  }

  autoUpdateCheckInFlight = true;
  try {
    await autoUpdater.checkForUpdatesAndNotify();
  } catch (error) {
    if (!isExpectedAutoUpdateNetworkError(error) && !isMacCodeSignatureError(error)) {
      console.warn('Auto update check failed:', error);
    }
  } finally {
    autoUpdateCheckInFlight = false;
  }
}

async function promptUnsignedMacUpdate(): Promise<void> {
  const { response } = await showMessageBox({
    type: 'info',
    title: 'Check for Updates',
    buttons: ['Open Latest Release', 'OK'],
    defaultId: 0,
    cancelId: 1,
    message: UNSIGNED_MAC_UPDATE_MESSAGE,
    detail: UNSIGNED_MAC_UPDATE_DETAIL,
  });
  if (response === 0) {
    await shell.openExternal(RELEASES_LATEST_URL);
  }
}

// The File menu's own check. The scheduled one is deliberately silent — it
// logs, and speaks up only when there is something to install — but somebody
// who asks is owed an answer either way, "you already have the latest"
// included. Otherwise the menu item looks broken every time it works.
async function checkForUpdatesFromMenu(): Promise<void> {
  // Nothing to check against: electron-updater reads the feed the installer
  // was built with, and a dev run has no installer. Saying so beats a check
  // that silently does nothing.
  if (!app.isPackaged) {
    await showMessageBox({
      type: 'info',
      title: 'Check for Updates',
      message: 'Updates are only checked in the installed app.',
      detail: `This is a development build (${app.getVersion()}), which updates when you rebuild it.`,
    });
    return;
  }

  // Squirrel.Mac needs a Developer ID signature. Unsigned installs
  // (dist:mac:unsigned / CI without MAC_CSC_*) get a clear path to the DMG
  // instead of "Could not get code signature for running application".
  if (!(await verifyMacAppCodeSignature(process.execPath))) {
    logAutoUpdate('Manual check: macOS app is not code-signed');
    await promptUnsignedMacUpdate();
    return;
  }

  if (autoUpdateCheckInFlight) {
    await showMessageBox({
      type: 'info',
      title: 'Check for Updates',
      message: 'Already checking for updates.',
    });
    return;
  }

  autoUpdateCheckInFlight = true;
  manualUpdateCheck = true;
  try {
    const result = await autoUpdater.checkForUpdates();
    // `downloadPromise` is the difference between "there is a newer version"
    // and "there is a version": the feed always names one, and downloading is
    // what electron-updater does only when it is actually newer.
    if (result?.downloadPromise) {
      logAutoUpdate('Manual check found an update', { version: result.updateInfo?.version });
      await showMessageBox({
        type: 'info',
        title: 'Update Available',
        message: `AtomCrafter ${result.updateInfo?.version} is downloading.`,
        detail: 'You’ll be asked whether to restart once it has finished.',
      });
      return;
    }
    logAutoUpdate('Manual check found no update', { version: app.getVersion() });
    await showMessageBox({
      type: 'info',
      title: 'Check for Updates',
      message: `AtomCrafter ${app.getVersion()} is the latest version.`,
    });
  } catch (error) {
    logAutoUpdate('Manual check failed', formatAutoUpdateError(error));
    if (isMacCodeSignatureError(error)) {
      await promptUnsignedMacUpdate();
      return;
    }
    await showMessageBox({
      type: 'warning',
      title: 'Check for Updates',
      // The raw error carries response headers and a stack; the log has all of
      // it, the dialog gets the first line.
      message: 'AtomCrafter could not check for updates.',
      detail: firstLine(formatAutoUpdateError(error)),
    });
  } finally {
    autoUpdateCheckInFlight = false;
    manualUpdateCheck = false;
  }
}

function startAutoUpdateChecks(): void {
  if (!app.isPackaged) {
    logAutoUpdate('Skipping auto update checks in development');
    return;
  }

  registerAutoUpdaterEvents();
  void runAutoUpdateCheck();

  if (autoUpdateInterval) clearInterval(autoUpdateInterval);
  autoUpdateInterval = setInterval(() => void runAutoUpdateCheck(), AUTO_UPDATE_CHECK_INTERVAL_MS);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Three-field bag every capability registers from — `send`, `projectRoot`,
// `getWindow`, below. `run` is not a field; PATH repair stays a host internal.
//   send         Posts to the editor. No-ops and does not throw when there is
//                no window.
//   projectRoot  Absolute path of the open project, or null. Never relative.
//   getWindow    The editor window, or null.

function getWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

function projectRoot(): string | null {
  if (openProjectRoot == null) return null;
  return path.isAbsolute(openProjectRoot) ? openProjectRoot : path.resolve(openProjectRoot);
}

function setProjectRoot(dir: string): void {
  openProjectRoot = path.resolve(dir);
  migrateDesignSystemFiles(openProjectRoot);
}

function send(channel: string, payload?: unknown): void {
  const win = getWindow();
  if (!win) return;
  win.webContents.send(channel, payload);
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const asRecord = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

// The first line of an error's text, capped: the raw text carries response
// headers and a stack, which belong in the log rather than a dialog.
const firstLine = (text: string): string => (text.split('\n')[0] ?? '').slice(0, 200);

// A dialog over the editor window when there is one, free-standing otherwise.
function showMessageBox(options: MessageBoxOptions): Promise<MessageBoxReturnValue> {
  const win = getWindow();
  return win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
}

function showOpenDialog(options: OpenDialogOptions): Promise<OpenDialogReturnValue> {
  const win = getWindow();
  return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options);
}

function isAstroProject(dir: string): boolean {
  const pkgPath = path.join(dir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg: unknown = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const deps = isRecord(pkg) ? { ...asRecord(pkg['dependencies']), ...asRecord(pkg['devDependencies']) } : {};
      if (deps['astro']) return true;
    } catch {
      /* fall through */
    }
  }
  return ['astro.config.mjs', 'astro.config.ts', 'astro.config.js'].some((f) =>
    fs.existsSync(path.join(dir, f))
  );
}

// ---------------------------------------------------------------------------
// Settings
//
// One file, read once at startup and written on every change. Only the app's
// own preferences live here — anything about a project belongs to the project.
// ---------------------------------------------------------------------------

// Sound is off. An editor that makes a noise the first time somebody touches it
// is an editor they turn off, so it is asked for rather than opted out of.
interface Settings {
  sound: boolean;
}
const SETTINGS_DEFAULTS = { sound: false };
let settings: Settings = { ...SETTINGS_DEFAULTS };

const settingsFile = (): string => path.join(app.getPath('userData'), 'settings.json');

function readSettings(): Settings {
  try {
    const saved: unknown = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    return isRecord(saved) && typeof saved['sound'] === 'boolean' ? { sound: saved['sound'] } : { ...SETTINGS_DEFAULTS };
  } catch {
    return { ...SETTINGS_DEFAULTS };
  }
}

function writeSettings(): void {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2), 'utf8');
  } catch {
    /* non-fatal — the setting still holds for this run */
  }
}

// The renderer asks once on load; the menu pushes every change after that.
ipcMain.handle('settings:get', () => settings);

// Dev-only: static module-import graph for the dep-graph window.
ipcMain.handle('dev:depGraph', () => buildDepGraph());

// ---------------------------------------------------------------------------
// Recent projects + preview thumbnails
// ---------------------------------------------------------------------------

// An entry keeps whatever else it was saved with; only `path` is relied on.
interface Recent {
  path: string;
  [key: string]: unknown;
}

const recentsFile = (): string => path.join(app.getPath('userData'), 'recents.json');

function isRecent(value: unknown): value is Recent {
  return isRecord(value) && typeof value['path'] === 'string';
}

function readRecents(): Recent[] {
  try {
    const list: unknown = JSON.parse(fs.readFileSync(recentsFile(), 'utf8'));
    return Array.isArray(list) ? list.filter(isRecent) : [];
  } catch {
    return [];
  }
}

function writeRecents(list: Recent[]): void {
  try {
    fs.writeFileSync(recentsFile(), JSON.stringify(list, null, 2), 'utf8');
  } catch {
    /* non-fatal */
  }
}

ipcMain.handle('recents:list', async () => {
  // Drop entries whose folder is gone or no longer looks like an Astro project.
  const list = readRecents().filter((r) => {
    try {
      return fs.existsSync(r.path) && isAstroProject(r.path);
    } catch {
      return false;
    }
  });
  const userData = app.getPath('userData');
  return list.map((r) => {
    // `stale` compares the picture against the files it was taken from, so a
    // project edited in another editor — or by a teammate, through git — says
    // so on the card instead of showing last month's homepage as if it were
    // today's.
    let stale = true;
    let thumb: string | null = null;
    try {
      thumb = thumbs.readThumb(userData, r.path);
      stale = thumbs.isStale(userData, r.path);
    } catch {
      /* card renders a placeholder */
    }
    return { ...r, thumb, stale: !!stale, canRefresh: hasDependencies(r.path) };
  });
});

// Astro has to be installed for a page to be rendered at all; without it the
// card can only offer to open the project.
function hasDependencies(projectPath: string): boolean {
  const binName = isWin ? 'astro.cmd' : 'astro';
  return fs.existsSync(path.join(projectPath, 'node_modules', '.bin', binName));
}

// The one argument the recents channels take: a project path, from the renderer.
function parseProjectPath(value: unknown): string {
  if (typeof value !== 'string' || !value) throw new TypeError('Expected a project path.');
  return value;
}

ipcMain.handle('recents:add', async (_e, arg: unknown) => {
  const projectPath = parseProjectPath(arg);
  // loadProject records the recent then scans. Identity has to be set here,
  // before scan and watch run — those handlers must not write it.
  setProjectRoot(projectPath);
  const list = readRecents().filter((r) => r.path !== projectPath);
  list.unshift({
    path: projectPath,
    name: path.basename(projectPath),
    openedAt: Date.now(),
  });
  writeRecents(list.slice(0, 12));
  return { ok: true };
});

ipcMain.handle('recents:remove', async (_e, arg: unknown) => {
  const projectPath = parseProjectPath(arg);
  writeRecents(readRecents().filter((r) => r.path !== projectPath));
  // The picture and the note about when it was taken both go.
  thumbs.forget(app.getPath('userData'), projectPath);
  return { ok: true };
});

// The project's home page, rendered on its own and photographed from the top.
//
// Entirely apart from Dev server's own canvas slot: a temporary server is
// started for the photograph, used, and stopped again, whether or not the
// project happens to be the one currently open — which is what makes "the
// site as it is now" true for a project that was last edited somewhere else
// entirely.
let capturing: Promise<CaptureResult> | null = null; // one at a time: each capture is a browser and a server

async function captureThumb(projectPath: string, knownUrl: string | null): Promise<CaptureResult> {
  if (capturing) await capturing.catch(() => {});
  capturing = doCaptureThumb(projectPath, knownUrl);
  try {
    return await capturing;
  } finally {
    capturing = null;
  }
}

// `knownUrl` is a courtesy from a caller that already has a live server up
// for this project — the canvas, handed over by the renderer rather than
// read off Dev server's own state, so the host still never inspects that
// slot. Used when it is still answering; otherwise a temporary server is
// spun up the usual way.
async function doCaptureThumb(projectPath: string, knownUrl: string | null): Promise<CaptureResult> {
  const userData = app.getPath('userData');
  if (knownUrl && (await serverAlive(knownUrl))) {
    return thumbs.capture(userData, projectPath, knownUrl + '/');
  }
  if (!hasDependencies(projectPath)) {
    return { ok: false, error: 'This project has no dependencies installed yet.' };
  }
  return withTemporaryServer(projectPath, (url) => thumbs.capture(userData, projectPath, url + '/'));
}

// A dev server for a project that is not open, entirely apart from Dev
// server's own canvas slot: a thumbnail must not disturb what the editor is
// showing, and the host does not inspect that slot to try to reuse it. The
// project's own config is used rather than the app's generated one — the
// picture is of the site, not of the canvas.
async function withTemporaryServer(
  projectPath: string,
  fn: (url: string) => Promise<CaptureResult>
): Promise<CaptureResult> {
  const binName = isWin ? 'astro.cmd' : 'astro';
  const localBin = path.join(projectPath, 'node_modules', '.bin', binName);
  const port = await findFreePort(4400 + Math.floor(Math.random() * 200));
  const [cmd, argv] = nodeCliCommand(localBin, [
    'dev',
    '--port',
    String(port),
    '--host',
    '127.0.0.1',
  ]);
  const proc = spawn(cmd, argv, {
    cwd: projectPath,
    shell: isWin && cmd === localBin,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  });
  let log = '';
  proc.stdout.on('data', (d: Buffer) => (log = (log + String(d)).slice(-4000)));
  proc.stderr.on('data', (d: Buffer) => (log = (log + String(d)).slice(-4000)));

  const url = `http://127.0.0.1:${port}`;
  const stop = () => {
    // Astro >= 7 forks the real server and the CLI exits, so killing what was
    // spawned is not enough — the CLI is asked to stop it, and the process
    // group is killed for the versions that do not fork.
    try {
      const [stopCmd, stopArgv] = nodeCliCommand(localBin, ['dev', 'stop']);
      execFile(stopCmd, stopArgv, { cwd: projectPath, timeout: 10000 }, () => {});
    } catch {
      /* best effort */
    }
    try {
      if (isWin) spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { shell: true });
      else if (proc.pid !== undefined) process.kill(-proc.pid, 'SIGTERM');
      else proc.kill('SIGTERM');
    } catch {
      try {
        proc.kill('SIGTERM');
      } catch {
        /* already gone */
      }
    }
  };

  try {
    const deadline = Date.now() + 45000;
    let up = false;
    while (Date.now() < deadline) {
      if (await serverAlive(url)) {
        up = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    if (!up) {
      return { ok: false, error: cleanDevLog(log) || 'the dev server did not start in time' };
    }
    return await fn(url);
  } finally {
    stop();
  }
}

const cleanDevLog = (text: string): string =>
  String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^\[?\d{1,2}:\d{2}/.test(l))
    .slice(-2)
    .join(' ')
    .slice(0, 300);

// Asked for by the start screen, for a card whose picture is out of date —
// and by the editor itself a few seconds after its own dev server comes up,
// passing that server's URL along so the picture doesn't cost a second Astro.
// The editor's own trigger is a background courtesy, not a request: skipped
// when the picture is already current, unlike an explicit click on the
// start screen, which always re-photographs.
// A bare project path (the start screen), or the editor's own request with the
// URL of a server it already has up.
interface RefreshThumbRequest {
  projectPath: string;
  knownUrl: string | null;
  background: boolean;
}

function parseRefreshThumbRequest(arg: unknown): RefreshThumbRequest {
  if (typeof arg === 'string') return { projectPath: parseProjectPath(arg), knownUrl: null, background: false };
  if (!isRecord(arg)) throw new TypeError('Expected a project path or a refresh request.');
  const url = arg['url'];
  return {
    projectPath: parseProjectPath(arg['projectPath']),
    knownUrl: typeof url === 'string' && url ? url : null,
    background: !!arg['background'],
  };
}

ipcMain.handle('recents:refreshThumb', async (_e, arg: unknown) => {
  const { projectPath, knownUrl, background } = parseRefreshThumbRequest(arg);
  const userData = app.getPath('userData');
  if (background && !thumbs.isStale(userData, projectPath)) {
    return { ok: true, thumb: thumbs.readThumb(userData, projectPath), stale: false };
  }
  const result = await captureThumb(projectPath, knownUrl);
  return { ...result, thumb: thumbs.readThumb(userData, projectPath), stale: thumbs.isStale(userData, projectPath) };
});

// ---------------------------------------------------------------------------
// Project IPC
// ---------------------------------------------------------------------------

ipcMain.handle('project:openDialog', async () => {
  const result = await showOpenDialog({
    title: 'Open an Astro project',
    properties: ['openDirectory'],
  });
  const dir = result.filePaths[0];
  if (result.canceled || dir === undefined) return { canceled: true };
  if (!isAstroProject(dir)) {
    return { canceled: false, error: 'That folder does not look like an Astro project (no astro dependency or astro.config found).' };
  }
  return { canceled: false, projectPath: dir };
});

ipcMain.handle('project:newDialog', async () => {
  const result = await showOpenDialog({
    title: 'Choose an empty folder for the new project',
    properties: ['openDirectory', 'createDirectory'],
  });
  const dir = result.filePaths[0];
  if (result.canceled || dir === undefined) return { canceled: true };
  const entries = fs.readdirSync(dir).filter((f) => !f.startsWith('.'));
  if (entries.length > 0) {
    return { canceled: false, error: 'That folder is not empty. Choose or create an empty folder for the new project.' };
  }
  return { canceled: false, projectPath: dir };
});

// A folder to put a new project IN, rather than the project's own folder: the
// starter arrives as a directory of its own, named by the user.
ipcMain.handle('project:parentDialog', async () => {
  const result = await showOpenDialog({
    title: 'Choose where the site should go',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  return { canceled: false, parentPath: result.filePaths[0] };
});

// ---------------------------------------------------------------------------
// Copy Selection (⇧⌘C)
//
// What the canvas has selected, as the editing-hierarchy trail that leads to
// it: the page, then the instance of each component drilled into, then the
// node itself — each entry a `<file>:<lines>` pointer. Pasted into an AI chat
// that can read the project, that trail is the one thing it can't work out for
// itself.
//
// Resolved on demand from the keys the renderer hands over, so nothing is
// stored here and nothing is written to the user's project.
// ---------------------------------------------------------------------------

// Turns "<file>#<path>" node keys into "<file>:<line>" / "<file>:<from>-<to>"
// pointers, project-relative. Returns null when there's nothing to point at.
interface SelectionState {
  projectPath: string;
  keys: unknown[];
}

function parseSelectionState(value: unknown): SelectionState | null {
  if (!isRecord(value)) return null;
  const { projectPath, keys } = value;
  if (typeof projectPath !== 'string' || !projectPath || !Array.isArray(keys)) return null;
  return { projectPath, keys };
}

function selectionTrail({ projectPath, keys }: SelectionState): string[] | null {
  const root = path.resolve(projectPath);
  const trail: string[] = [];
  for (const key of keys) {
    if (typeof key !== 'string') continue;
    const hash = key.indexOf('#');
    if (hash === -1) continue;
    // The key's file half is renderer input; keep it inside the project.
    const abs = path.resolve(root, key.slice(0, hash));
    if (abs !== root && !abs.startsWith(root + path.sep)) continue;
    const at = locateSelection(abs, key.slice(hash + 1));
    if (!at) continue;
    const file = toPosix(path.relative(root, at.file));
    if (at.startLine == null) trail.push(file);
    else if (at.startLine === at.endLine) trail.push(`${file}:${at.startLine}`);
    else trail.push(`${file}:${at.startLine}-${at.endLine}`);
  }
  return trail.length ? trail : null;
}

ipcMain.handle('selection:copy', async (_e, state: unknown) => {
  const parsed = parseSelectionState(state);
  const trail = parsed && selectionTrail(parsed);
  if (!trail) return { ok: false };
  clipboard.writeText(trail.join('\n'));
  return { ok: true, count: trail.length };
});

// Only web links leave the app; anything else is dropped.
function parseExternalUrl(value: unknown): string | null {
  return typeof value === 'string' && /^https?:\/\//.test(value) ? value : null;
}

ipcMain.handle('shell:openExternal', async (_e, arg: unknown) => {
  const url = parseExternalUrl(arg);
  if (url) void shell.openExternal(url);
  return { ok: true };
});
