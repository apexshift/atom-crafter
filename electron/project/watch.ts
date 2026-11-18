// Project watch — src/ and public/ watchers, and the self-write set.
//
// External edits and in-app writes are one module’s problem. Writers stamp
// through markSelfWrite before they touch disk; Watch coalesces the in-app
// page nudge and is the only sender of the five external *:changed channels.
// Recents thumbs stay on the host.

import { ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import type { FSWatcher } from 'node:fs';

// Media under src/ is listed by the Assets panel, so a change there has to
// refresh it the same way public/ does. Duplicated from the assets listing
// kinds; Assets still owns listing.
const MEDIA_EXT =
  /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|mp4|webm|mov|m4v|ogv|mp3|wav|ogg|m4a|flac|aac|woff2?|ttf|otf|eot)$/i;

const SELF_WRITE_MS = 1000;

export type WatchSend = (channel: string, payload?: unknown) => void;
export type ProjectRoot = () => string | null;

export interface WatchHost {
  send: WatchSend;
  projectRoot: ProjectRoot;
  getWindow: () => unknown;
}

let send: WatchSend = () => {};
let projectRoot: ProjectRoot = () => null;

let watcher: FSWatcher | null = null;
let assetsWatcher: FSWatcher | null = null;
let watchFsTimer: NodeJS.Timeout | null = null;
let watchCmsTimer: NodeJS.Timeout | null = null;
let watchAssetsTimer: NodeJS.Timeout | null = null;
let watchCssTimer: NodeJS.Timeout | null = null;
let watchPending: Set<string> = new Set();
const selfWrites = new Map<string, number>(); // absolute path -> timestamp of app-made write

function cancelWatchTimers(): void {
  if (watchFsTimer) clearTimeout(watchFsTimer);
  watchFsTimer = null;
  if (watchCmsTimer) clearTimeout(watchCmsTimer);
  watchCmsTimer = null;
  if (watchAssetsTimer) clearTimeout(watchAssetsTimer);
  watchAssetsTimer = null;
  if (watchCssTimer) clearTimeout(watchCssTimer);
  watchCssTimer = null;
  watchPending = new Set();
}

function closeOne(w: FSWatcher | null): null {
  if (!w) return null;
  try {
    w.close();
  } catch {
    /* already closed */
  }
  return null;
}

function stopWatchers(): void {
  watcher = closeOne(watcher);
  assetsWatcher = closeOne(assetsWatcher);
}

// A compile error replaces the site with the dev server's own error screen, and
// that screen carries no HMR client — so when the mistake is fixed, nothing in
// the preview hears about it and it sits on the error until someone presses
// refresh. The app's own writes are deliberately invisible to the watcher
// below, so this is the one place that sees every one of them: say that the
// site may have changed, and let the renderer go and ask (see `dev:probe`).
// `external` — the change came from outside the app: an editor, a script, a
// git checkout. The canvas hears about the app's own writes through the dev
// server's HMR socket and patches itself; an outside change reaches it the
// same way, when that socket is still listening. This flag is what lets the
// app tell the canvas directly as well, so a socket that has gone quiet is no
// longer the difference between seeing your edit and pressing refresh.
let pageChangeTimer: NodeJS.Timeout | null = null;
let pageChangeExternal = false;
function notePageMayHaveChanged(external = false): void {
  pageChangeExternal = pageChangeExternal || external;
  if (pageChangeTimer) clearTimeout(pageChangeTimer);
  pageChangeTimer = setTimeout(() => {
    const wasExternal = pageChangeExternal;
    pageChangeExternal = false;
    send('page:maybe-changed', { external: wasExternal });
  }, 200);
}

function isSelfWrite(p: string): boolean {
  const wrote = selfWrites.get(path.resolve(p));
  return !!(wrote && Date.now() - wrote < SELF_WRITE_MS);
}

/**
 * Called once at app ready. Binds watch:start itself. The bag is always the
 * full three fields; Watch does not use getWindow and never writes identity.
 */
export function registerWatch({ send: s, projectRoot: pr, getWindow: _getWindow }: WatchHost): void {
  send = s;
  projectRoot = pr;

  ipcMain.handle('watch:start', async (_e, _projectPath: unknown) => {
    cancelWatchTimers();
    stopWatchers();
    const root = projectRoot();
    if (!root) return { ok: false };
    const srcDir = path.join(root, 'src');
    if (!fs.existsSync(srcDir)) return { ok: false };

    watcher = fs.watch(srcDir, { recursive: true }, (_event, filename) => {
      if (!filename) return;
      const name = filename.toString();
      // ANYTHING under src/ can be the difference between a page and the dev
      // server's error screen: a .ts a component imports, a JSON file it reads,
      // an image an import points at. This used to be said only for the file
      // kinds the app itself edits, so breaking a .ts in an editor and fixing it
      // there left the preview on the error screen with nothing to nudge it —
      // the poll that gets it back only starts once a probe has failed, and no
      // probe was ever asked for.
      //
      // The app's own writes say it through markSelfWrite instead, which is why
      // they are skipped here.
      const changed = path.join(srcDir, name);
      if (!isSelfWrite(changed)) notePageMayHaveChanged(true);
      // JSON data files feed the CMS panel, not the page model.
      if (/\.json$/i.test(name)) {
        const full = path.join(srcDir, name);
        if (isSelfWrite(full)) return;
        if (watchCmsTimer) clearTimeout(watchCmsTimer);
        watchCmsTimer = setTimeout(() => send('cms:changed', {}), 200);
        return;
      }
      // Media under src/ is listed by the Assets panel now, so it has to hear
      // about changes there the same way it hears about public/.
      if (MEDIA_EXT.test(name)) {
        const full = path.join(srcDir, name);
        if (isSelfWrite(full)) return;
        if (watchAssetsTimer) clearTimeout(watchAssetsTimer);
        watchAssetsTimer = setTimeout(() => send('assets:changed', {}), 200);
        return;
      }
      if (/\.css$/i.test(name)) {
        const full = path.join(srcDir, name);
        if (isSelfWrite(full)) return;
        if (watchCssTimer) clearTimeout(watchCssTimer);
        watchCssTimer = setTimeout(() => send('css:changed', {}), 200);
        return;
      }
      if (!/\.(astro|md|mdx|html)$/i.test(name)) return;
      const full = path.join(srcDir, name);
      if (isSelfWrite(full)) return;
      watchPending.add(full);
      if (watchFsTimer) clearTimeout(watchFsTimer);
      watchFsTimer = setTimeout(() => {
        const files = [...watchPending];
        watchPending = new Set();
        send('fs:changed', { files });
      }, 150);
    });

    const publicDir = path.join(root, 'public');
    if (fs.existsSync(publicDir)) {
      assetsWatcher = fs.watch(publicDir, { recursive: true }, (_event, filename) => {
        if (filename && String(filename).startsWith('.')) return;
        const full = filename ? path.join(publicDir, filename.toString()) : null;
        if (full && isSelfWrite(full)) return;
        if (watchAssetsTimer) clearTimeout(watchAssetsTimer);
        watchAssetsTimer = setTimeout(() => send('assets:changed', {}), 200);
      });
    }
    return { ok: true };
  });
}

/**
 * Host calls on project:close, window closed, and before-quit. Watchers die,
 * pending sends are dropped, stamps are forgotten; IPC stays bound.
 */
export function cleanupWatch(): void {
  stopWatchers();
  cancelWatchTimers();
  if (pageChangeTimer) clearTimeout(pageChangeTimer);
  pageChangeTimer = null;
  pageChangeExternal = false;
  selfWrites.clear();
}

/**
 * Domain method other capabilities call before they touch disk. Stamp is
 * live for 1000ms and refreshable. Coalesces page:maybe-changed as an in-app
 * write. Does not require identity and does not throw if the file is missing.
 */
export function markSelfWrite(p: string): void {
  selfWrites.set(path.resolve(p), Date.now());
  notePageMayHaveChanged();
}
