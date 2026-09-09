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

const path = require('path');
const fs = require('fs');
const { ensureToolPath } = require('./run');

const isWin = process.platform === 'win32';

function resolveNodeBin() {
  ensureToolPath();
  const exe = isWin ? 'node.exe' : 'node';
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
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

// node_modules/.bin/<name> is a symlink to the package's JS entry on POSIX
// and a wrapper script on Windows. The package's own `bin` field is correct
// on both (and survives pnpm's store layout, where the symlink points
// somewhere else entirely), so read that first and fall back to the link.
function resolveCliEntry(binPath) {
  const name = path.basename(binPath).replace(/\.(cmd|ps1|exe|bat)$/i, '');
  const pkgDir = path.join(path.dirname(binPath), '..', name);
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    const rel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin && pkg.bin[name];
    if (rel) {
      const entry = path.join(pkgDir, rel);
      if (fs.existsSync(entry)) return entry;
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
function nodeCliCommand(binPath, args) {
  const node = resolveNodeBin();
  if (!node) return [binPath, args];
  const entry = resolveCliEntry(binPath);
  return entry ? [node, [entry, ...args]] : [binPath, args];
}

module.exports = { resolveNodeBin, nodeCliCommand };
