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
// Electron runs the main process, the preload script and the morph client
// from their tsc emit under dist/, so the supervisor also owns the one
// `tsc -b --watch` that keeps all three emits current (one process, three
// root projects — see tsconfig.main.json, tsconfig.preload.json and
// tsconfig.morphClient.json). It is incremental and never cleans dist/, and it
// is passive: a recompile only rewrites files, it never restarts anything —
// "Reload All Code" and a window reload stay the only ways new code gets
// loaded. Electron starts once the watcher's first pass has finished, so it
// never runs a half-written emit.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import electron from 'electron';

const RELAUNCH_CODE = 42; // keep in sync with electron/main.ts
const args = process.argv.slice(2);
import { dirname, join } from 'node:path';
const _require = createRequire(import.meta.url);
const tscBin = join(dirname(_require.resolve('typescript/package.json')), 'bin', 'tsc');
let child = null;
let watcher = null;

// Resolves once the watcher reports the end of its first compile, errors or
// not — tsc still emits past type errors, and the terminal shows them.
function startWatcher() {
  return new Promise((resolve) => {
    const w = spawn(
      process.execPath,
      [tscBin, '-b', 'tsconfig.main.json', 'tsconfig.preload.json', 'tsconfig.morphClient.json', '--watch', '--preserveWatchOutput'],
      { stdio: ['ignore', 'pipe', 'inherit'] }
    );
    watcher = w;
    w.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      if (/Watching for file changes/.test(String(chunk))) resolve();
    });
    w.on('exit', (code) => {
      // Not one we stopped ourselves: say so, since edits stop landing.
      if (watcher === w) {
        watcher = null;
        console.error(`[dev] tsc watcher exited (${code}); main-process code will not recompile.`);
      }
      resolve();
    });
  });
}

function stopWatcher() {
  const w = watcher;
  watcher = null;
  w?.kill();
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
    // Mirror the child's fate so concurrently tears the rest down with us.
    stopWatcher();
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (child) child.kill(sig);
    else {
      stopWatcher();
      process.exit(0);
    }
  });
}

startWatcher().then(run);
