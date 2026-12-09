// Host internal: PATH repair and a PATH-aware execFile.
//
// Capabilities require this rather than patching process.env.PATH themselves.
// `run` is not a Host bag field.

import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFile, execFileSync, type ExecFileOptions } from 'node:child_process';

const isWin = process.platform === 'win32';

export interface RunResult {
  stdout: string;
  stderr: string;
}

export type RunOptions = ExecFileOptions & {
  timeout?: number;
};

// Interactive login shell, because that's the one that sources .zshrc/.bashrc
// where version managers put themselves. Marker-delimited so rc-file chatter
// around the value can't be mistaken for it.
function shellPathDirs(): string[] {
  // $SHELL is usually set even under launchd, but not always — the account's
  // registered login shell is the reliable source when it isn't.
  let shell: string | null | undefined = process.env['SHELL'];
  if (!shell) {
    try {
      shell = os.userInfo().shell || null;
    } catch {
      shell = null;
    }
  }
  if (!shell) return [];
  try {
    const out = execFileSync(shell, ['-ilc', 'printf "__ATOM__%s__ATOM__" "$PATH"'], {
      encoding: 'utf8',
      timeout: 5000,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'ignore'],
      // Quieter rc files: no pagers, no update prompts, no color codes.
      env: { ...process.env, TERM: 'dumb', DISABLE_AUTO_UPDATE: 'true' },
    });
    const m = /__ATOM__([\s\S]*?)__ATOM__/.exec(out);
    return m?.[1] ? m[1].split(path.delimiter).filter(Boolean) : [];
  } catch {
    return []; // no shell, hung rc file, exotic setup — fall through to the guesses
  }
}

const cmpVersion = (a: string, b: string): number => {
  const parts = (v: string): number[] =>
    v.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) {
    const xi = x[i];
    const yi = y[i];
    if (xi !== yi) return Number(xi) - Number(yi);
  }
  return 0;
};

// Where Node ends up when the shell probe comes back empty — every install
// route in common use, since we can't ask the user which one they took.
function nodeDirGuesses(): string[] {
  const home = os.homedir();
  const dirs = isWin
    ? [
        path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'nodejs'),
        path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'nodejs'),
        path.join(process.env['APPDATA'] || path.join(home, 'AppData', 'Roaming'), 'npm'),
        path.join(home, 'AppData', 'Local', 'Volta', 'bin'),
        path.join(home, 'AppData', 'Roaming', 'fnm'),
        path.join(home, 'scoop', 'shims'),
        'C:\\ProgramData\\chocolatey\\bin',
      ]
    : [
        '/opt/homebrew/bin', // Homebrew, Apple Silicon
        '/usr/local/bin', // Homebrew on Intel, and the official installer
        '/opt/local/bin', // MacPorts
        '/snap/bin', // Linux snap
        path.join(home, '.volta/bin'),
        path.join(home, '.asdf/shims'),
        path.join(home, '.nodenv/shims'),
        path.join(home, '.local/share/mise/shims'),
        path.join(home, '.local/bin'),
        path.join(home, '.npm-global/bin'),
        path.join(home, 'n/bin'),
      ];
  // Version managers keep one directory per version — take the newest, so a
  // project needing a modern Node still gets one.
  const versioned: Array<[string, string]> = isWin
    ? [[path.join(home, 'AppData', 'Roaming', 'nvm'), '']]
    : [
        [path.join(home, '.nvm/versions/node'), 'bin'],
        [path.join(home, '.local/share/fnm/node-versions'), 'installation/bin'],
        [path.join(home, 'Library/Application Support/fnm/node-versions'), 'installation/bin'],
        [path.join(home, '.fnm/node-versions'), 'installation/bin'],
        [path.join(home, '.asdf/installs/nodejs'), 'bin'],
        [path.join(home, '.nodenv/versions'), 'bin'],
        [path.join(home, '.local/share/mise/installs/node'), 'bin'],
        ['/usr/local/n/versions/node', 'bin'],
      ];
  for (const [base, suffix] of versioned) {
    try {
      const newest = fs
        .readdirSync(base)
        .filter((v) => /^v?\d/.test(v))
        .sort(cmpVersion)
        .pop();
      if (newest) dirs.push(suffix ? path.join(base, newest, suffix) : path.join(base, newest));
    } catch {
      /* not installed */
    }
  }
  return dirs;
}

// Costs a shell spawn, so it runs once, lazily — nothing needs it until a
// child process is about to start.
let toolPathReady = false;
export function ensureToolPath(): void {
  if (toolPathReady || isWin) return;
  toolPathReady = true;
  const parts = (process.env['PATH'] || '').split(path.delimiter).filter(Boolean);
  const seen = new Set(parts);
  const append = (dir: string) => {
    if (dir && !seen.has(dir)) {
      seen.add(dir);
      parts.push(dir);
    }
  };
  // Appended, not prepended: the system's own resolution order stays intact,
  // and these directories only ever win for tools the base PATH lacks.
  for (const dir of shellPathDirs()) append(dir);
  for (const dir of nodeDirGuesses()) if (fs.existsSync(dir)) append(dir);
  process.env['PATH'] = parts.join(path.delimiter);
}

export function run(
  cmd: string,
  args: readonly string[] | string[],
  cwd: string,
  opts: RunOptions = {}
): Promise<RunResult> {
  // Launched from Finder, the packaged app inherits a bare PATH — Homebrew's
  // bin isn't on it, so `gh` looks uninstalled however it was set up. Cheap
  // after the first call (memoized).
  ensureToolPath();
  return new Promise((resolve, reject) => {
    execFile(cmd, [...args], { cwd, timeout: opts.timeout || 60000, ...opts }, (err, stdout, stderr) => {
      if (err) {
        Object.assign(err, { stdout, stderr });
        reject(err);
      } else {
        resolve({ stdout: stdout.toString(), stderr: stderr.toString() });
      }
    });
  });
}
