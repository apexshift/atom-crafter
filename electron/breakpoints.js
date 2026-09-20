// Breakpoints IPC (#210) — read/write/remove atomcrafter.breakpoints.json.
//
// Independent of atomcrafter.framework.json/Framework's enabled state: every
// project has a breakpoint list, seeded with Bricks-matched defaults the
// first time it's read, the same way a project has a page tree whether or
// not Framework is on.

const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const { markSelfWrite } = require('./watch');
const { DEFAULT_BREAKPOINTS, isValidBreakpointList } = require('../shared/breakpoints.mjs');

/** @type {() => string | null} */
let projectRoot = () => null;

function requireRoot() {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

const BREAKPOINTS_JSON = 'atomcrafter.breakpoints.json';

// Same skip set styles.js uses for stylesheet walks — keep the model-file
// scan off node_modules / build output / the app's own generated config.
const MODEL_SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.astro', 'release', '.avb']);
const MODEL_MARKER = 'atomcrafter:model';
const ASTRO_SCAN_LIMIT = 512 * 1024;

function writeBreakpoints(jsonPath, breakpoints) {
  markSelfWrite(jsonPath);
  fs.writeFileSync(jsonPath, JSON.stringify(breakpoints, null, 2) + '\n', 'utf8');
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

/**
 * Every .css / .astro file under the project that currently holds a compiled
 * style-model block (#214). The engine-backed breakpoint actions (base flip,
 * delete, pause) rewrite these and nothing else — hand-authored CSS outside
 * the markers is never touched. Astro scan covers every `<style>` region
 * (scoped and global), not only `is:global`.
 *
 * @param {string} root
 * @returns {Array<{ rel: string, name: string, path: string, kind: 'css'|'astro' }>}
 */
function listModelFiles(root) {
  const out = [];
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (MODEL_SKIP_DIRS.has(entry.name)) continue;
        walk(full, relPath);
        continue;
      }
      const isCss = /\.(css|scss|sass|less)$/i.test(entry.name);
      const isAstro = /\.astro$/i.test(entry.name);
      if (!isCss && !isAstro) continue;
      try {
        const { size } = fs.statSync(full);
        if (isAstro && size > ASTRO_SCAN_LIMIT) continue;
        const text = fs.readFileSync(full, 'utf8');
        if (!text.includes(MODEL_MARKER)) continue;
        out.push({
          rel: toPosix(relPath),
          name: entry.name,
          path: full,
          kind: isAstro ? 'astro' : 'css',
        });
      } catch {
        /* unreadable — skip */
      }
    }
  };
  walk(root, '');
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

/**
 * @param {{ send: Function, projectRoot: () => string|null, getWindow: Function }} bag
 */
function registerBreakpoints({ projectRoot: pr }) {
  projectRoot = pr;

  ipcMain.handle('breakpoints:read', async () => {
    const root = requireRoot();
    const jsonPath = path.join(root, BREAKPOINTS_JSON);
    if (!fs.existsSync(jsonPath)) {
      writeBreakpoints(jsonPath, DEFAULT_BREAKPOINTS);
      return DEFAULT_BREAKPOINTS;
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    } catch (err) {
      return { error: String(err.message || err) };
    }
    // Valid JSON that isn't a valid breakpoint list (a hand edit dropped
    // `base` from every entry, an empty array, …) is an error too — the
    // caller falls back to defaults the same way it does for a parse
    // failure, rather than passing a list downstream that would throw the
    // first time something asks for the base breakpoint.
    if (!isValidBreakpointList(parsed)) {
      return { error: 'atomcrafter.breakpoints.json must be a non-empty array with exactly one entry flagged base' };
    }
    return parsed;
  });

  ipcMain.handle('breakpoints:write', async (_e, { breakpoints }) => {
    const root = requireRoot();
    const jsonPath = path.join(root, BREAKPOINTS_JSON);
    writeBreakpoints(jsonPath, breakpoints);
    return { ok: true };
  });

  ipcMain.handle('breakpoints:remove', async () => {
    const root = requireRoot();
    const jsonPath = path.join(root, BREAKPOINTS_JSON);
    if (fs.existsSync(jsonPath)) {
      markSelfWrite(jsonPath);
      try { fs.unlinkSync(jsonPath); } catch { /* already gone */ }
    }
    return { ok: true };
  });

  ipcMain.handle('breakpoints:listModelFiles', async () => {
    return { files: listModelFiles(requireRoot()) };
  });
}

function cleanupBreakpoints() {}

module.exports = { registerBreakpoints, cleanupBreakpoints, BREAKPOINTS_JSON, listModelFiles };
