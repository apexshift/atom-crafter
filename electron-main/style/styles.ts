// Styles — custom properties (css:*) and stylesheet list/read/write (style:*),
// one capability for both because a style:writeFile can touch the same
// declarations css:* edits: a successful write on either prefix sends
// css:changed, which is the only signal the Variables panel listens for.
// Global <style> in .astro files stays here too — Pages owns the page, not
// its stylesheet.

import { CACHE_DIR } from '../../shared/canvasProtocol.ts';
import { parseProjectRoot, type Digest } from '../../shared/domain/paths.ts';
import fs from 'node:fs';
import path from 'node:path';
import { openDocument } from '../../engine/document/documentHost.ts';
import { digestOf, projectFs, type WriteError } from '../documents/projectFs.ts';
import { settledWrite } from '../documents/writeBase.ts';
import { assertInProject } from '../documents/inProject.ts';
import * as cssVars from './cssVars.ts';
import { handle } from '../ipcHandle.ts';
import { parseCssAddSection, parseCssAddVariables, parseCssMoveHeading, parseCssMoveVariables, parseCssRemoveSection, parseCssRenameVariables, parseCssSectionTitle, parseCssSetVariable } from '../ipcRequests.ts';
import { parseOptionalProjectPath } from '../ipcParse.ts';
import { parseCssClassRename, parseCssRenameClass, parseStyleReadFile, parseStyleWriteFile } from './stylesRequests.ts';
import { previewClassRename, renameClass } from './classRename.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { CssMutationResult } from '../../shared/ipcContracts.ts';

// Wire shapes live in shared IpcChannels; only the main-side rename edit
// (which adds markWrite) is derived here.
type RenameVariablesEdit = Parameters<typeof cssVars.renameVariables>[1];

type Send = (channel: string, payload?: unknown) => void;
type ProjectRoot = () => string | null;

let send: Send = () => {};
let projectRoot: ProjectRoot = () => null;

// Root the caller can trust — every handle throws rather than fake a
// welcome-screen empty shape when nothing is open.
function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

// Where the style panel can author CSS: every stylesheet in the project, plus
// (added on the renderer side) the <style> blocks on the current page and in
// its components. Anything under node_modules, dist or the app's own generated
// config is skipped — those aren't the author's to edit.
const CSS_SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.astro', 'release', CACHE_DIR]);

type StyleFile = {
  rel: string;
  name: string;
  path: string;
  size: number;
};

function listCssFiles(root: string): StyleFile[] {
  const out: StyleFile[] = [];
  const walk = (dir: string, rel: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.') continue;
      const full = path.join(dir, entry.name);
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (CSS_SKIP_DIRS.has(entry.name)) continue;
        walk(full, relPath);
      } else if (/\.(css|scss|sass|less)$/i.test(entry.name)) {
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {
          /* unreadable — still list it, the read will report the error */
        }
        out.push({ rel: toPosix(relPath), name: entry.name, path: full, size });
      }
    }
  };
  walk(root, '');
  // Shallow paths first (src/styles/global.css before a deeply nested partial),
  // then alphabetical — the file you want is usually near the top of the tree.
  return out.sort((a, b) => {
    const da = a.rel.split('/').length;
    const db = b.rel.split('/').length;
    return da - db || a.rel.localeCompare(b.rel);
  });
}

// A component's `<style is:global>` is page CSS. Astro leaves those rules
// unhashed, so they style whatever the page renders — including elements that
// live in a different file from the one being edited, which is exactly the case
// the style panel used to be blind to. Scoped `<style>` blocks are deliberately
// left out: Astro hashes them to their own component's elements, so their rules
// can't reach a selection made from another file.
const ASTRO_GLOBAL_STYLE = /<style\b[^>]*\bis:global\b[^>]*>/i;
const ASTRO_SCAN_LIMIT = 512 * 1024; // a .astro file this big isn't a component

function listAstroStyleFiles(root: string): StyleFile[] {
  const out: StyleFile[] = [];
  const walk = (dir: string, rel: string): void => {
    let entries: fs.Dirent[];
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
        if (CSS_SKIP_DIRS.has(entry.name)) continue;
        walk(full, relPath);
        continue;
      }
      if (!/\.astro$/i.test(entry.name)) continue;
      try {
        const { size } = fs.statSync(full);
        if (size > ASTRO_SCAN_LIMIT) continue;
        if (!ASTRO_GLOBAL_STYLE.test(fs.readFileSync(full, 'utf8'))) continue;
        out.push({ rel: toPosix(relPath), name: entry.name, path: full, size });
      } catch {
        /* unreadable — nothing to offer for it */
      }
    }
  };
  // Only src/: components elsewhere aren't part of the page's CSS, and this
  // keeps the scan off node_modules and build output entirely.
  walk(path.join(root, 'src'), 'src');
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

export interface RegisterStylesBag {
  send: Send;
  projectRoot: ProjectRoot;
  getWindow: unknown;
}

export function registerStyles({ send: s, projectRoot: pr, getWindow: _getWindow }: RegisterStylesBag): void {
  send = s;
  projectRoot = pr;

  // Every CSS custom property in the project, grouped the way the stylesheets
  // themselves group them — see cssVars.ts for what "the way" means.
  handle('css:variables', parseOptionalProjectPath, async () => {
    const root = requireRoot();
    try {
      return cssVars.readVariables(root);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return { files: [], error: String(message || err) };
    }
  });

  // A variable added at the bottom of a group. One call carries several: a row in
  // a table of modes is one name in every mode, and a row in a family is one
  // property of every member.
  handle('css:addVariables', parseCssAddVariables, async ({ adds }) => {
    const root = requireRoot();
    let last: CssMutationResult = { ok: true };
    for (const add of adds || []) {
      last = cssVars.addVariable(root, add);
      if (!last.ok) break;
    }
    if (last.ok) send('css:changed', {});
    return last;
  });

  // A row dragged to a new place: the declaration moves inside its rule, which is
  // where the order actually lives.
  handle(
    'css:moveVariables',
    parseCssMoveVariables,
    async ({ moves }) => {
      const root = requireRoot();
      let last: CssMutationResult = { ok: true };
      for (const move of moves || []) {
        // A group carries its heading and every line under it; a row is one line.
        last = 'names' in move ? cssVars.moveSection(root, move) : cssVars.moveVariable(root, move);
        if (!last.ok) break;
      }
      if (last.ok) send('css:changed', {});
      return last;
    }
  );

  // A heading that is a comment rather than a shared name: renaming it rewrites
  // the comment, in place, the same way a value is written.
  handle('css:setSectionTitle', parseCssSectionTitle, async (edit) => {
    const root = requireRoot();
    const result = cssVars.setSectionTitle(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  // A heading is a line between declarations: removing it joins the runs either
  // side, and adding one splits them.
  handle('css:removeSection', parseCssRemoveSection, async (edit) => {
    const root = requireRoot();
    const result = cssVars.removeSection(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  handle('css:moveHeading', parseCssMoveHeading, async (edit) => {
    const root = requireRoot();
    const result = cssVars.moveHeading(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  handle('css:addSection', parseCssAddSection, async (edit) => {
    const root = requireRoot();
    const result = cssVars.addSection(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  // Renaming reaches every file that mentions the name, so it is one call rather
  // than one per file: the panel says which names become which, and either all of
  // them move or none does.
  handle(
    'css:renameVariables',
    parseCssRenameVariables,
    async ({ renames }) => {
      const root = requireRoot();
      const edit: RenameVariablesEdit = {};
      if (renames !== undefined) edit.renames = renames;
      const result = cssVars.renameVariables(root, edit);
      if (result.ok) send('css:changed', {});
      return result;
    }
  );

  handle('css:previewClassRename', parseCssClassRename, async (req) => previewClassRename(requireRoot(), req));

  handle('css:renameClass', parseCssRenameClass, async (req) => {
    const result = renameClass(requireRoot(), req);
    if (result.ok) send('css:changed', {});
    return result;
  });

  // One value, replaced where it sits. The old value is sent back with the new
  // one: if the file no longer says what the panel was showing, somebody else has
  // edited it and the offsets are meaningless.
  handle('css:setVariable', parseCssSetVariable, async (edit) => {
    const root = requireRoot();
    const abs = path.resolve(root, edit.file);
    const result = cssVars.setVariable(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  handle('style:listFiles', parseOptionalProjectPath, async () => {
    return { files: listCssFiles(requireRoot()) };
  });

  handle('style:listAstroStyles', parseOptionalProjectPath, async () => {
    return { files: listAstroStyleFiles(requireRoot()) };
  });

  handle('style:readFile', parseStyleReadFile, async (filePath) => {
    const abs = assertInProject(filePath, requireRoot());
    const bytes = fs.readFileSync(abs);
    return { css: bytes.toString('utf8'), digest: digestOf(bytes) };
  });

  // A whole-file replace, even for an .astro file's global <style> block —
  // the caller sends the file's full text either way. Custom properties can
  // live in either kind of file, so a write here notifies the Variables
  // panel the same as a css:* write does.
  handle('style:writeFile', parseStyleWriteFile, async ({ filePath, css, baseDigest }) => {
    const abs = path.resolve(filePath);
    const settled = settledWrite(abs, writeStyleText(abs, css, baseDigest), css);
    if (!settled.ok) return settled;
    send('css:changed', {});
    return { ok: true, digest: settled.digest };
  });
}

function refuseStyleFollowUp(): () => void {
  throw new Error('A style-file save does not schedule a follow-up.');
}

function writeStyleText(absolute: string, css: string, baseDigest: Digest | null): Result<{ digest: Digest }, WriteError> {
  const parsed = parseProjectRoot(requireRoot());
  if (!parsed.ok) throw new Error(parsed.error.message);
  const rel = path.relative(parsed.value, path.resolve(absolute)).split(path.sep).join('/');
  const writeAt = (text: string, base: Digest | null): Result<{ digest: Digest }, WriteError> =>
    projectFs.write(parsed.value, rel, Buffer.from(text, 'utf8'), { baseDigest: base });
  if (baseDigest === null) return writeAt(css, null);
  const failure: { error: WriteError | null } = { error: null };
  const host = openDocument<string>(baseDigest, {
    readDigest: () => digestOf(fs.readFileSync(absolute)),
    write: (bytes, writeBase) => {
      const attempt = writeAt(bytes, writeBase);
      if (!attempt.ok) failure.error = attempt.error;
      return attempt;
    },
  }, refuseStyleFollowUp);
  host.intent(css);
  const saved = host.save(css);
  if (saved.ok) return ok({ digest: saved.digest });
  if (saved.status === 'conflict' || failure.error?.code === 'conflict') {
    return err(failure.error ?? { code: 'conflict', message: 'The file changed since it was read.' });
  }
  throw new Error(failure.error?.message ?? 'The write failed.');
}

/**
 * Host calls as part of cleanupAll(). Styles owns no watcher or child — a
 * no-op is a valid cleanup here. Does not unbind IPC. Idempotent.
 */
export function cleanupStyles(): void {}
