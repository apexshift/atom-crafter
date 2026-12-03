// Framework IPC — read/write atomcrafter.framework.json and framework.css.
// On the first write the renderer passes the already-generated CSS string;
// this module handles only file-system concerns.

import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import type { FrameworkWriteRequest, FrameworkWriteResult } from '../../shared/ipcContracts.ts';
import { removeProjectFile, writeProjectText } from '../fs/projectText.ts';
import { markSelfWrite } from '../project/watch.ts';
import { DESIGN_SYSTEM_CSS, DESIGN_SYSTEM_JSON, rewriteDesignSystemImports } from './designSystemMigrate.ts';
import { readDesignSystemEntitled } from './designSystemProject.ts';

type ProjectRoot = () => string | null;

let projectRoot: ProjectRoot = () => null;

function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

const LEGACY_CSS = 'framework.css';
const LEGACY_CSS_STYLES = path.join('src', 'styles', 'framework.css');

// Find the base Astro layout for import injection. Prefers
// src/layouts/Layout.astro; falls back to whichever layout file is imported
// by the most pages (measured by file-content grep).
function findBaseLayout(root: string): string | null {
  const preferred = path.join(root, 'src', 'layouts', 'Layout.astro');
  if (fs.existsSync(preferred)) return preferred;

  const layoutDir = path.join(root, 'src', 'layouts');
  let layouts: string[];
  try {
    layouts = fs.readdirSync(layoutDir).filter((f) => /\.astro$/i.test(f));
  } catch {
    return null;
  }
  if (layouts.length === 0) return null;
  const only = layouts[0];
  if (layouts.length === 1 && only !== undefined) return path.join(layoutDir, only);

  // Count how many page files import each layout by scanning src/pages/.
  const pagesDir = path.join(root, 'src', 'pages');
  let pageFiles: string[] = [];
  try {
    pageFiles = walkAstro(pagesDir);
  } catch {
    /* no pages dir */
  }
  const pageContents = pageFiles.map((f) => {
    try {
      return fs.readFileSync(f, 'utf8');
    } catch {
      return '';
    }
  });

  let best: string | null = null;
  let bestCount = -1;
  for (const name of layouts) {
    const stem = name.replace(/\.astro$/i, '');
    const count = pageContents.filter((c) => c.includes(stem)).length;
    if (count > bestCount) {
      bestCount = count;
      best = name;
    }
  }
  return best ? path.join(layoutDir, best) : null;
}

function walkAstro(dir: string): string[] {
  const out: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...walkAstro(full));
    } else if (/\.astro$/i.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

const GLOBAL_STYLE_OPEN = /<style\b[^>]*\bis:global\b[^>]*>/i;

function posixRel(fromDir: string, toFile: string): string {
  let rel = path.relative(fromDir, toFile).split(path.sep).join('/');
  if (!rel.startsWith('.')) rel = './' + rel;
  return rel;
}

function importLineFor(layoutPath: string, cssPath: string): string {
  return `@import '${posixRel(path.dirname(layoutPath), cssPath)}';`;
}

// Inject @import into the first <style is:global> block in the file.
// If no such block exists, prepend one. Returns the modified source.
function injectImport(source: string, importLine: string): string {
  const openMatch = GLOBAL_STYLE_OPEN.exec(source);
  if (openMatch) {
    const insertAt = openMatch.index + openMatch[0].length;
    return source.slice(0, insertAt) + '\n  ' + importLine + source.slice(insertAt);
  }
  return `<style is:global>\n  ${importLine}\n</style>\n` + source;
}

function isFrameworkWriteRequest(value: unknown): value is FrameworkWriteRequest {
  if (!value || typeof value !== 'object') return false;
  const css = Reflect.get(value, 'css');
  const settings = Reflect.get(value, 'settings');
  return typeof css === 'string' && !!settings && typeof settings === 'object';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

interface RegisterDeps {
  projectRoot: ProjectRoot;
  // unused — accepted so callers pass one Host bag
  send?: (channel: string, payload?: unknown) => void;
  getWindow?: () => unknown;
}

/**
 * @param bag Host bag — only `projectRoot` is used.
 */
export function registerFramework({ projectRoot: pr }: RegisterDeps): void {
  projectRoot = pr;

  ipcMain.handle('design-system:entitled', async (_e, projectPath: unknown): Promise<boolean> => {
    const root = typeof projectPath === 'string' && projectPath.length > 0 ? projectPath : requireRoot();
    return readDesignSystemEntitled(root);
  });

  ipcMain.handle('design-system:read', async (): Promise<unknown> => {
    const root = requireRoot();
    const jsonPath = path.join(root, DESIGN_SYSTEM_JSON);
    if (!fs.existsSync(jsonPath)) return null;
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      return parsed;
    } catch (err) {
      return { error: String(errorMessage(err) || err) };
    }
  });

  ipcMain.handle('design-system:write', async (_e, payload: unknown): Promise<FrameworkWriteResult> => {
    if (!isFrameworkWriteRequest(payload)) {
      throw new Error('design-system:write expects { settings, css }');
    }
    const { settings, css } = payload;
    const root = requireRoot();
    const jsonPath = path.join(root, DESIGN_SYSTEM_JSON);
    const cssPath = path.join(root, DESIGN_SYSTEM_CSS);
    const legacyCssPath = path.join(root, LEGACY_CSS);

    const isFirstWrite = !fs.existsSync(jsonPath);

    fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
    fs.mkdirSync(path.dirname(cssPath), { recursive: true });

    markSelfWrite(jsonPath);
    markSelfWrite(cssPath);

    writeProjectText(root, jsonPath, JSON.stringify(settings, null, 2));
    writeProjectText(root, cssPath, css);

    for (const leftover of [legacyCssPath, path.join(root, LEGACY_CSS_STYLES)]) {
      if (leftover === cssPath || !fs.existsSync(leftover)) continue;
      markSelfWrite(leftover);
      try {
        removeProjectFile(root, leftover);
      } catch {
        /* leftover from the old path */
      }
    }

    const layoutPath = findBaseLayout(root);
    if (!layoutPath) {
      return isFirstWrite ? { ok: true, needsManualImport: true } : { ok: true };
    }

    let source: string;
    try {
      source = fs.readFileSync(layoutPath, 'utf8');
    } catch {
      return isFirstWrite ? { ok: true, needsManualImport: true } : { ok: true };
    }

    const importLine = importLineFor(layoutPath, cssPath);
    if (source.includes(importLine)) return { ok: true };

    const rewritten = rewriteDesignSystemImports(source);
    const next = rewritten !== source
      ? rewritten
      : isFirstWrite
        ? injectImport(source, importLine)
        : source;
    if (next === source) return { ok: true };

    markSelfWrite(layoutPath);
    writeProjectText(root, layoutPath, next);
    return { ok: true };
  });

  ipcMain.handle('design-system:remove', async (): Promise<{ ok: true }> => {
    const root = requireRoot();
    const jsonPath = path.join(root, DESIGN_SYSTEM_JSON);
    const cssPath = path.join(root, DESIGN_SYSTEM_CSS);
    const legacyCssPath = path.join(root, LEGACY_CSS);
    const legacyStyles = path.join(root, LEGACY_CSS_STYLES);

    for (const file of [jsonPath, cssPath, legacyCssPath, legacyStyles]) {
      if (!fs.existsSync(file)) continue;
      markSelfWrite(file);
      try {
        removeProjectFile(root, file);
      } catch {
        /* already gone */
      }
    }

    const layoutPath = findBaseLayout(root);
    if (!layoutPath) return { ok: true };

    let source: string;
    try {
      source = fs.readFileSync(layoutPath, 'utf8');
    } catch {
      return { ok: true };
    }

    const importLine = importLineFor(layoutPath, cssPath);
    let next = rewriteDesignSystemImports(source).split(importLine).join('');
    next = next.split("@import '../styles/design-system.css';").join('');
    next = next.split('@import "../styles/design-system.css";').join('');
    next = next.replace(/<style is:global>\s*<\/style>\s*/i, '');
    if (next !== source) {
      markSelfWrite(layoutPath);
      writeProjectText(root, layoutPath, next);
    }
    return { ok: true };
  });
}

export function cleanupFramework(): void {}
