// Framework IPC — read/write stacki.framework.json and framework.css.
// On the first write the renderer passes the already-generated CSS string;
// this module handles only file-system concerns.

const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const { markSelfWrite } = require('./watch');

/** @type {() => string | null} */
let projectRoot = () => null;

function requireRoot() {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

const FRAMEWORK_JSON = 'stacki.framework.json';
const FRAMEWORK_CSS = 'framework.css';

// Find the base Astro layout for import injection. Prefers
// src/layouts/Layout.astro; falls back to whichever layout file is imported
// by the most pages (measured by file-content grep).
function findBaseLayout(root) {
  const preferred = path.join(root, 'src', 'layouts', 'Layout.astro');
  if (fs.existsSync(preferred)) return preferred;

  const layoutDir = path.join(root, 'src', 'layouts');
  let layouts;
  try {
    layouts = fs.readdirSync(layoutDir).filter((f) => /\.astro$/i.test(f));
  } catch {
    return null;
  }
  if (layouts.length === 0) return null;
  if (layouts.length === 1) return path.join(layoutDir, layouts[0]);

  // Count how many page files import each layout by scanning src/pages/.
  const pagesDir = path.join(root, 'src', 'pages');
  let pageFiles = [];
  try {
    pageFiles = walkAstro(pagesDir);
  } catch {
    /* no pages dir */
  }
  const pageContents = pageFiles.map((f) => {
    try { return fs.readFileSync(f, 'utf8'); } catch { return ''; }
  });

  let best = null;
  let bestCount = -1;
  for (const name of layouts) {
    const stem = name.replace(/\.astro$/i, '');
    const count = pageContents.filter((c) => c.includes(stem)).length;
    if (count > bestCount) { bestCount = count; best = name; }
  }
  return best ? path.join(layoutDir, best) : null;
}

function walkAstro(dir) {
  const out = [];
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { out.push(...walkAstro(full)); }
    else if (/\.astro$/i.test(e.name)) out.push(full);
  }
  return out;
}

const IMPORT_LINE = "@import '../framework.css';";
const GLOBAL_STYLE_OPEN = /<style\b[^>]*\bis:global\b[^>]*>/i;
const GLOBAL_STYLE_CLOSE = /<\/style>/i;

// Inject @import into the first <style is:global> block in the file.
// If no such block exists, prepend one. Returns the modified source.
function injectImport(source) {
  const openMatch = GLOBAL_STYLE_OPEN.exec(source);
  if (openMatch) {
    const insertAt = openMatch.index + openMatch[0].length;
    return source.slice(0, insertAt) + '\n  ' + IMPORT_LINE + source.slice(insertAt);
  }
  // No <style is:global> block — prepend one before the rest of the file.
  return `<style is:global>\n  ${IMPORT_LINE}\n</style>\n` + source;
}

/**
 * @param {{ send: Function, projectRoot: () => string|null, getWindow: Function }} bag
 */
function registerFramework({ projectRoot: pr }) {
  projectRoot = pr;

  ipcMain.handle('framework:read', async () => {
    const root = requireRoot();
    const jsonPath = path.join(root, FRAMEWORK_JSON);
    if (!fs.existsSync(jsonPath)) return null;
    try {
      return JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    } catch (err) {
      return { error: String(err.message || err) };
    }
  });

  ipcMain.handle('framework:write', async (_e, { settings, css }) => {
    const root = requireRoot();
    const jsonPath = path.join(root, FRAMEWORK_JSON);
    const cssPath = path.join(root, FRAMEWORK_CSS);

    const isFirstWrite = !fs.existsSync(jsonPath);

    markSelfWrite(jsonPath);
    markSelfWrite(cssPath);

    fs.writeFileSync(jsonPath, JSON.stringify(settings, null, 2), 'utf8');
    fs.writeFileSync(cssPath, css, 'utf8');

    if (!isFirstWrite) return { ok: true };

    // First write — inject the @import into the base layout.
    const layoutPath = findBaseLayout(root);
    if (!layoutPath) return { ok: true, needsManualImport: true };

    let source;
    try {
      source = fs.readFileSync(layoutPath, 'utf8');
    } catch {
      return { ok: true, needsManualImport: true };
    }

    if (source.includes(IMPORT_LINE)) return { ok: true };

    markSelfWrite(layoutPath);
    fs.writeFileSync(layoutPath, injectImport(source), 'utf8');
    return { ok: true };
  });
}

function cleanupFramework() {}

module.exports = { registerFramework, cleanupFramework };
