// Breakpoints IPC (#210) — read/write/remove stacki.breakpoints.json.
//
// Independent of stacki.framework.json/Framework's enabled state: every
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

const BREAKPOINTS_JSON = 'stacki.breakpoints.json';

function writeBreakpoints(jsonPath, breakpoints) {
  markSelfWrite(jsonPath);
  fs.writeFileSync(jsonPath, JSON.stringify(breakpoints, null, 2) + '\n', 'utf8');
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
      return { error: 'stacki.breakpoints.json must be a non-empty array with exactly one entry flagged base' };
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
}

function cleanupBreakpoints() {}

module.exports = { registerBreakpoints, cleanupBreakpoints, BREAKPOINTS_JSON };
