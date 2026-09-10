// Pages — every page:* and pagefolder:* handle, chunk writes, and the
// <style> nudge timers. Closing a project cancels those timers so a file
// cannot be rewritten after identity is cleared. Scan-to-be can call
// routeForPage; Pages itself never asks Dev for injected routes.

const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const {
  parsePage,
  serializePage,
  parseTemplate,
  serializeNodes,
  resolveChunks,
} = require('./astroParser');
const { parseMarkdownPage, serializeMarkdownPage } = require('./markdownParser');
const { markSelfWrite } = require('./watch');
const { assertInProject } = require('./assertInProject');

/** @type {() => string | null} */
let projectRoot = () => null;
/** @type {(channel: string, payload?: unknown) => void} */
let send = () => {};

function toPosix(p) {
  return p.split(path.sep).join('/');
}

// Root the caller can trust — every handle throws rather than fake a
// welcome-screen empty shape when nothing is open.
function requireRoot() {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

// Same containment the create/move/pagefolder handles need, one level
// tighter than the open project: a page cannot leave src/pages.
function resolvePagesDir(root, rel) {
  const pagesDir = path.join(root, 'src', 'pages');
  const full = path.resolve(pagesDir, rel);
  if (full !== pagesDir && !full.startsWith(pagesDir + path.sep)) {
    throw new Error('Invalid folder.');
  }
  return full;
}

// The page formats Astro routes from a file: .astro, plus markdown when the
// project has the integration for it (.md always, .mdx via @astrojs/mdx).
const PAGE_MD_RE = /\.mdx?$/i;
const isMarkdownPage = (p) => PAGE_MD_RE.test(p);
const isMdx = (p) => /\.mdx$/i.test(p);

// The route a file under src/pages serves: index → /, foo/index → /foo.
// Throws without identity or when the file isn't under src/pages — the
// caller is expected to have a real page, not a guess.
function routeForPage(pagePath) {
  const root = requireRoot();
  const abs = assertInProject(pagePath, root);
  const pagesDir = path.join(root, 'src', 'pages');
  if (abs !== pagesDir && !abs.startsWith(pagesDir + path.sep)) {
    throw new Error('Not a page under src/pages.');
  }
  let rel = toPosix(path.relative(pagesDir, abs)).replace(/\.(astro|mdx?)$/i, '');
  if (rel === 'index') return '/';
  if (rel.endsWith('/index')) rel = rel.slice(0, -'/index'.length);
  return '/' + rel;
}

// ---------------------------------------------------------------------------
// HTML chunks — resolution lives in astroParser so the dev server's marker
// config can reuse it.
// ---------------------------------------------------------------------------

// Writes any edited chunk subtrees back to their .html files. Compares
// normalized (reparsed) forms so untouched chunks aren't rewritten just for
// formatting differences.
function writeChunks(model) {
  const walk = (list) => {
    for (const node of list) {
      if (node.chunkFile && Array.isArray(node.children)) {
        const next = serializeNodes(node.children);
        let unchanged = false;
        try {
          const disk = fs.readFileSync(node.chunkFile, 'utf8');
          const parsed = parseTemplate(disk);
          unchanged = parsed.clean && serializeNodes(parsed.nodes) === next;
        } catch {
          /* file missing — write it */
        }
        if (!unchanged) {
          markSelfWrite(node.chunkFile);
          fs.writeFileSync(node.chunkFile, next, 'utf8');
        }
      }
      if (Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(model.nodes);
}

// ---------------------------------------------------------------------------
// Style nudge timers
//
// Astro's dev server serves a page's <style> block ONE EDIT BEHIND: after the
// file changes it re-renders the HTML correctly, but hands the browser the
// *previous* transform of `…?astro&type=style&…`, and that module overwrites
// the (correct) CSS inlined in the SSR'd HTML. So a style edit only appeared
// on the canvas once the NEXT edit pushed the stale transform along — which
// read as "the panel writes the wrong value". Writing the same bytes a
// second time flushes it. Plain .css files transform correctly, so this is
// only for .astro files that carry a <style> block.
// ---------------------------------------------------------------------------

const STYLE_NUDGE_MS = 150;
const styleNudges = new Map(); // path -> pending timer

function styleBlocks(text) {
  return (String(text).match(/<style[\s>][\s\S]*?<\/style>/gi) || []).join('\n');
}

function notifyStylesChanged(pagePath) {
  send('page:maybe-changed', { styles: true, path: pagePath });
}

function writePageText(pagePath, text) {
  let prev = '';
  try {
    prev = fs.readFileSync(pagePath, 'utf8');
  } catch {
    /* new file */
  }
  const stylesChanged = styleBlocks(prev) !== styleBlocks(text);
  markSelfWrite(pagePath);
  fs.writeFileSync(pagePath, text, 'utf8');
  if (!/<style[\s>]/i.test(text)) {
    if (stylesChanged) notifyStylesChanged(pagePath);
    return;
  }
  clearTimeout(styleNudges.get(pagePath)); // a newer edit supersedes this one's nudge
  styleNudges.set(
    pagePath,
    setTimeout(() => {
      styleNudges.delete(pagePath);
      try {
        // Skip it if anything has changed the file since — the nudge must
        // never resurrect text that's already been superseded.
        if (fs.readFileSync(pagePath, 'utf8') !== text) return;
        markSelfWrite(pagePath);
        fs.writeFileSync(pagePath, text, 'utf8');
      } catch {
        /* file moved or deleted — nothing to flush */
      }
      // After the nudge so Astro's style transform is current. Morph's
      // page-changed path does not re-fetch ?astro&type=style modules, so
      // the renderer must tell the canvas to reload them (dock AND styles
      // panel both persist through this write).
      if (stylesChanged) notifyStylesChanged(pagePath);
    }, STYLE_NUDGE_MS)
  );
}

// Fill a route pattern in with one entry's params: /posts/[slug] + {slug:'a'}
// → /posts/a. A rest param ([...path]) holds a whole segment run, and an
// undefined one collapses rather than writing "undefined" into the URL.
function fillRoute(pattern, params) {
  const filled = pattern.replace(/\[(\.\.\.)?([^\]]+)\]/g, (_m, rest, name) => {
    const value = params?.[name];
    if (value == null) return '';
    return String(value)
      .split('/')
      .map((s) => encodeURIComponent(s))
      .join('/');
  });
  // A dropped rest param leaves a double slash or a trailing one behind.
  return filled.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
}

/**
 * Called once at app ready. Binds every page:* / pagefolder:* handle.
 * Uses `send` to tell the renderer when `<style>` text changed (canvas
 * style-module reload). `getWindow` unused.
 *
 * @param {{ send: Function, projectRoot: () => string|null, getWindow: Function }} bag
 */
function registerPages({ send: s, projectRoot: pr, getWindow: _getWindow }) {
  send = typeof s === 'function' ? s : () => {};
  projectRoot = pr;

  // Sync template codec for the code dock HTML pane (#103). sendSync so the
  // renderer can keep TemplateCodec synchronous on the typing path.
  ipcMain.on('template:serializeNodes', (event, nodes) => {
    try {
      event.returnValue = { ok: true, value: serializeNodes(nodes ?? []) };
    } catch (err) {
      event.returnValue = { ok: false, error: String(err?.message || err) };
    }
  });
  ipcMain.on('template:parseTemplate', (event, source) => {
    try {
      event.returnValue = { ok: true, value: parseTemplate(String(source ?? '')) };
    } catch (err) {
      event.returnValue = { ok: false, error: String(err?.message || err) };
    }
  });

  ipcMain.handle('page:read', async (_e, pagePath) => {
    const abs = assertInProject(pagePath, requireRoot());
    const source = fs.readFileSync(abs, 'utf8');
    // Markdown builds the same tree from a different syntax, so everything
    // downstream — navigator, props, text editing, undo — is unchanged. Only
    // the writer has to know which one it is; model.format carries that.
    if (isMarkdownPage(abs)) {
      return { ...parseMarkdownPage(source, { mdx: isMdx(abs) }), source };
    }
    const parsed = parsePage(source);
    if (parsed.editable) resolveChunks(parsed.model, abs);
    return { ...parsed, source };
  });

  ipcMain.handle('page:write', async (_e, { pagePath, model }) => {
    const abs = assertInProject(pagePath, requireRoot());
    if (isMarkdownPage(abs)) {
      writePageText(abs, serializeMarkdownPage(model));
      return { ok: true };
    }
    writePageText(abs, serializePage(model));
    writeChunks(model);
    return { ok: true };
  });

  ipcMain.handle('page:writeRaw', async (_e, { pagePath, source }) => {
    const abs = assertInProject(pagePath, requireRoot());
    writePageText(abs, source);
    return { ok: true };
  });

  ipcMain.handle('page:create', async (_e, { name, layout }) => {
    const root = requireRoot();
    const pagesDir = path.join(root, 'src', 'pages');
    let fileName = name.trim().replace(/\.astro$/i, '');
    fileName = fileName.replace(/[^a-zA-Z0-9/_-]+/g, '-');
    if (!fileName) throw new Error('Invalid page name');
    const pagePath = resolvePagesDir(root, fileName + '.astro');
    if (fs.existsSync(pagePath)) throw new Error('A page with that name already exists.');
    fs.mkdirSync(path.dirname(pagePath), { recursive: true });

    const model = { imports: [], extraFrontmatter: '', nodes: [] };
    if (layout) {
      const rel = toPosix(path.relative(path.dirname(pagePath), layout.path));
      model.imports.push({ name: layout.name, path: rel.startsWith('.') ? rel : './' + rel });
      model.nodes.push({ id: 'layout', kind: 'component', name: layout.name, props: {}, children: [] });
    }
    markSelfWrite(pagePath);
    fs.writeFileSync(pagePath, serializePage(model), 'utf8');
    return { pagePath };
  });

  ipcMain.handle('page:delete', async (_e, pagePath) => {
    const abs = assertInProject(pagePath, requireRoot());
    markSelfWrite(abs);
    fs.rmSync(abs);
    return { ok: true };
  });

  // Moves/renames a page within src/pages. `to` is the new path relative to
  // the pages dir (with extension). When the folder changes, relative
  // imports in the file's frontmatter are rewritten so they keep resolving.
  ipcMain.handle('page:move', async (_e, { from, to }) => {
    const root = requireRoot();
    const source0 = assertInProject(from, root);
    const pagesDir = path.join(root, 'src', 'pages');
    const dest = path.resolve(pagesDir, to);
    if (!dest.startsWith(pagesDir + path.sep)) throw new Error('Invalid destination.');
    if (source0 === dest) return { newPath: dest };
    if (fs.existsSync(dest)) throw new Error('A page with that name already exists there.');
    fs.mkdirSync(path.dirname(dest), { recursive: true });

    let source = fs.readFileSync(source0, 'utf8');
    const fromDir = path.dirname(source0);
    const toDir = path.dirname(dest);
    if (fromDir !== toDir) {
      source = source.replace(
        /(import\s[^'"]*?from\s*['"])(\.\.?\/[^'"]+)(['"])/g,
        (m, pre, spec, post) => {
          const abs = path.resolve(fromDir, spec);
          let rel = toPosix(path.relative(toDir, abs));
          if (!rel.startsWith('.')) rel = './' + rel;
          return pre + rel + post;
        }
      );
    }
    markSelfWrite(source0);
    markSelfWrite(dest);
    fs.writeFileSync(dest, source, 'utf8');
    fs.rmSync(source0);
    return { newPath: dest };
  });

  ipcMain.handle('pagefolder:create', async (_e, { dir }) => {
    fs.mkdirSync(resolvePagesDir(requireRoot(), dir), { recursive: true });
    return { ok: true };
  });

  ipcMain.handle('pagefolder:rename', async (_e, { from, to }) => {
    const root = requireRoot();
    const a = resolvePagesDir(root, from);
    const b = resolvePagesDir(root, to);
    if (fs.existsSync(b)) throw new Error('A folder with that name already exists.');
    fs.renameSync(a, b);
    return { ok: true };
  });

  ipcMain.handle('pagefolder:delete', async (_e, { dir }) => {
    const root = requireRoot();
    const full = resolvePagesDir(root, dir);
    const pagesDir = path.join(root, 'src', 'pages');
    if (full === pagesDir) throw new Error('Invalid folder.');
    fs.rmSync(full, { recursive: true, force: true });
    return { ok: true };
  });

  // The concrete URLs a dynamic page stands for, by asking the dev server to
  // run its getStaticPaths. Returns [] for a static page, and for any
  // failure — a page that can't answer is previewed at its own pattern,
  // exactly as before. The renderer supplies devUrl; Pages does not ask Dev
  // server for it and does not start one.
  ipcMain.handle('page:dynamicPaths', async (_e, { pagePath, devUrl }) => {
    const root = requireRoot();
    const abs = assertInProject(pagePath, root);
    const pattern = routeForPage(abs);
    if (!pattern.includes('[') || !devUrl) return { entries: [] };
    const rel = toPosix(path.relative(root, abs));
    try {
      const res = await fetch(`${devUrl}/__avb/paths?p=${encodeURIComponent(rel)}`);
      if (!res.ok) return { entries: [], error: `Dev server returned ${res.status}` };
      const data = await res.json();
      const entries = (data.entries || []).map((e) => {
        // A dev server started before this app was updated still answers
        // with bare params objects — read both shapes rather than break its
        // preview.
        const params = e && e.params ? e.params : e;
        return {
          params,
          props: (e && e.props) || null,
          route: fillRoute(pattern, params),
          // The values themselves read better in a picker than "slug=hello-world".
          label: Object.values(params).map(String).join(' / ') || pattern,
        };
      });
      return { entries, error: data.error || null };
    } catch (err) {
      return { entries: [], error: String(err?.message || err) };
    }
  });

  ipcMain.handle('page:importPathFor', async (_e, { pagePath, targetPath }) => {
    const root = requireRoot();
    const absPage = assertInProject(pagePath, root);
    const absTarget = assertInProject(targetPath, root);
    const rel = toPosix(path.relative(path.dirname(absPage), absTarget));
    const relative = rel.startsWith('.') ? rel : './' + rel;
    const srcDir = path.join(root, 'src');
    const srcRelative = absTarget.startsWith(srcDir + path.sep)
      ? toPosix(path.relative(srcDir, absTarget))
      : null;
    return { relative, srcRelative };
  });

  // The same import, written for another page.
  //
  // A relative specifier says where a file is FROM WHERE IT IS WRITTEN, so
  // `../assets/hero.png` copied from src/pages/index.astro into
  // src/pages/blog/post.astro points at nothing. Anything else — an alias, a
  // bare package, `astro:content` — means the same thing wherever it is
  // written, and is handed back untouched.
  ipcMain.handle('page:rebaseImport', async (_e, { fromPagePath, toPagePath, spec }) => {
    const root = requireRoot();
    const text = String(spec || '');
    if (!text.startsWith('.')) return { path: text };
    if (!fromPagePath || !toPagePath) return { path: text };
    const absFrom = assertInProject(fromPagePath, root);
    const absTo = assertInProject(toPagePath, root);
    const abs = path.resolve(path.dirname(absFrom), text);
    const rel = toPosix(path.relative(path.dirname(absTo), abs));
    return { path: rel.startsWith('.') ? rel : './' + rel };
  });
}

/**
 * Host calls as part of cleanupAll(). Cancels pending nudge timers without
 * flushing them — a closed project must not rewrite a file after identity is
 * cleared. Does not unbind IPC. Idempotent.
 */
function cleanupPages() {
  for (const t of styleNudges.values()) clearTimeout(t);
  styleNudges.clear();
}

module.exports = { registerPages, cleanupPages, routeForPage, writePageText, styleBlocks };
