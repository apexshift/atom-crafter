/** @import { AvbBridge, Result, IpcError, IpcErrorCode } from '../src/ipc.ts' */

const {
  app,
  BrowserWindow,
  screen,
  ipcMain,
  dialog,
  shell,
  Menu,
  protocol,
  net: enet,
  nativeImage,
  clipboard,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const {
  parsePage,
  locateSelection,
  resolveChunks,
  parsePropSchema,
  parseExtendsTag,
  parseSlots,
  defaultSlotInline,
  rootTag,
} = require('./astroParser');
const {
  findCollections,
  replaceCollection,
  readGeneral,
  writeGeneral,
  GENERAL,
} = require('./jsCollections');
const { aliasMap, importersOf, resolveImport } = require('./cmsRefs');
const thumbs = require('./thumbs');
const { openingBounds } = require('./windowBounds');
const { componentFile } = require('./componentFile');
const { componentUsage, instancesIn } = require('./componentUsage');
const { registerTerminalHandlers, cleanupTerminals } = require('./terminal');
const { registerWatch, cleanupWatch, markSelfWrite } = require('./watch');
const { registerGit, cleanupGit } = require('./git');
const { registerPages, cleanupPages } = require('./pages');
const { registerAssets, cleanupAssets } = require('./assets');
const { registerStyles, cleanupStyles } = require('./styles');
const { registerContent, cleanupContent } = require('./content');
const { registerProject, cleanupProject } = require('./project');
const { registerDev, cleanupDev, trailingSlash } = require('./dev');
const { nodeCliCommand } = require('./nodeBin');
const { findFreePort, serverAlive } = require('./netProbe');
const { assertInProject: sharedAssertInProject } = require('./assertInProject');
const { autoUpdater } = require('electron-updater');

let mainWindow = null;

// --- Dev reload ------------------------------------------------------------
// Only the renderer hot-reloads on its own (Vite). preload.js is re-read from
// disk on a window reload, but main.js and astroParser.js are bound into this
// process at require time and can only be picked up by starting over — which
// is what "Reload All Code" does. So the app relaunches itself, leaving the
// open project in a file for the next process to pick up (the supervisor
// re-spawns us with the same argv, so there's nothing to hand forward there),
// landing back where you were instead of on the welcome screen.
const isDev = !!process.env.VITE_DEV_SERVER_URL;
// Exiting with this asks scripts/dev-electron.mjs to start us again. Not
// app.relaunch(): `npm run dev` runs us under `concurrently -k`, so quitting
// would take the Vite server down with us and the new process would load a
// dead localhost:5173.
const RELAUNCH_CODE = 42;
const reopenFile = () => path.join(app.getPath('userData'), 'dev-reopen.json');

function relaunchApp() {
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

const ASSET_SCHEME = 'stacki-asset';
// Absolute path of the open project, or null. The host is the only writer.
let openProjectRoot = null;

// Must run before the app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: ASSET_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

function registerAssetProtocol() {
  protocol.handle(ASSET_SCHEME, (request) => {
    let abs;
    try {
      abs = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return new Response(null, { status: 400 });
    }
    // stacki-asset://local/Users/… on posix, //local/C:/… on Windows.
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

async function serveFile(abs, request) {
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

const resource = (name) => path.join(__dirname, '..', 'resources', name);

// electron-builder stamps the icon onto packaged builds (build.mac.icon), but
// `npm run dev` runs the bare Electron binary, which shows its own icon in the
// Dock. Set it explicitly so dev looks like the real app. macOS takes the
// padded icon-dock.png; elsewhere the Dock isn't a thing and the window icon
// below covers it.
function setApplicationIcon() {
  if (process.platform !== 'darwin') return;
  const img = nativeImage.createFromPath(resource('icon-dock.png'));
  if (!img.isEmpty()) app.dock?.setIcon(img);
}

function createWindow() {
  // Opened filled: the display the pointer is on, minus what the OS keeps (see
  // windowBounds.js). The display under the pointer rather than the primary
  // one — on a laptop with a monitor beside it, the app should open where the
  // person is looking.
  let bounds;
  try {
    bounds = openingBounds(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea);
  } catch {
    // No display to ask about (a headless run, an unusual session): a laptop
    // sized window is a fine thing to fall back to.
    bounds = openingBounds({ width: 1480, height: 940 });
  }
  mainWindow = new BrowserWindow({
    ...bounds,
    title: 'Stacki',
    backgroundColor: '#111111',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    // Windows/Linux taskbar + window chrome; macOS uses the Dock icon above.
    icon: resource(process.platform === 'darwin' ? 'icon.icns' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // Run the preload in preview iframes too, so they can report their
      // page height for the canvas view (the preload guards what each
      // frame type gets).
      nodeIntegrationInSubFrames: true,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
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
function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      // Spelled out rather than `role: 'fileMenu'`, which takes no additions.
      // What that role provides is one item — Close Window on macOS, Quit
      // everywhere else — so the menu keeps exactly what it had, with the
      // update check above it.
      label: 'File',
      submenu: [
        {
          label: 'Interface Sounds',
          type: 'checkbox',
          checked: !!settings.sound,
          // The menu owns the setting: it is the only place it can be changed,
          // so the tick is the state rather than a copy of it.
          click: (item) => {
            settings = { ...settings, sound: item.checked };
            writeSettings();
            send('menu:sound', item.checked);
          },
        },
        { type: 'separator' },
        // Until now the only way out of a project was to close the app, and on
        // macOS closing the app is not what people think it is: the window goes
        // and the process stays, so coming back lands on the same project and
        // there is nothing to press that says otherwise.
        {
          label: 'Open Project…',
          accelerator: 'CmdOrCtrl+O',
          click: () => send('menu:openProject'),
        },
        {
          label: 'Close Project',
          accelerator: 'Shift+CmdOrCtrl+W',
          click: () => send('menu:closeProject'),
        },
        { type: 'separator' },
        { label: 'Check for Updates…', click: () => void checkForUpdatesFromMenu() },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => send('menu:undo') },
        { label: 'Redo', accelerator: 'Shift+CmdOrCtrl+Z', click: () => send('menu:redo') },
        { type: 'separator' },
        { role: 'cut' },
        { label: 'Copy', accelerator: 'CmdOrCtrl+C', click: () => send('menu:copy') },
        { label: 'Paste', accelerator: 'CmdOrCtrl+V', click: () => send('menu:paste') },
        { role: 'selectAll' },
        { type: 'separator' },
        {
          label: 'Copy Selection',
          accelerator: 'Shift+CmdOrCtrl+C',
          click: () => send('menu:copySelection'),
        },
        { label: 'Insert Element…', accelerator: 'CmdOrCtrl+E', click: () => send('menu:insert') },
      ],
    },
    // In dev ⌘R has to mean "restart the process". main.js, astroParser.js and
    // the rest of this side are bound in at require time, so the stock reload
    // repaints the renderer while silently going on running the old code —
    // the failure mode is an edit that appears to do nothing. The plain window
    // reload keeps its usual behaviour one item down. A packaged build has no
    // supervisor to restart it and no source to pick up, so it keeps the stock
    // menu.
    isDev
      ? {
          label: 'View',
          submenu: [
            { label: 'Reload All Code', accelerator: 'CmdOrCtrl+R', click: () => relaunchApp() },
            {
              label: 'Reload Window Only',
              accelerator: 'Shift+CmdOrCtrl+R',
              click: () => mainWindow?.webContents.reload(),
            },
            { type: 'separator' },
            { role: 'toggleDevTools' },
            { type: 'separator' },
            { role: 'resetZoom' },
            { role: 'zoomIn' },
            { role: 'zoomOut' },
            { type: 'separator' },
            { role: 'togglefullscreen' },
          ],
        }
      : { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// A project the app has been asked to open in the window it is about to load —
// set by `project:close` when somebody picks a different project, since letting
// go of one is done by reloading the window and the choice has to outlive that.
// Consumed on read.
let pendingProject = null;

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
  let p = null;
  try {
    p = JSON.parse(fs.readFileSync(reopenFile(), 'utf8'))?.path || null;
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

app.whenReady().then(() => {
  // Before the menu, which draws the sound item's tick from it.
  settings = readSettings();
  setApplicationIcon();
  registerAssetProtocol();
  buildMenu();
  createWindow();
  startAutoUpdateChecks();
  // Terminals open in the project the app has open — same reach as the asset
  // protocol, which is what `projectRoot()` already scopes.
  registerTerminalHandlers({ send, projectRoot, getWindow });
  registerWatch({ send, projectRoot, getWindow });
  registerGit({ send, projectRoot, getWindow });
  registerPages({ send, projectRoot, getWindow });
  registerAssets({ send, projectRoot, getWindow });
  registerStyles({ send, projectRoot, getWindow });
  registerContent({ send, projectRoot, getWindow });
  registerProject({ send, projectRoot, getWindow });
  registerDev({ send, projectRoot, getWindow });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Everything a project had running, let go of. The window reloads after this,
// which is the only way to be sure nothing of the last project is still being
// held — a page half-loaded, an undo stack, a watcher, a shell — and none of
// this survives the reload on its own: a pty outlives the window that opened
// it, and the dev server outlives everything.
ipcMain.handle('project:close', async (_e, next) => {
  pendingProject = typeof next === 'string' && next ? next : null;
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
function cleanupAll() {
  cleanupDev();
  cleanupTerminals();
  cleanupWatch();
  cleanupGit();
  cleanupPages();
  cleanupAssets();
  cleanupStyles();
  cleanupContent();
  cleanupProject();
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
// package.json. The appId must stay `com.stacki.editor` so installs from
// earlier versions upgrade in place instead of landing beside themselves.
// ---------------------------------------------------------------------------

const AUTO_UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
let autoUpdateInterval = null;
let autoUpdateCheckInFlight = false;
let autoUpdateErrorDialogShown = false;
// A check somebody asked for, rather than the scheduled one. It answers in a
// dialog either way, so the error handler below leaves the talking to it.
let manualUpdateCheck = false;

// Update-check failures the user can do nothing about, and so should never
// see a dialog for: they're offline, or a release is mid-publish and its
// channel file for this platform hasn't uploaded yet. Both resolve on their
// own by the next check.
function isExpectedAutoUpdateNetworkError(error) {
  const code = String(error?.code || '').toUpperCase();
  const message = String(error?.message || error || '').toLowerCase();

  // A release whose other platform published first: the channel file is
  // briefly absent, which surfaces as a 404 on latest-mac.yml / latest.yml.
  if (
    message.includes('cannot find latest') ||
    (message.includes('404') && message.includes('.yml'))
  ) {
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

function formatAutoUpdateError(error) {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

function logAutoUpdate(message, details) {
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

async function promptToInstallDownloadedUpdate(version) {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const { response } = await dialog.showMessageBox(parent, {
    type: 'info',
    title: 'Update Ready',
    buttons: ['Restart Now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    message: `Stacki ${version} has been downloaded.`,
    detail: 'Restart Stacki to install the update.',
  });

  if (response === 0) {
    stopDevServer();
    autoUpdater.quitAndInstall();
  }
}

function registerAutoUpdaterEvents() {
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
    autoUpdateErrorDialogShown = true;

    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    void dialog.showMessageBox(parent, {
      type: 'warning',
      title: 'Update Check Failed',
      message: 'Stacki could not check for updates.',
      // The raw error carries response headers and a stack trace; the full
      // text is in the log, so show the user only the first line.
      detail: `${formatAutoUpdateError(error).split('\n')[0].slice(0, 200)}\n\nStacki will try again later.`,
    });
  });
}

async function runAutoUpdateCheck() {
  if (!app.isPackaged || autoUpdateCheckInFlight) return;

  autoUpdateCheckInFlight = true;
  try {
    await autoUpdater.checkForUpdatesAndNotify();
  } catch (error) {
    if (!isExpectedAutoUpdateNetworkError(error)) {
      console.warn('Auto update check failed:', error);
    }
  } finally {
    autoUpdateCheckInFlight = false;
  }
}

// The File menu's own check. The scheduled one is deliberately silent — it
// logs, and speaks up only when there is something to install — but somebody
// who asks is owed an answer either way, "you already have the latest"
// included. Otherwise the menu item looks broken every time it works.
async function checkForUpdatesFromMenu() {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;

  // Nothing to check against: electron-updater reads the feed the installer
  // was built with, and a dev run has no installer. Saying so beats a check
  // that silently does nothing.
  if (!app.isPackaged) {
    await dialog.showMessageBox(parent, {
      type: 'info',
      title: 'Check for Updates',
      message: 'Updates are only checked in the installed app.',
      detail: `This is a development build (${app.getVersion()}), which updates when you rebuild it.`,
    });
    return;
  }

  if (autoUpdateCheckInFlight) {
    await dialog.showMessageBox(parent, {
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
      await dialog.showMessageBox(parent, {
        type: 'info',
        title: 'Update Available',
        message: `Stacki ${result.updateInfo?.version} is downloading.`,
        detail: 'You’ll be asked whether to restart once it has finished.',
      });
      return;
    }
    logAutoUpdate('Manual check found no update', { version: app.getVersion() });
    await dialog.showMessageBox(parent, {
      type: 'info',
      title: 'Check for Updates',
      message: `Stacki ${app.getVersion()} is the latest version.`,
    });
  } catch (error) {
    logAutoUpdate('Manual check failed', formatAutoUpdateError(error));
    await dialog.showMessageBox(parent, {
      type: 'warning',
      title: 'Check for Updates',
      // The raw error carries response headers and a stack; the log has all of
      // it, the dialog gets the first line.
      message: 'Stacki could not check for updates.',
      detail: formatAutoUpdateError(error).split('\n')[0].slice(0, 200),
    });
  } finally {
    autoUpdateCheckInFlight = false;
    manualUpdateCheck = false;
  }
}

function startAutoUpdateChecks() {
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

/**
 * Three-field bag every capability registers from. `run` is not a field;
 * PATH repair stays a host internal.
 *
 * @typedef {object} HostBag
 * @property {(channel: string, payload?: unknown) => void} send
 *   Posts to the editor. No-ops and does not throw when there is no window.
 * @property {() => string | null} projectRoot
 *   Absolute path of the open project, or null. Never relative.
 * @property {() => object | null} getWindow
 *   The editor window, or null.
 */

function getWindow() {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

function projectRoot() {
  if (openProjectRoot == null) return null;
  return path.isAbsolute(openProjectRoot) ? openProjectRoot : path.resolve(openProjectRoot);
}

function setProjectRoot(dir) {
  openProjectRoot = dir == null ? null : path.resolve(String(dir));
}

function send(channel, payload) {
  const win = getWindow();
  if (!win) return;
  win.webContents.send(channel, payload);
}

// The page formats Astro routes from a file: .astro, plus markdown when the
// project has the integration for it (.md always, .mdx via @astrojs/mdx).
// Kept as one place so discovery, routing and reading can't drift apart.
const PAGE_MD_RE = /\.mdx?$/i;

function listAstroFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      // Markdown only counts as a page. A .md under src/components isn't a
      // component, it's a README.
      else if (entry.name.endsWith('.astro') || (d.includes(`${path.sep}pages`) && PAGE_MD_RE.test(entry.name))) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out;
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function routeForPage(projectPath, pagePath) {
  const pagesDir = path.join(projectPath, 'src', 'pages');
  let rel = toPosix(path.relative(pagesDir, pagePath)).replace(/\.(astro|mdx?)$/i, '');
  if (rel === 'index') return '/';
  if (rel.endsWith('/index')) rel = rel.slice(0, -'/index'.length);
  return '/' + rel;
}

function isAstroProject(dir) {
  const pkgPath = path.join(dir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      if (deps.astro) return true;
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
const SETTINGS_DEFAULTS = { sound: false };
let settings = { ...SETTINGS_DEFAULTS };

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function readSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    return saved && typeof saved === 'object' ? { ...SETTINGS_DEFAULTS, ...saved } : { ...SETTINGS_DEFAULTS };
  } catch {
    return { ...SETTINGS_DEFAULTS };
  }
}

function writeSettings() {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2), 'utf8');
  } catch {
    /* non-fatal — the setting still holds for this run */
  }
}

// The renderer asks once on load; the menu pushes every change after that.
ipcMain.handle('settings:get', () => settings);

// ---------------------------------------------------------------------------
// Recent projects + preview thumbnails
// ---------------------------------------------------------------------------

const recentsFile = () => path.join(app.getPath('userData'), 'recents.json');

function readRecents() {
  try {
    const list = JSON.parse(fs.readFileSync(recentsFile(), 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeRecents(list) {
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
    let thumb = null;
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
function hasDependencies(projectPath) {
  const binName = isWin ? 'astro.cmd' : 'astro';
  return fs.existsSync(path.join(projectPath, 'node_modules', '.bin', binName));
}

ipcMain.handle('recents:add', async (_e, projectPath) => {
  // loadProject records the recent then scans. Identity has to be set here,
  // before scan and watch run — those handlers must not write it.
  if (projectPath) setProjectRoot(projectPath);
  const list = readRecents().filter((r) => r.path !== projectPath);
  list.unshift({
    path: projectPath,
    name: path.basename(projectPath),
    openedAt: Date.now(),
  });
  writeRecents(list.slice(0, 12));
  return { ok: true };
});

ipcMain.handle('recents:remove', async (_e, projectPath) => {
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
let capturing = null; // one at a time: each capture is a browser and a server

async function captureThumb(projectPath, knownUrl) {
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
async function doCaptureThumb(projectPath, knownUrl) {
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
async function withTemporaryServer(projectPath, fn) {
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
  proc.stdout.on('data', (d) => (log = (log + d).slice(-4000)));
  proc.stderr.on('data', (d) => (log = (log + d).slice(-4000)));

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
      else process.kill(-proc.pid, 'SIGTERM');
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

const cleanDevLog = (text) =>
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
ipcMain.handle('recents:refreshThumb', async (_e, arg) => {
  const projectPath = typeof arg === 'string' ? arg : arg?.projectPath;
  const knownUrl = typeof arg === 'string' ? null : arg?.url || null;
  const background = typeof arg === 'object' && !!arg?.background;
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
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open an Astro project',
    properties: ['openDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  const dir = result.filePaths[0];
  if (!isAstroProject(dir)) {
    return { canceled: false, error: 'That folder does not look like an Astro project (no astro dependency or astro.config found).' };
  }
  return { canceled: false, projectPath: dir };
});

ipcMain.handle('project:newDialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose an empty folder for the new project',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  const dir = result.filePaths[0];
  const entries = fs.readdirSync(dir).filter((f) => !f.startsWith('.'));
  if (entries.length > 0) {
    return { canceled: false, error: 'That folder is not empty. Choose or create an empty folder for the new project.' };
  }
  return { canceled: false, projectPath: dir };
});

// A folder to put a new project IN, rather than the project's own folder: the
// starter arrives as a directory of its own, named by the user.
ipcMain.handle('project:parentDialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose where the site should go',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  return { canceled: false, parentPath: result.filePaths[0] };
});

ipcMain.handle('project:hasNodeModules', async (_e, projectPath) => {
  return fs.existsSync(path.join(projectPath, 'node_modules'));
});

ipcMain.handle('project:scan', async (_e, projectPath) => {
  const src = path.join(projectPath, 'src');
  const pagesDir = path.join(src, 'pages');
  const layoutsDir = path.join(src, 'layouts');
  const componentsDir = path.join(src, 'components');

  const pages = listAstroFiles(pagesDir).map((p) => ({
    path: p,
    name: toPosix(path.relative(pagesDir, p)),
    route: routeForPage(projectPath, p),
  }));

  // Folders under src/pages (including empty ones) for the pages tree.
  const pageFolders = [];
  if (fs.existsSync(pagesDir)) {
    const walkDirs = (d) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const full = path.join(d, entry.name);
        pageFolders.push(toPosix(path.relative(pagesDir, full)));
        walkDirs(full);
      }
    };
    walkDirs(pagesDir);
  }

  // `folder` groups these in the components panel. Layouts are relative to
  // src, so they read as the folder they're actually in ("layouts", or
  // "layouts/marketing"); components are relative to src/components, whose
  // own root is the ungrouped case.
  const layouts = listAstroFiles(layoutsDir).map((p) => ({
    path: p,
    name: path.basename(p, '.astro'),
    folder: toPosix(path.relative(src, path.dirname(p))),
    isLayout: true,
    ...safeSchema(p, projectPath),
  }));

  const components = listAstroFiles(componentsDir).map((p) => ({
    path: p,
    name: path.basename(p, '.astro'),
    folder: toPosix(path.relative(componentsDir, path.dirname(p))),
    ...safeSchema(p, projectPath),
  }));

  // Instance counts: how often each component is used across every .astro
  // file in src (pages, layouts, and other components).
  const allSources = listAstroFiles(src).map((file) => {
    try {
      return { file, text: fs.readFileSync(file, 'utf8') };
    } catch {
      return { file, text: '' };
    }
  });
  // Layouts are counted too: they show up in the palette alongside
  // components, so the instance line has to mean the same thing for both.
  // Counted by the same function the "where is it used" list counts with —
  // when the number and the list disagree, nothing says which one is wrong.
  // That function counts under the name each FILE imports it as: a layout
  // imported as `Layout` is never written `<BaseLayout>`, and counting the
  // filename found none of them.
  const importAliases = aliasMap(projectPath);
  for (const comp of [...components, ...layouts]) {
    comp.instances = allSources.reduce(
      (n, { file, text }) =>
        n +
        (path.resolve(file) === path.resolve(comp.path)
          ? 0 // a file is not one of its own users
          : instancesIn(text, { file, targetPath: comp.path, name: comp.name, aliases: importAliases })),
      0
    );
  }

  return { pages, layouts, components, pageFolders, trailingSlash: trailingSlash() };
});

// Every CSS class name used anywhere under src/ — class attributes in markup
// plus selectors in stylesheets and <style> blocks — for the class-prop
// autocomplete in the props panel.
ipcMain.handle('project:classes', async (_e, projectPath) => {
  const out = new Set();
  const exts = /\.(astro|css|scss|less|html|jsx|tsx|js|ts|vue|svelte)$/i;
  const files = [];
  const walk = (d) => {
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (exts.test(e.name)) files.push(full);
    }
  };
  walk(path.join(projectPath, 'src'));

  const addCssClasses = (css) => {
    const re = /(?:^|[\s,{>~+()])\.(-?[A-Za-z_][A-Za-z0-9_-]*)/g;
    let m;
    while ((m = re.exec(css)) !== null) out.add(m[1]);
  };
  for (const f of files) {
    let content;
    try {
      content = fs.readFileSync(f, 'utf8');
    } catch {
      continue;
    }
    if (/\.(css|scss|less)$/i.test(f)) {
      addCssClasses(content);
      continue;
    }
    const attrRe = /class(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = attrRe.exec(content)) !== null) {
      for (const t of (m[1] ?? m[2] ?? '').split(/\s+/)) if (t) out.add(t);
    }
    const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
    let sm;
    while ((sm = styleRe.exec(content)) !== null) addCssClasses(sm[1]);
  }
  return [...out].sort();
});

// The declaration text for every type this file imports, so `type Props =
// SeoProps` can be read when SeoProps lives in types.ts. One level deep and
// only within the project — enough for the shape components actually use,
// without turning this into a type checker.
function importedTypes(source, filePath, projectPath) {
  const fm = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return '';
  const out = [];
  const seen = new Set();
  // `import type { A, B } from '…'`, `import { type A } from '…'`, and the
  // default form — a type-only import is the common way to write this, but a
  // plain `import { X }` of a type is legal too.
  const re = /import\s+(?:type\s+)?(\{[^}]*\}|[\w$]+)\s*from\s*['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(fm[1])) !== null) {
    const names = m[1]
      .replace(/[{}]/g, '')
      .split(',')
      .map((n) => n.replace(/\btype\b/, '').split(/\s+as\s+/)[0].trim())
      .filter(Boolean);
    if (!names.length) continue;
    const target = resolveImportPath(projectPath, filePath, m[2]);
    if (!target || seen.has(target) || target.endsWith('.astro')) continue;
    seen.add(target);
    let text;
    try {
      text = fs.readFileSync(target, 'utf8');
    } catch {
      continue;
    }
    // Only the declarations that were actually imported, so an unrelated type
    // in the same file can't shadow one the component declares itself.
    for (const name of names) {
      const decl = new RegExp(
        `(?:^|\n)\\s*(?:export\\s+)?(?:type|interface)\\s+${name.replace(/[^\w$]/g, '')}\\b`
      ).exec(text);
      if (!decl) continue;
      const from = decl.index;
      // To the end of the declaration: an interface ends at its closing brace,
      // a type alias at the semicolon that closes it.
      let depth = 0;
      let end = text.length;
      for (let i = from; i < text.length; i++) {
        const c = text[i];
        if ('{(['.includes(c)) depth++;
        else if ('})]'.includes(c)) {
          depth--;
          if (depth === 0 && /\{/.test(text.slice(from, i))) { end = i + 1; break; }
        } else if (c === ';' && depth === 0 && from !== i) { end = i + 1; break; }
      }
      out.push(text.slice(from, end));
    }
  }
  return out.join('\n');
}

function safeSchema(filePath, projectPath) {
  try {
    const source = fs.readFileSync(filePath, 'utf8');
    const schema = parsePropSchema(source, importedTypes(source, filePath, projectPath));
    resolveIdentifierDefaults(schema, source, filePath, projectPath);
    return {
      schema,
      extendsTag: parseExtendsTag(source),
      slots: parseSlots(source),
      // Where that default slot sits decides whether a fresh instance
      // arrives holding a word or empty — see defaultSlotInline.
      slotText: defaultSlotInline(source),
      // The HTML tag it renders as, so nesting rules apply through a
      // component the same way they do through a plain element.
      renderTag: rootTag(source),
      // A `...rest` spread on Astro.props means the component forwards
      // arbitrary attributes — the UI offers a free-form Attributes section.
      // Anchored to the end of the destructure rather than scanning forward
      // from its `{`: a rest element is always last, and looking forward
      // tripped over any `}` in front of it (`containerAttrs = {}, ...rest`).
      // The optional `: Type` covers an annotated destructure.
      hasRest: /\.\.\.\s*\w+\s*\}\s*(?::[^=]+)?=\s*Astro\.props/.test(source),
    };
  } catch {
    return { schema: [], extendsTag: null, slots: [], slotText: false, renderTag: null, hasRest: false };
  }
}

// ---------------------------------------------------------------------------
// Prop-default resolution: a default like `SITE_TITLE` is often an identifier
// imported from another module (or a local const in the frontmatter). Follow
// it to its literal value so the UI shows the real default.
// ---------------------------------------------------------------------------

function literalValue(raw) {
  if (raw === undefined) return undefined;
  const s = raw.trim();
  if (/^(true|false)$/.test(s)) return s === 'true';
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  // Strings, including template literals without interpolation.
  if (/^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`$]*`)$/s.test(s)) {
    return s.slice(1, -1).replace(/\\(['"`\\])/g, '$1');
  }
  return undefined;
}

// Finds `export const NAME = <literal>` (or let/var, optional type note).
function constLiteralIn(code, name) {
  const re = new RegExp(
    `(?:^|\\n)\\s*(?:export\\s+)?(?:const|let|var)\\s+${name}\\s*(?::[^=\\n]+)?=\\s*` +
      '("(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\'|`[^`$]*`|-?\\d+(?:\\.\\d+)?|true|false)'
  );
  const m = code.match(re);
  return m ? literalValue(m[1]) : undefined;
}

// Finds which module a named import binds `name` from: {orig, spec}.
function findNamedImport(code, name) {
  const re = /import\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    for (const part of m[1].split(',')) {
      const seg = part.trim().replace(/^type\s+/, '');
      if (!seg) continue;
      const asMatch = seg.match(/^([\w$]+)\s+as\s+([\w$]+)$/);
      const orig = asMatch ? asMatch[1] : seg;
      const local = asMatch ? asMatch[2] : seg;
      if (local === name) return { orig, spec: m[2] };
    }
  }
  return null;
}

function resolveModuleFile(spec, fromFile, projectPath) {
  let base;
  if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec);
  else if (spec.startsWith('@/') || spec.startsWith('~/')) {
    base = path.join(projectPath, 'src', spec.slice(2));
  } else if (spec.startsWith('src/')) base = path.join(projectPath, spec);
  else return null;
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.mts`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.js'),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

function resolveIdentifierDefaults(schema, source, filePath, projectPath) {
  for (const field of schema) {
    if (!field.defaultExpr) continue;
    const ident = String(field.default).trim();
    if (!/^[A-Za-z_$][\w$]*$/.test(ident)) continue;
    // Local const in the component's own frontmatter first.
    let value = constLiteralIn(source, ident);
    if (value === undefined) {
      const imp = findNamedImport(source, ident);
      if (imp) {
        const file = resolveModuleFile(imp.spec, filePath, projectPath);
        if (file) {
          try {
            value = constLiteralIn(fs.readFileSync(file, 'utf8'), imp.orig);
          } catch {
            /* unreadable module — leave the identifier as-is */
          }
        }
      }
    }
    if (value !== undefined) {
      field.default = value;
      delete field.defaultExpr;
      if (field.type === 'other') {
        field.type =
          typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string';
      }
    }
  }
}

// ---------------------------------------------------------------------------
// CMS — JSON data files under src/ edited as collections
// ---------------------------------------------------------------------------

const MAX_CMS_BYTES = 2 * 1024 * 1024;
// Config files that happen to live in src/ aren't content.
const CMS_SKIP = /^(tsconfig|jsconfig|package|package-lock|env\.d)\.json$/i;

// How a page's frontmatter is scanned: no exports there, and a list of plain
// strings is the content itself rather than a constant.
const PAGE_SCAN = { requireExport: false, allowPlainLists: true };

const isAstroRel = (rel) => /\.astro$/i.test(String(rel || ''));

// The frontmatter's own span, so a page's data can be read and written without
// the scanners ever seeing its markup.
function frontmatterSpan(source) {
  const open = /^---[ \t]*\r?\n/.exec(source);
  if (!open) return null;
  const start = open[0].length;
  const close = source.slice(start).search(/\r?\n---[ \t]*(\r?\n|$)/);
  if (close === -1) return null;
  return { start, end: start + close };
}

function frontmatterOf(source) {
  const span = frontmatterSpan(source);
  return span ? source.slice(span.start, span.end) : null;
}

// A JS/TS collection is addressed as `path/to/file.ts#EXPORT_NAME` — the file
// holds several, so the export name picks which one. A page's frontmatter uses
// the same form: `pages/index.astro#rotatingWords`.
function splitCmsRel(rel) {
  const at = String(rel || '').lastIndexOf('#');
  return at === -1
    ? { fileRel: String(rel || ''), exportName: null }
    : { fileRel: String(rel).slice(0, at), exportName: String(rel).slice(at + 1) };
}

// Refuses paths that escape src/.
function cmsAbs(projectPath, rel) {
  const root = path.resolve(projectPath, 'src');
  const abs = path.resolve(root, rel || '');
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('Invalid data path');
  return abs;
}

// Every .json under src/, with its parsed contents. Files are small enough
// that parsing them all up front is cheaper than a round trip per collection,
// and it lets the panel show item counts without opening anything.
ipcMain.handle('cms:list', async (_e, projectPath) => {
  const root = path.join(projectPath, 'src');
  const files = [];
  if (!fs.existsSync(root)) return { files };
  const walk = (dir, rel) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      const entryRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, entryRel);
      } else if (/\.(ts|js|mjs|mts)$/i.test(entry.name) && !/\.d\.ts$/i.test(entry.name)) {
        // Exported record arrays edit like a JSON collection. They're grouped
        // under their file rather than their folder, since one file usually
        // holds several and the folder alone wouldn't tell them apart.
        let source = '';
        try {
          if (fs.statSync(full).size > MAX_CMS_BYTES) continue;
          source = fs.readFileSync(full, 'utf8');
        } catch {
          continue;
        }
        if (!/export\s+const\s+[A-Za-z_$][\w$]*\s*(?::[^=]+)?=\s*\[/.test(source)) continue;
        // Single values (site name, url, a count) have no rows to repeat, so
        // they ride together as one "General" record at the top of the file's
        // group rather than being invisible.
        const general = readGeneral(source);
        if (general) {
          files.push({
            rel: `${entryRel}#${GENERAL}`,
            name: 'General',
            dir: entryRel,
            abs: full,
            fromFile: true,
            data: general,
          });
        }
        for (const col of findCollections(source)) {
          if (!col.data) continue; // computed contents — nothing safe to write back
          files.push({
            rel: `${entryRel}#${col.name}`,
            name: col.name,
            dir: entryRel, // the file is the group
            abs: full,
            fromFile: true,
            data: col.data,
          });
        }
      } else if (/\.astro$/i.test(entry.name)) {
        // A page's own data — the lists and values declared in its
        // frontmatter — edits like any other collection, grouped under the
        // page. Nothing is exported there, and a list of plain strings is
        // content rather than a constant, so the scan is told both.
        let source = '';
        try {
          if (fs.statSync(full).size > MAX_CMS_BYTES) continue;
          source = fs.readFileSync(full, 'utf8');
        } catch {
          continue;
        }
        const body = frontmatterOf(source);
        if (!body) continue;
        // Single values ride together as one "General" record, the same way a
        // data file's do.
        const general = readGeneral(body, PAGE_SCAN);
        if (general) {
          files.push({
            rel: `${entryRel}#${GENERAL}`,
            name: 'General',
            dir: entryRel,
            abs: full,
            fromFile: true,
            fromPage: true,
            data: general,
          });
        }
        for (const col of findCollections(body, PAGE_SCAN)) {
          if (!col.data) continue;
          files.push({
            rel: `${entryRel}#${col.name}`,
            name: col.name,
            dir: entryRel,
            abs: full,
            fromFile: true,
            fromPage: true,
            data: col.data,
          });
        }
      } else if (/\.json$/i.test(entry.name) && !CMS_SKIP.test(entry.name)) {
        const file = { rel: entryRel, name: entry.name, dir: rel, abs: full };
        try {
          const stat = fs.statSync(full);
          file.size = stat.size;
          if (stat.size > MAX_CMS_BYTES) {
            file.error = 'This file is too large to edit here (over 2 MB).';
          } else {
            file.data = JSON.parse(fs.readFileSync(full, 'utf8'));
          }
        } catch (err) {
          file.error = `Not valid JSON — ${String(err.message || err).replace(/\s+in JSON.*$/, '')}`;
        }
        files.push(file);
      }
    }
  };
  walk(root, '');
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  return { files };
});

ipcMain.handle('cms:read', async (_e, { projectPath, rel }) => {
  const { fileRel, exportName } = splitCmsRel(rel);
  const abs = cmsAbs(projectPath, fileRel);
  if (!exportName) return { data: JSON.parse(fs.readFileSync(abs, 'utf8')) };
  const file = fs.readFileSync(abs, 'utf8');
  // A page's data lives in its frontmatter; everything below it is markup the
  // scanners must never see.
  const page = isAstroRel(fileRel);
  const source = page ? frontmatterOf(file) : file;
  if (source == null) throw new Error(`src/${fileRel} has no frontmatter.`);
  const scan = page ? PAGE_SCAN : undefined;
  if (exportName === GENERAL) {
    const general = readGeneral(source, scan);
    if (!general) throw new Error(`src/${fileRel} has no single values left to edit.`);
    return { data: general };
  }
  const col = findCollections(source, scan).find((c) => c.name === exportName);
  if (!col) {
    throw new Error(
      page
        ? `${exportName} is no longer declared in src/${fileRel}.`
        : `${exportName} is no longer exported from src/${fileRel}.`
    );
  }
  if (!col.data) throw new Error(`${exportName} isn't plain data — ${col.reason}.`);
  return { data: col.data };
});

// Writes the collection back, matching the file's existing indentation so
// the diff stays limited to what the user actually changed.
ipcMain.handle('cms:write', async (_e, { projectPath, rel, data }) => {
  const { fileRel, exportName } = splitCmsRel(rel);
  if (exportName) {
    const abs = cmsAbs(projectPath, fileRel);
    if (!fs.existsSync(abs)) throw new Error(`src/${fileRel} no longer exists.`);
    // Only the edited span is rewritten — imports, comments and the file's
    // other exports are left exactly as they were.
    const file = fs.readFileSync(abs, 'utf8');
    // Only the frontmatter is handed to the writer for a page, and only its
    // span is spliced back — the markup below is never re-serialized.
    const page = isAstroRel(fileRel);
    const span = page ? frontmatterSpan(file) : null;
    if (page && !span) throw new Error(`src/${fileRel} has no frontmatter.`);
    const source = page ? file.slice(span.start, span.end) : file;
    const scan = page ? PAGE_SCAN : undefined;
    const written =
      exportName === GENERAL
        ? writeGeneral(source, data && typeof data === 'object' && !Array.isArray(data) ? data : {}, scan)
        : replaceCollection(source, exportName, data, scan);
    if (written == null) throw new Error(`Couldn't write ${exportName} back into src/${fileRel}.`);
    const next = page ? file.slice(0, span.start) + written + file.slice(span.end) : written;
    markSelfWrite(abs);
    fs.writeFileSync(abs, next, 'utf8');
    // Editing a page's own frontmatter changes a file the editor may have
    // open. Our writes are invisible to the watcher, so say so directly —
    // otherwise the model would keep the old data and write it back over this.
    if (page) send('fs:changed', { files: [abs] });
    return { ok: true };
  }
  const abs = cmsAbs(projectPath, rel);
  // A save still in flight when the collection is deleted must not recreate
  // the file — the editor closes a moment after the delete lands.
  if (!fs.existsSync(abs)) throw new Error(`src/${rel} no longer exists.`);
  let indent = 2;
  let trailingNewline = true;
  const before = fs.readFileSync(abs, 'utf8');
  const match = before.match(/\n([ \t]+)\S/);
  if (match) indent = match[1] === '\t' ? '\t' : match[1].length;
  trailingNewline = /\n$/.test(before);
  markSelfWrite(abs);
  fs.writeFileSync(abs, JSON.stringify(data, null, indent) + (trailingNewline ? '\n' : ''), 'utf8');
  return { ok: true };
});

// New collections land in src/data/, the conventional home for Astro content
// that isn't a content collection.
ipcMain.handle('cms:create', async (_e, { projectPath, name }) => {
  const slug = String(name).trim().toLowerCase().replace(/\.json$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) throw new Error('Give the collection a name.');
  const rel = `data/${slug}.json`;
  const abs = cmsAbs(projectPath, rel);
  if (fs.existsSync(abs)) throw new Error(`src/${rel} already exists.`);
  markSelfWrite(abs);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, '[]\n', 'utf8');
  send('cms:changed', {});
  return { rel };
});

// A field's type is inferred from its values, which can't tell a phone number
// from a line of text — or anything at all from an empty field. Types the user
// picked explicitly are remembered here, keyed by collection and field path.
const cmsMetaPath = (projectPath) => path.join(projectPath, '.stacki', 'cms.json');

function readCmsMeta(projectPath) {
  try {
    return JSON.parse(fs.readFileSync(cmsMetaPath(projectPath), 'utf8'));
  } catch {
    return {};
  }
}

ipcMain.handle('cms:meta', async (_e, projectPath) => ({ meta: readCmsMeta(projectPath) }));

// Where an import in a page actually points. The tag name is only a local
// binding — `import Layout from '@/layouts/BaseLayout.astro'` renders as
// <Layout> — so drilling into a component has to follow the import, not the
// name.
ipcMain.handle('project:resolveImport', async (_e, { projectPath, fromFile, spec }) => ({
  path: resolveImport(projectPath, fromFile, spec),
}));

ipcMain.handle('cms:setMeta', async (_e, { projectPath, rel, fields }) => {
  const meta = readCmsMeta(projectPath);
  if (fields && Object.keys(fields).length) meta[rel] = fields;
  else delete meta[rel];
  const file = cmsMetaPath(projectPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(meta, null, 2) + '\n', 'utf8');
  return { ok: true };
});

// Deleting a collection rewrites the pages that imported it (see cmsRefs.js):
// the import becomes `const clients = []`, which leaves every
// `clients.map(...)` on the page working and rendering nothing.

ipcMain.handle('cms:usage', async (_e, { projectPath, rel }) => {
  const abs = cmsAbs(projectPath, splitCmsRel(rel).fileRel);
  return { files: importersOf(projectPath, abs).map((h) => h.rel) };
});

ipcMain.handle('cms:delete', async (_e, { projectPath, rel }) => {
  // An export shares its file with other code, so there's no file to trash and
  // removing the statement is a code edit, not a content one.
  if (splitCmsRel(rel).exportName) {
    throw new Error('This collection is an export inside a source file — remove it in code.');
  }
  const abs = cmsAbs(projectPath, rel);
  const hits = importersOf(projectPath, abs);
  for (const hit of hits) {
    markSelfWrite(hit.file);
    fs.writeFileSync(hit.file, hit.next, 'utf8');
  }
  await shell.trashItem(abs);
  const meta = readCmsMeta(projectPath);
  if (meta[rel]) {
    delete meta[rel];
    fs.writeFileSync(cmsMetaPath(projectPath), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  }
  send('cms:changed', {});
  // Our own writes are invisible to the watcher, so tell the app directly —
  // an open page holding the old import needs to reload.
  if (hits.length) send('fs:changed', { files: hits.map((h) => h.file) });
  return { ok: true, rewritten: hits.map((h) => h.rel) };
});

// Turn a piece of a page into a component of its own. The file is worked out
// in componentFile.js; writing it belongs here, with every other write.
ipcMain.handle('component:create', async (_e, opts) => {
  const { path: target, rel, text } = componentFile(opts);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  markSelfWrite(target);
  fs.writeFileSync(target, text, 'utf8');
  return { path: target, rel, name: opts.name };
});

// Which files hold instances of a component — the list behind the palette's
// "23 instances".
ipcMain.handle('component:usage', async (_e, { projectPath, name, exclude }) =>
  componentUsage({ projectPath, name, exclude })
);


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
function selectionTrail(state) {
  if (!state || !state.projectPath || !Array.isArray(state.keys)) return null;
  const root = path.resolve(state.projectPath);
  const trail = [];
  for (const key of state.keys) {
    const hash = typeof key === 'string' ? key.indexOf('#') : -1;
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

ipcMain.handle('selection:copy', async (_e, state) => {
  const trail = selectionTrail(state);
  if (!trail) return { ok: false };
  clipboard.writeText(trail.join('\n'));
  return { ok: true, count: trail.length };
});

// Same containment rule the asset protocol uses.
function assertInProject(filePath) {
  return sharedAssertInProject(filePath, openProjectRoot);
}

// ---------------------------------------------------------------------------
// Source files behind a symbol
// ---------------------------------------------------------------------------

// tsconfig/jsconfig `paths` for the open project, as [prefix, [targets]] with
// the trailing /* stripped. Astro's own config is extended, not read: only the
// project's aliases matter here, and those live in its own file.
function projectAliases(projectPath) {
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const file = path.join(projectPath, name);
    if (!fs.existsSync(file)) continue;
    try {
      // Config files allow comments and trailing commas; strip both rather
      // than pulling in a JSON5 parser for one field.
      const raw = fs
        .readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1')
        .replace(/,(\s*[}\]])/g, '$1');
      const json = JSON.parse(raw);
      const paths = json?.compilerOptions?.paths;
      if (!paths) continue;
      return Object.entries(paths).map(([k, v]) => [
        k.replace(/\*$/, ''),
        (Array.isArray(v) ? v : [v]).map((t) => String(t).replace(/\*$/, '')),
      ]);
    } catch {
      // A malformed config just means no aliases.
    }
  }
  return [];
}

const SRC_EXTS = ['', '.ts', '.js', '.mjs', '.mts', '.tsx', '.jsx', '.json', '.astro'];

function firstExisting(base) {
  for (const ext of SRC_EXTS) {
    const p = base + ext;
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  for (const ext of SRC_EXTS.slice(1)) {
    const p = path.join(base, 'index' + ext);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}

// The file an import specifier points at: relative paths, project aliases
// (`@/consts.ts`), and the usual extension guessing. Bare package names
// resolve to nothing — node_modules isn't the user's code to edit.
function resolveImportPath(projectPath, fromFile, spec) {
  const s = String(spec || '');
  if (!s) return null;
  if (s.startsWith('.')) {
    return firstExisting(path.resolve(path.dirname(fromFile), s));
  }
  for (const [prefix, targets] of projectAliases(projectPath)) {
    if (!prefix || !s.startsWith(prefix)) continue;
    const rest = s.slice(prefix.length);
    for (const target of targets) {
      const found = firstExisting(path.resolve(projectPath, target, rest));
      if (found) return found;
    }
  }
  if (s.startsWith('/')) return firstExisting(path.join(projectPath, s.slice(1)));
  return null;
}

// 1-based line of `name`'s top-level declaration, so the editor can open on it.
function declarationLine(text, name) {
  if (!name) return 0;
  const re = new RegExp(
    // `[ \t]*`, not `\s*`: with the m flag `\s` eats the newlines before the
    // declaration, and the match would start on a blank line above it.
    `^[ \\t]*(?:export\\s+)?(?:const|let|var|function|class)\\s+${String(name).replace(/[^\w$]/g, '')}\\b`,
    'm'
  );
  const m = re.exec(text);
  if (!m) return 0;
  return text.slice(0, m.index).split('\n').length;
}

// Opens the file an imported symbol comes from. `fromFile` is the file doing
// the importing, so relative specifiers resolve the way the bundler sees them.
ipcMain.handle('src:readSymbol', async (_e, { projectPath, fromFile, spec, name }) => {
  if (!projectPath || !fromFile) return { ok: false };
  const abs = resolveImportPath(projectPath, path.resolve(fromFile), spec);
  if (!abs) return { ok: false, reason: 'not-found' };
  assertInProject(abs);
  const stat = fs.statSync(abs);
  if (stat.size > MAX_EDITABLE_BYTES) return { ok: false, reason: 'too-large' };
  const text = fs.readFileSync(abs, 'utf8');
  return {
    ok: true,
    rel: path.relative(projectPath, abs),
    text,
    line: declarationLine(text, name),
  };
});

// Where an import points, as a project-relative path. Same resolution as
// src:readSymbol, but it never reads the file — the callers here are asking
// about images, and their bytes are none of this channel's business.
ipcMain.handle('src:resolvePath', async (_e, { projectPath, fromFile, spec }) => {
  if (!projectPath || !fromFile) return { ok: false };
  const abs = resolveImportPath(projectPath, path.resolve(fromFile), spec);
  if (!abs) return { ok: false };
  assertInProject(abs);
  return { ok: true, rel: toPosix(path.relative(projectPath, abs)) };
});

ipcMain.handle('src:readText', async (_e, { projectPath, rel }) => {
  const abs = assertInProject(path.resolve(projectPath, rel));
  return { text: fs.readFileSync(abs, 'utf8') };
});

ipcMain.handle('src:writeText', async (_e, { projectPath, rel, text }) => {
  const abs = assertInProject(path.resolve(projectPath, rel));
  markSelfWrite(abs);
  fs.writeFileSync(abs, text, 'utf8');
  return { ok: true };
});

ipcMain.handle('shell:openExternal', async (_e, url) => {
  if (/^https?:\/\//.test(url)) shell.openExternal(url);
  return { ok: true };
});
