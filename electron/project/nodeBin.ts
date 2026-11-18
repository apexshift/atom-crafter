// Host internal: locating a real Node binary and running Node CLI shims
// through it.
//
// Launched from Finder or the Dock, the app inherits launchd's PATH —
// /usr/bin:/bin:/usr/sbin:/sbin — not the shell's. Nothing installed by
// Homebrew, nvm, fnm, volta, or the Node installer is on it, so `astro` (a
// `#!/usr/bin/env node` shim) dies with "env: node: No such file or
// directory" and `npm install` fails as ENOENT. Launched from a terminal it
// all works, which is why this only bites in the packaged app.
//
// Capabilities require this rather than patching process.env.PATH
// themselves. Not a Host bag field.

import fs from 'node:fs';
import path from 'node:path';
import { ensureToolPath } from '../preview/run.ts';

const isWin = process.platform === 'win32';

export function resolveNodeBin(): string | null {
  ensureToolPath();
  const exe = isWin ? 'node.exe' : 'node';
  for (const dir of (process.env['PATH'] || '').split(path.delimiter)) {
    if (!dir) continue;
    const p = path.join(dir, exe);
    try {
      if (fs.statSync(p).isFile()) return p;
    } catch {
      /* not here */
    }
  }
  return null;
}

interface PackageJsonBin {
  bin?: string | Record<string, string>;
}

function isPackageJsonBin(value: unknown): value is PackageJsonBin {
  if (!value || typeof value !== 'object') return false;
  const bin = Reflect.get(value, 'bin');
  if (bin === undefined) return true;
  if (typeof bin === 'string') return true;
  if (!bin || typeof bin !== 'object' || Array.isArray(bin)) return false;
  for (const v of Object.values(bin)) {
    if (typeof v !== 'string') return false;
  }
  return true;
}

// node_modules/.bin/<name> is a symlink to the package's JS entry on POSIX
// and a wrapper script on Windows. The package's own `bin` field is correct
// on both (and survives pnpm's store layout, where the symlink points
// somewhere else entirely), so read that first and fall back to the link.
export function resolveCliEntry(binPath: string): string | null {
  const name = path.basename(binPath).replace(/\.(cmd|ps1|exe|bat)$/i, '');
  const pkgDir = path.join(path.dirname(binPath), '..', name);
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    if (isPackageJsonBin(parsed)) {
      const bin = parsed.bin;
      const rel = typeof bin === 'string' ? bin : bin?.[name];
      if (rel) {
        const entry = path.join(pkgDir, rel);
        if (fs.existsSync(entry)) return entry;
      }
    }
  } catch {
    /* not a plain node_modules layout */
  }
  try {
    const real = fs.realpathSync(binPath);
    if (/\.(js|mjs|cjs)$/i.test(real)) return real;
  } catch {
    /* not a symlink */
  }
  return null;
}

// Runs the CLI's JS entry point under a resolved Node instead of going
// through the .bin shim, so the shebang's own PATH lookup — the thing that
// fails on a GUI launch — never happens. Returns [command, argv].
export function nodeCliCommand(binPath: string, args: string[]): [string, string[]] {
  const node = resolveNodeBin();
  if (!node) return [binPath, args];
  const entry = resolveCliEntry(binPath);
  return entry ? [node, [entry, ...args]] : [binPath, args];
}
