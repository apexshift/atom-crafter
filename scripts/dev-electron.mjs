// Dev supervisor for the Electron process.
//
// `npm run dev` runs Vite and Electron side by side under `concurrently -k`,
// which kills every command as soon as one exits. That makes app.relaunch()
// unusable for "Reload All Code": Electron quitting would take Vite down with
// it, and the relaunched process would find nothing at localhost:5173.
//
// So Electron runs under this instead. The supervisor is the long-lived
// command concurrently watches; Electron exiting with RELAUNCH_CODE just means
// "start me again", and Vite never notices. Any other exit code is a real
// quit and ends the supervisor too, so Ctrl+C still tears everything down.
//
// Three watchers run in parallel before Electron starts:
//
//   1. tsc -b --watch  (tsconfig.main.json)
//      Keeps the main process emit current.
//
//   2. vite build --config vite.preload.config.mjs --watch
//      Bundles electron/preload.ts + the electron/canvas/ engine into a single
//      dist/electron/preload.js.  Required because Electron 44 defaults to
//      sandbox: true, and a sandboxed preload cannot require() relative local
//      files — the preload must be a self-contained bundle.
//
//   3. vite build --config vite.morph.config.mjs --watch
//      Bundles electron/morphClient.ts + shared/canvasProtocol into one ESM
//      file so the preview iframe's virtual module has no relative imports
//      into AtomCrafter (#767). A tsc emit of morphClient would leave
//      `import … from '../shared/canvasProtocol.js'`, which Vite cannot
//      resolve from the Astro project root.
//
// All watchers must finish their first pass before Electron is spawned.
// After that, rebuilds happen incrementally; "Reload All Code" / window
// reload are still the only ways to pick up new main/preload code. Morph
// is re-read from disk on each virtual-module request.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import electron from 'electron';

const RELAUNCH_CODE = 42; // keep in sync with electron/main.ts
const args = process.argv.slice(2);
import { dirname, join } from 'node:path';
const _require = createRequire(import.meta.url);
const tscBin = join(dirname(_require.resolve('typescript/package.json')), 'bin', 'tsc');
// Same pattern as tsc: spawn the package CLI through node. pnpm does not
// put a `.bin/vite` next to the vite package (that path ENOENTs).
const viteBin = join(dirname(_require.resolve('vite/package.json')), 'bin', 'vite.js');
let child = null;
let tscWatcher = null;
/** @type {import('node:child_process').ChildProcess[]} */
let viteWatchers = [];

// Resolves once tsc reports the end of its first compile (errors or not —
// tsc still emits past type errors, and the terminal shows them).
function startTscWatcher() {
  return new Promise((resolve) => {
    const w = spawn(
      process.execPath,
      [tscBin, '-b', 'tsconfig.main.json', '--watch', '--preserveWatchOutput'],
      { stdio: ['ignore', 'pipe', 'inherit'] }
    );
    tscWatcher = w;
    w.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      if (/Watching for file changes/.test(String(chunk))) resolve();
    });
    w.on('error', (err) => {
      if (tscWatcher === w) {
        tscWatcher = null;
        console.error(`[dev] tsc watcher failed to start: ${err.message}`);
      }
      resolve();
    });
    w.on('exit', (code) => {
      if (tscWatcher === w) {
        tscWatcher = null;
        console.error(`[dev] tsc watcher exited (${code}); main-process code will not recompile.`);
      }
      resolve();
    });
  });
}

// Resolves once vite reports its first build pass is done.
// Vite prints "✓ built in" at the end of each build pass.
function startViteWatcher(configName, label) {
  return new Promise((resolve) => {
    const w = spawn(
      process.execPath,
      [viteBin, 'build', '--config', configName, '--watch'],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    viteWatchers.push(w);
    let resolved = false;
    const onData = (chunk) => {
      process.stdout.write(chunk);
      // Vite 8 prints "✓ built in Xms" after every successful build pass.
      if (!resolved && /built in/.test(String(chunk))) {
        resolved = true;
        resolve();
      }
    };
    w.stdout.on('data', onData);
    w.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
      // Also resolve on stderr in case vite writes the summary there.
      if (!resolved && /built in/.test(String(chunk))) {
        resolved = true;
        resolve();
      }
    });
    w.on('error', (err) => {
      viteWatchers = viteWatchers.filter((x) => x !== w);
      console.error(`[dev] vite ${label} watcher failed to start: ${err.message}`);
      resolve();
    });
    w.on('exit', (code) => {
      viteWatchers = viteWatchers.filter((x) => x !== w);
      console.error(`[dev] vite ${label} watcher exited (${code}); ${label} will not recompile.`);
      resolve();
    });
  });
}

function stopWatchers() {
  const t = tscWatcher; tscWatcher = null; t?.kill();
  const vs = viteWatchers; viteWatchers = [];
  for (const w of vs) w.kill();
}

function run() {
  child = spawn(electron, ['.', ...args], { stdio: 'inherit', env: process.env });
  child.on('exit', (code, signal) => {
    child = null;
    if (code === RELAUNCH_CODE) {
      console.log('[dev] reloading all code…');
      run();
      return;
    }
    stopWatchers();
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (child) child.kill(sig);
    else {
      stopWatchers();
      process.exit(0);
    }
  });
}

Promise.all([
  startTscWatcher(),
  startViteWatcher('vite.preload.config.mjs', 'preload'),
  startViteWatcher('vite.morph.config.mjs', 'morph'),
]).then(run);
