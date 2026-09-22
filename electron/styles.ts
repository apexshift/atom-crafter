// Styles — custom properties (css:*) and stylesheet list/read/write (style:*),
// one capability for both because a style:writeFile can touch the same
// declarations css:* edits: a successful write on either prefix sends
// css:changed, which is the only signal the Variables panel listens for.
// Global <style> in .astro files stays here too — Pages owns the page, not
// its stylesheet.

import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import { assertInProject } from './assertInProject.ts';
import * as cssVars from './cssVars.ts';
import { markSelfWrite } from './watch.ts';

type CssWriteResult = ReturnType<typeof cssVars.addVariable>;
type AddVariableEdit = Parameters<typeof cssVars.addVariable>[1];
type MoveVariableEdit = Parameters<typeof cssVars.moveVariable>[1];
type MoveSectionEdit = Parameters<typeof cssVars.moveSection>[1];
type SectionTitleEdit = Parameters<typeof cssVars.setSectionTitle>[1];
type RemoveSectionEdit = Parameters<typeof cssVars.removeSection>[1];
type MoveHeadingEdit = Parameters<typeof cssVars.moveHeading>[1];
type AddSectionEdit = Parameters<typeof cssVars.addSection>[1];
type SetVariableEdit = Parameters<typeof cssVars.setVariable>[1];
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
const CSS_SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.astro', 'release', '.avb']);

interface StyleFile {
  rel: string;
  name: string;
  path: string;
  size: number;
}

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

/**
 * Called once at app ready. Binds every css:* / style:* handle. Ignores
 * `getWindow`; uses `send`, `projectRoot()` and Watch's `markSelfWrite`.
 */
export function registerStyles({ send: s, projectRoot: pr, getWindow: _getWindow }: RegisterStylesBag): void {
  send = s;
  projectRoot = pr;

  // Every CSS custom property in the project, grouped the way the stylesheets
  // themselves group them — see cssVars.ts for what "the way" means.
  ipcMain.handle('css:variables', async () => {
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
  ipcMain.handle('css:addVariables', async (_e, { adds }: { adds?: AddVariableEdit[] }) => {
    const root = requireRoot();
    let last: CssWriteResult = { ok: true };
    for (const add of adds || []) {
      markSelfWrite(path.resolve(root, add.file));
      last = cssVars.addVariable(root, add);
      if (!last.ok) break;
    }
    if (last.ok) send('css:changed', {});
    return last;
  });

  // A row dragged to a new place: the declaration moves inside its rule, which is
  // where the order actually lives.
  ipcMain.handle(
    'css:moveVariables',
    async (_e, { moves }: { moves?: Array<MoveVariableEdit | MoveSectionEdit> }) => {
      const root = requireRoot();
      let last: CssWriteResult = { ok: true };
      for (const move of moves || []) {
        markSelfWrite(path.resolve(root, move.file));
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
  ipcMain.handle('css:setSectionTitle', async (_e, edit: SectionTitleEdit) => {
    const root = requireRoot();
    markSelfWrite(path.resolve(root, edit.file));
    const result = cssVars.setSectionTitle(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  // A heading is a line between declarations: removing it joins the runs either
  // side, and adding one splits them.
  ipcMain.handle('css:removeSection', async (_e, edit: RemoveSectionEdit) => {
    const root = requireRoot();
    markSelfWrite(path.resolve(root, edit.file));
    const result = cssVars.removeSection(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  ipcMain.handle('css:moveHeading', async (_e, edit: MoveHeadingEdit) => {
    const root = requireRoot();
    markSelfWrite(path.resolve(root, edit.file));
    const result = cssVars.moveHeading(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  ipcMain.handle('css:addSection', async (_e, edit: AddSectionEdit) => {
    const root = requireRoot();
    markSelfWrite(path.resolve(root, edit.file));
    const result = cssVars.addSection(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  // Renaming reaches every file that mentions the name, so it is one call rather
  // than one per file: the panel says which names become which, and either all of
  // them move or none does.
  ipcMain.handle(
    'css:renameVariables',
    async (_e, { renames }: { renames?: RenameVariablesEdit['renames'] }) => {
      const root = requireRoot();
      const edit: RenameVariablesEdit = { markWrite: markSelfWrite };
      if (renames !== undefined) edit.renames = renames;
      const result = cssVars.renameVariables(root, edit);
      if (result.ok) send('css:changed', {});
      return result;
    }
  );

  // One value, replaced where it sits. The old value is sent back with the new
  // one: if the file no longer says what the panel was showing, somebody else has
  // edited it and the offsets are meaningless.
  ipcMain.handle('css:setVariable', async (_e, edit: SetVariableEdit) => {
    const root = requireRoot();
    const abs = path.resolve(root, edit.file);
    markSelfWrite(abs);
    const result = cssVars.setVariable(root, edit);
    if (result.ok) send('css:changed', {});
    return result;
  });

  ipcMain.handle('style:listFiles', async () => {
    return { files: listCssFiles(requireRoot()) };
  });

  ipcMain.handle('style:listAstroStyles', async () => {
    return { files: listAstroStyleFiles(requireRoot()) };
  });

  ipcMain.handle('style:readFile', async (_e, filePath: string) => {
    const abs = assertInProject(filePath, requireRoot());
    return { css: fs.readFileSync(abs, 'utf8') };
  });

  // A whole-file replace, even for an .astro file's global <style> block —
  // the caller sends the file's full text either way. Custom properties can
  // live in either kind of file, so a write here notifies the Variables
  // panel the same as a css:* write does.
  ipcMain.handle('style:writeFile', async (_e, { filePath, css }: { filePath: string; css: string }) => {
    const abs = assertInProject(filePath, requireRoot());
    markSelfWrite(abs); // the watcher must not treat our own write as external
    fs.writeFileSync(abs, css, 'utf8');
    send('css:changed', {});
    return { ok: true };
  });
}

/**
 * Host calls as part of cleanupAll(). Styles owns no watcher or child — a
 * no-op is a valid cleanup here. Does not unbind IPC. Idempotent.
 */
export function cleanupStyles(): void {}
