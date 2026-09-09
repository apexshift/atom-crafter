// Project on disk — create and install.
//
// Welcome-screen create (`project:createAstro`, `project:createStarter`,
// `project:scaffold`) runs with identity `null`: nothing is open yet, so
// these never touch `projectRoot()` and never stamp one. `install()` is the
// other half — installing into the *open* project, exported for Dev server
// to call when it finds `node_modules` missing or incomplete.
//
// Scan, classes, cms, src, and component handles stay on the host until a
// later ticket folds them into this module.

const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const { ensureToolPath } = require('./run');
const { scaffoldProject } = require('./scaffold');
const { createStarter: buildStarter } = require('./starter');

const isWin = process.platform === 'win32';

/** @type {(channel: string, payload?: unknown) => void} */
let send = () => {};
/** @type {() => string | null} */
let projectRoot = () => null;

// Root the caller can trust — install() throws rather than fake a
// welcome-screen empty shape when nothing is open.
function requireRoot() {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

// Guards two creates from racing each other's file writes. Not consulted by
// install(): two calls to it while one is already running share the one
// child instead of throwing.
let creating = false;
// The child presently doing the create's own work (npm create-astro, or the
// post-create package install) — cleanup kills it without asking who owns
// it or what project it belongs to.
let createChild = null;

// A project install in flight, kept so a second install() call while one is
// already running awaits the same child instead of racing it over the same
// node_modules.
let installInFlight = null; // { proc, promise }

function detectPackageManager(dir) {
  if (fs.existsSync(path.join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(dir, 'yarn.lock'))) return 'yarn';
  if (fs.existsSync(path.join(dir, 'bun.lockb')) || fs.existsSync(path.join(dir, 'bun.lock')))
    return 'bun';
  return 'npm';
}

// The `npm install` (or pnpm/yarn/bun) child itself. Used both by install()
// against the open project and by the create flows against a folder that has
// no identity yet — the caller decides what `dir` means, this only runs the
// command and hands back the child so it can be tracked.
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000;

function spawnDependencyInstall(dir) {
  ensureToolPath(); // npm/pnpm/yarn/bun are Node shims — same PATH problem as astro
  const pm = detectPackageManager(dir);
  send('progress', { message: `Installing dependencies (${pm} install)…` });
  const args = pm === 'npm' ? ['install', '--no-audit', '--no-fund'] : ['install'];
  const proc = spawn(isWin ? `${pm}.cmd` : pm, args, { cwd: dir, shell: isWin });
  const promise = new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killChild(proc);
    }, INSTALL_TIMEOUT_MS);
    proc.stdout?.on('data', (d) => (stdout += d));
    proc.stderr?.on('data', (d) => (stderr += d));
    proc.on('error', (err) => {
      clearTimeout(timer);
      if (err?.code === 'ENOENT') {
        reject(
          new Error(
            `This project uses ${pm} (found its lockfile), but ${pm} is not installed. Install it and try again.`
          )
        );
      } else {
        reject(err);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`${pm} install timed out after ${INSTALL_TIMEOUT_MS / 60000} minutes.`));
      } else if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${pm} install failed: ${(stderr || stdout || '').slice(-400)}`));
      }
    });
  });
  return { proc, promise };
}

function killChild(proc) {
  if (!proc) return;
  try {
    if (isWin) spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { shell: true });
    else proc.kill('SIGTERM');
  } catch {
    /* already gone */
  }
}

async function withCreateGuard(fn) {
  if (creating) throw new Error('A project is already being created.');
  creating = true;
  try {
    return await fn();
  } finally {
    creating = false;
    createChild = null;
  }
}

/**
 * Installs into the open project. Throws without identity. Waits on (rather
 * than duplicates) an install already in flight — called directly here, and
 * by Dev server (still on the host, until #49) when `node_modules` is
 * missing or incomplete.
 */
async function install() {
  const root = requireRoot();
  if (installInFlight) {
    await installInFlight.promise;
    return { ok: true };
  }
  const { proc, promise } = spawnDependencyInstall(root);
  installInFlight = { proc, promise };
  try {
    await promise;
  } finally {
    if (installInFlight?.proc === proc) installInFlight = null;
  }
  return { ok: true };
}

/**
 * Called once at app ready. Binds the folder-creation handles and the
 * `project:install` adapter. Ignores `getWindow`; uses `send` and
 * `projectRoot()`.
 *
 * @param {{ send: Function, projectRoot: () => string|null, getWindow: Function }} bag
 */
function registerProject({ send: s, projectRoot: pr, getWindow: _getWindow }) {
  send = s;
  projectRoot = pr;

  // Runs the real `npm create astro@latest`, answering the questions the CLI
  // would ask interactively with the choices collected in the app's wizard.
  // Output is streamed to the renderer so the user sees the same progress the
  // terminal would show. The chosen folder is the cwd and "." the target, so
  // create-astro never has to guess a name from a parent directory.
  ipcMain.handle('project:createAstro', async (_e, opts) =>
    withCreateGuard(async () => {
      const { dir, template = 'basics', install: doInstall = true, git = true, ai = false } = opts || {};
      if (!dir || !fs.existsSync(dir)) throw new Error('Choose a folder for the new project first.');
      ensureToolPath(); // npm is a Node shim — same PATH problem as astro

      const args = [
        'create',
        'astro@latest',
        '.',
        '--',
        '--template',
        template,
        doInstall ? '--install' : '--no-install',
        git ? '--git' : '--no-git',
        ...(ai ? [] : ['--no-ai']),
        '--skip-houston',
        '--yes', // accept defaults for anything not covered above
      ];

      send('create:log', `> npm ${args.join(' ')}\n\n`);

      return new Promise((resolve, reject) => {
        let proc;
        try {
          proc = spawn(isWin ? 'npm.cmd' : 'npm', args, {
            cwd: dir,
            shell: isWin,
            env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', CI: '1' },
          });
        } catch (err) {
          reject(new Error(`Could not run npm: ${err.message}`));
          return;
        }
        createChild = proc;

        let tail = '';
        const onOut = (d) => {
          // create-astro animates with cursor moves and line clears; strip the
          // escape codes so the log pane reads as plain text.
          const text = d
            .toString()
            .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
            .replace(/\r/g, '\n');
          tail = (tail + text).slice(-4000);
          send('create:log', text);
        };
        proc.stdout.on('data', onOut);
        proc.stderr.on('data', onOut);
        proc.on('error', (err) => {
          reject(
            new Error(
              err.code === 'ENOENT'
                ? 'npm could not be found. Install Node.js (which includes npm) and try again.'
                : `Could not run npm: ${err.message}`
            )
          );
        });
        proc.on('exit', (code) => {
          if (code === 0) {
            // Sanity-check that a project actually landed.
            if (!fs.existsSync(path.join(dir, 'package.json'))) {
              reject(new Error(`create-astro finished but no package.json appeared.\n\n${tail}`));
              return;
            }
            resolve({ ok: true, installed: doInstall });
          } else {
            reject(new Error(`create-astro exited with code ${code}.\n\n${tail}`));
          }
        });
      });
    })
  );

  // Starting from a starter. The scaffolder, the first commit and the
  // package's name are in ./starter.js; what is here is the install that
  // follows and the log the wizard reads.
  ipcMain.handle('project:createStarter', async (_e, { starter = 'lumos', parentPath, name }) =>
    withCreateGuard(async () => {
      ensureToolPath(); // npm and git are both on the PATH the Dock does not have
      const result = await buildStarter({
        starter,
        parentPath,
        name,
        onLog: (text) => send('create:log', text),
      });
      send('create:log', '\n> installing dependencies\n');
      const { proc, promise } = spawnDependencyInstall(result.projectPath);
      createChild = proc;
      await promise;
      send('progress', { message: null });
      return result;
    })
  );

  ipcMain.handle('project:scaffold', async (_e, { dir, name }) =>
    withCreateGuard(async () => {
      scaffoldProject(dir, name);
      const { proc, promise } = spawnDependencyInstall(dir);
      createChild = proc;
      await promise;
      return { ok: true };
    })
  );

  // Thin adapter: identity, not the renderer's path, decides what gets
  // installed into.
  ipcMain.handle('project:install', async () => install());
}

/**
 * Host calls as part of cleanupAll(). Kills whatever create or install child
 * is in flight without consulting `projectRoot()` — a child for a project
 * already closed still has to die. Does not unbind IPC. Idempotent.
 */
function cleanupProject() {
  killChild(createChild);
  createChild = null;
  creating = false;
  killChild(installInFlight?.proc);
  installInFlight = null;
}

module.exports = { registerProject, cleanupProject, install };
