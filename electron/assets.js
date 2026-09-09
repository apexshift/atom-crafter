// Assets — public/ (served by URL) and media under src/ (imported), both in
// one capability, addressed by a rooted rel. Upload, move, rename, trash,
// mkdir and text IO stamp then notify assets:changed on success; reads send
// nothing. The asset protocol, recents thumbs, and watchers stay on the host.

const { ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const { markSelfWrite } = require('./watch');

/** @type {(channel: string, payload?: unknown) => void} */
let send = () => {};
/** @type {() => string | null} */
let projectRoot = () => null;
/** @type {() => import('electron').BrowserWindow | null} */
let getWindow = () => null;

// Root the caller can trust — every handle throws rather than fake a
// welcome-screen empty shape when nothing is open.
function requireRoot() {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

// Assets live in two places and they mean different things:
//
//   public/  copied to the site as-is; referenced by URL ("/hero.png")
//   src/     imported by the build; referenced by ESM import, and optimised
//            (this is where <Image> wants its images)
//
// So an asset is addressed by a ROOTED rel — "public/img/hero.png" or
// "src/assets/hero.png" — and every handler below takes that. The root is
// the first segment, which keeps one string identifying a file across
// listing, moving, renaming and picking, and makes a cross-root move just a
// move.
const ASSET_ROOTS = ['public', 'src'];

// Media only under src/: everything else there is code. public/ lists
// whatever is in it — that folder exists to be served.
const MEDIA_EXT =
  /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|mp4|webm|mov|m4v|ogv|mp3|wav|ogg|m4a|flac|aac|woff2?|ttf|otf|eot)$/i;

const rootOfRel = (rel) => String(rel || '').split('/')[0];

// Refuses anything that escapes the two roots. Not host assertInProject —
// Assets scopes to public/ and src/, not the whole open project.
function assetAbs(root, rel) {
  const clean = String(rel || '').replace(/^\/+/, '');
  const r = rootOfRel(clean);
  if (!ASSET_ROOTS.includes(r)) throw new Error('Invalid asset path');
  const rootAbs = path.resolve(root, r);
  const abs = path.resolve(root, clean);
  if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) {
    throw new Error('Invalid asset path');
  }
  return abs;
}

// A destination name that doesn't collide: name.ext, name-1.ext, name-2.ext …
function uniqueDest(dir, name) {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let candidate = name;
  let i = 1;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${base}-${i++}${ext}`;
  }
  return path.join(dir, candidate);
}

function copyAssetsIn(root, destRel, filePaths) {
  const destDir = assetAbs(root, destRel);
  fs.mkdirSync(destDir, { recursive: true });
  let added = 0;
  for (const src of filePaths) {
    try {
      const dest = uniqueDest(destDir, path.basename(src));
      markSelfWrite(dest);
      fs.cpSync(src, dest, { recursive: true });
      added++;
    } catch {
      /* skip unreadable file */
    }
  }
  send('assets:changed', {});
  return { added };
}

// Text assets (css/js/json/svg/…) are editable in the floating code window.
const MAX_EDITABLE_BYTES = 5 * 1024 * 1024;

// An image's pixel size, read from the file's own header.
//
// Astro takes the intrinsic size straight from a local asset — only a remote
// source gets `inferSize`. So a width/height field over a project file should
// say what that size IS, and to do that the app has to know it without
// waiting for a thumbnail somewhere to finish decoding.
function imageSizeOf(abs) {
  let fd;
  try {
    fd = fs.openSync(abs, 'r');
    const head = Buffer.alloc(32768);
    const read = fs.readSync(fd, head, 0, head.length, 0);
    const buf = head.subarray(0, read);

    // PNG: IHDR is always the first chunk.
    if (buf.length > 24 && buf.toString('binary', 1, 4) === 'PNG') {
      return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    }
    // GIF: little-endian in the logical screen descriptor.
    if (buf.length > 10 && buf.toString('binary', 0, 3) === 'GIF') {
      return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    }
    // WebP: VP8 (lossy), VP8L (lossless) and VP8X (extended) each differ.
    if (buf.length > 30 && buf.toString('binary', 0, 4) === 'RIFF' && buf.toString('binary', 8, 12) === 'WEBP') {
      const kind = buf.toString('binary', 12, 16);
      if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (kind === 'VP8L') {
        const bits = buf.readUInt32LE(21);
        return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
      }
      if (kind === 'VP8X') {
        const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
        return { w, h };
      }
    }
    // JPEG: walk the segments to the start-of-frame, which carries the size.
    if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let at = 2;
      while (at + 9 < buf.length) {
        if (buf[at] !== 0xff) { at += 1; continue; }
        const marker = buf[at + 1];
        const len = buf.readUInt16BE(at + 2);
        // SOF0…SOF15, minus the four that aren't frame headers.
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc, 0xd8].includes(marker)) {
          return { h: buf.readUInt16BE(at + 5), w: buf.readUInt16BE(at + 7) };
        }
        at += 2 + len;
      }
    }
    // SVG: width/height when they're absolute, else the viewBox's own units.
    if (/\.svg$/i.test(abs)) {
      const text = buf.toString('utf8');
      const tag = text.match(/<svg\b[^>]*>/i)?.[0] || '';
      const num = (name) => {
        const raw = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1];
        return raw && /^[\d.]+(px)?$/i.test(raw.trim()) ? Math.round(parseFloat(raw)) : null;
      };
      const w = num('width');
      const h = num('height');
      if (w && h) return { w, h };
      const box = tag.match(/\bviewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)/i);
      if (box) return { w: Math.round(parseFloat(box[1])), h: Math.round(parseFloat(box[2])) };
    }
  } catch {
    /* unreadable or a format we don't decode — the caller falls back */
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* already gone */ }
  }
  return null;
}

/**
 * Called once at app ready. Binds every assets:* handle. Ignores the
 * renderer's projectPath on every handle; uses projectRoot() instead.
 * getWindow only parents the upload picker.
 *
 * @param {{ send: Function, projectRoot: () => string|null, getWindow: Function }} bag
 */
function registerAssets({ send: s, projectRoot: pr, getWindow: gw }) {
  send = s;
  projectRoot = pr;
  getWindow = gw;

  ipcMain.handle('assets:list', async (_e, _projectPath) => {
    const root = requireRoot();
    const entries = [];
    // Folders are only worth showing when something is in them, which for
    // src/ means "holds media somewhere below" — otherwise every component
    // folder in the project would show up as an empty asset folder.
    const walk = (dir, rel, mediaOnly) => {
      let held = false;
      let names = [];
      try {
        names = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return false;
      }
      for (const entry of names) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        const entryRel = `${rel}/${entry.name}`;
        if (entry.isDirectory()) {
          const at = entries.length;
          const placeholder = { rel: entryRel, name: entry.name, parent: rel, isDir: true, root: rootOfRel(rel) };
          entries.push(placeholder);
          const any = walk(full, entryRel, mediaOnly);
          if (any) held = true;
          else if (mediaOnly) entries.splice(at, 1); // nothing below it — not an asset folder
        } else {
          if (mediaOnly && !MEDIA_EXT.test(entry.name)) continue;
          let size = 0;
          try {
            size = fs.statSync(full).size;
          } catch {
            /* race */
          }
          held = true;
          entries.push({
            rel: entryRel,
            name: entry.name,
            parent: rel,
            isDir: false,
            size,
            abs: full,
            root: rootOfRel(rel),
          });
        }
      }
      return held;
    };

    // The roots themselves are entries, so the panel navigates and drops
    // into them with the folder handling it already has.
    const publicDir = path.join(root, 'public');
    const srcDir = path.join(root, 'src');
    const hasPublic = fs.existsSync(publicDir);
    if (hasPublic) {
      entries.push({ rel: 'public', name: 'public', parent: '', isDir: true, root: 'public', isRoot: true });
      walk(publicDir, 'public', false);
    }
    if (fs.existsSync(srcDir)) {
      entries.push({ rel: 'src', name: 'src', parent: '', isDir: true, root: 'src', isRoot: true });
      walk(srcDir, 'src', true);
    }
    return { entries, missing: !hasPublic };
  });

  // Opens a picker and copies the chosen files into <root>/<destRel>.
  ipcMain.handle('assets:pickUpload', async (_e, { destRel }) => {
    const root = requireRoot();
    const win = getWindow();
    const result = win
      ? await dialog.showOpenDialog(win, { title: 'Upload assets', properties: ['openFile', 'multiSelections'] })
      : await dialog.showOpenDialog({ title: 'Upload assets', properties: ['openFile', 'multiSelections'] });
    if (result.canceled || !result.filePaths.length) return { added: 0 };
    return copyAssetsIn(root, destRel, result.filePaths);
  });

  // Copies OS-dragged files into <root>/<destRel>.
  ipcMain.handle('assets:upload', async (_e, { destRel, filePaths }) => {
    return copyAssetsIn(requireRoot(), destRel, filePaths || []);
  });

  ipcMain.handle('assets:move', async (_e, { fromRel, toDirRel }) => {
    const root = requireRoot();
    const from = assetAbs(root, fromRel);
    const toDir = assetAbs(root, toDirRel);
    // Between roots the file's IDENTITY changes, not just its path: a
    // public/ asset is referenced by URL and a src/ one by import, so every
    // reference to it would have to be rewritten in place. Until that
    // rewrite exists, refuse — moving the file alone would leave the site
    // pointing at nothing, quietly.
    if (rootOfRel(fromRel) !== rootOfRel(toDirRel)) {
      throw new Error(
        'Moving between public/ and src/ changes how the file is referenced ' +
          '(URL vs import), so it needs the references updated too. Not supported yet — ' +
          'move it outside the app and fix the references by hand.'
      );
    }
    if (!fs.existsSync(from)) return { ok: false };
    // Refuse moving a folder into itself/its own subtree.
    if (fs.statSync(from).isDirectory() && (toDir === from || toDir.startsWith(from + path.sep))) {
      throw new Error('Cannot move a folder into itself.');
    }
    const dest = uniqueDest(toDir, path.basename(from));
    markSelfWrite(from);
    markSelfWrite(dest);
    fs.mkdirSync(toDir, { recursive: true });
    fs.renameSync(from, dest);
    send('assets:changed', {});
    return { ok: true };
  });

  ipcMain.handle('assets:rename', async (_e, { rel, newName }) => {
    const root = requireRoot();
    const clean = String(newName).trim().replace(/[/\\]/g, '');
    if (!clean) throw new Error('Invalid name');
    const from = assetAbs(root, rel);
    const dest = path.join(path.dirname(from), clean);
    if (dest === from) return { ok: true };
    if (fs.existsSync(dest)) throw new Error('Something with that name already exists.');
    markSelfWrite(from);
    markSelfWrite(dest);
    fs.renameSync(from, dest);
    send('assets:changed', {});
    return { ok: true };
  });

  // To the system's bin, not to nothing. An asset is somebody's photograph
  // as often as it is a placeholder, references to it live in files this
  // does not read, and the app has no copy of it — so "gone" has to mean
  // somewhere they can get it back from without us.
  ipcMain.handle('assets:delete', async (_e, { rel }) => {
    const root = requireRoot();
    const abs = assetAbs(root, rel);
    if (!fs.existsSync(abs)) return { ok: false };
    markSelfWrite(abs);
    await shell.trashItem(abs);
    send('assets:changed', {});
    return { ok: true };
  });

  ipcMain.handle('assets:readText', async (_e, { rel }) => {
    const root = requireRoot();
    const abs = assetAbs(root, rel);
    const stat = fs.statSync(abs);
    if (stat.size > MAX_EDITABLE_BYTES) {
      throw new Error('That file is too large to edit in the app (over 5 MB).');
    }
    return { text: fs.readFileSync(abs, 'utf8') };
  });

  ipcMain.handle('assets:writeText', async (_e, { rel, text }) => {
    const root = requireRoot();
    const abs = assetAbs(root, rel);
    markSelfWrite(abs);
    fs.writeFileSync(abs, text, 'utf8');
    send('assets:changed', {});
    return { ok: true };
  });

  ipcMain.handle('assets:mkdir', async (_e, { parentRel, name }) => {
    const root = requireRoot();
    const clean = String(name).trim().replace(/[/\\]/g, '');
    if (!clean) throw new Error('Invalid folder name');
    const dir = path.join(assetAbs(root, parentRel), clean);
    markSelfWrite(dir);
    fs.mkdirSync(dir, { recursive: true });
    send('assets:changed', {});
    return { ok: true };
  });

  ipcMain.handle('assets:dimensions', async (_e, { rel }) => {
    const root = requireRoot();
    const abs = assetAbs(root, rel);
    return { dims: imageSizeOf(abs) };
  });
}

/**
 * Host calls as part of cleanupAll(). Assets owns no watcher or child — a
 * no-op is a valid cleanup here. Does not unbind IPC. Idempotent.
 */
function cleanupAssets() {}

module.exports = { registerAssets, cleanupAssets };
