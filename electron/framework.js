// Framework IPC — read/write atomcrafter.framework.json and framework.css.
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

const FRAMEWORK_JSON = 'atomcrafter.framework.json';
const FRAMEWORK_CSS_REL = path.join('src', 'styles', 'framework.css');
const LEGACY_CSS = 'framework.css';
const LEGACY_IMPORT = "@import '../framework.css';";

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

const GLOBAL_STYLE_OPEN = /<style\b[^>]*\bis:global\b[^>]*>/i;

function posixRel(fromDir, toFile) {
  let rel = path.relative(fromDir, toFile).split(path.sep).join('/');
  if (!rel.startsWith('.')) rel = './' + rel;
  return rel;
}

function importLineFor(layoutPath, cssPath) {
  return `@import '${posixRel(path.dirname(layoutPath), cssPath)}';`;
}

// Inject @import into the first <style is:global> block in the file.
// If no such block exists, prepend one. Returns the modified source.
function injectImport(source, importLine) {
  const openMatch = GLOBAL_STYLE_OPEN.exec(source);
  if (openMatch) {
    const insertAt = openMatch.index + openMatch[0].length;
    return source.slice(0, insertAt) + '\n  ' + importLine + source.slice(insertAt);
  }
  return `<style is:global>\n  ${importLine}\n</style>\n` + source;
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
    const cssPath = path.join(root, FRAMEWORK_CSS_REL);
    const legacyCssPath = path.join(root, LEGACY_CSS);

    const isFirstWrite = !fs.existsSync(jsonPath);

    fs.mkdirSync(path.dirname(cssPath), { recursive: true });

    markSelfWrite(jsonPath);
    markSelfWrite(cssPath);

    fs.writeFileSync(jsonPath, JSON.stringify(settings, null, 2), 'utf8');
    fs.writeFileSync(cssPath, css, 'utf8');

    if (legacyCssPath !== cssPath && fs.existsSync(legacyCssPath)) {
      markSelfWrite(legacyCssPath);
      try { fs.unlinkSync(legacyCssPath); } catch { /* leftover from the root-path write */ }
    }

    const layoutPath = findBaseLayout(root);
    if (!layoutPath) return isFirstWrite ? { ok: true, needsManualImport: true } : { ok: true };

    let source;
    try {
      source = fs.readFileSync(layoutPath, 'utf8');
    } catch {
      return isFirstWrite ? { ok: true, needsManualImport: true } : { ok: true };
    }

    const importLine = importLineFor(layoutPath, cssPath);
    if (source.includes(importLine)) return { ok: true };

    const next = source.includes(LEGACY_IMPORT)
      ? source.replace(LEGACY_IMPORT, importLine)
      : isFirstWrite
        ? injectImport(source, importLine)
        : source;
    if (next === source) return { ok: true };

    markSelfWrite(layoutPath);
    fs.writeFileSync(layoutPath, next, 'utf8');
    return { ok: true };
  });

  ipcMain.handle('framework:remove', async () => {
    const root = requireRoot();
    const jsonPath = path.join(root, FRAMEWORK_JSON);
    const cssPath = path.join(root, FRAMEWORK_CSS_REL);
    const legacyCssPath = path.join(root, LEGACY_CSS);

    for (const file of [jsonPath, cssPath, legacyCssPath]) {
      if (!fs.existsSync(file)) continue;
      markSelfWrite(file);
      try { fs.unlinkSync(file); } catch { /* already gone */ }
    }

    const layoutPath = findBaseLayout(root);
    if (!layoutPath) return { ok: true };

    let source;
    try {
      source = fs.readFileSync(layoutPath, 'utf8');
    } catch {
      return { ok: true };
    }

    const importLine = importLineFor(layoutPath, cssPath);
    let next = source.split(importLine).join('').split(LEGACY_IMPORT).join('');
    next = next.replace(/<style is:global>\s*<\/style>\s*/i, '');
    if (next !== source) {
      markSelfWrite(layoutPath);
      fs.writeFileSync(layoutPath, next, 'utf8');
    }
    return { ok: true };
  });
}

function cleanupFramework() {}

module.exports = { registerFramework, cleanupFramework };
