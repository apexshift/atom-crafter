// Breakpoints IPC (#210) — read/write/remove .atomcrafter/breakpoints.json.
//
// Independent of atomcrafter.framework.json/Framework's enabled state: every
// project has a breakpoint list, seeded with Bricks-matched defaults the
// first time it's read, the same way a project has a page tree whether or
// not Framework is on.

import { CACHE_DIR } from '../../shared/canvasProtocol.ts';
import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import {
  DEFAULT_BREAKPOINTS,
  isValidBreakpointList,
  RESERVED_BREAKPOINT_IDS,
  type Breakpoint,
} from '../../shared/breakpoints.ts';
import type { BreakpointModelFile, BreakpointsWriteRequest } from '../../shared/ipcContracts.ts';
import { removeProjectFile, writeProjectText } from '../fs/projectText.ts';
import { markSelfWrite } from '../project/watch.ts';
import { BREAKPOINTS_JSON_REL } from '../design-system/designSystemMigrate.ts';

type ProjectRoot = () => string | null;

let projectRoot: ProjectRoot = () => null;

function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

export const BREAKPOINTS_JSON = BREAKPOINTS_JSON_REL;

// Same skip set styles.ts uses for stylesheet walks — keep the model-file
// scan off node_modules / build output / the app's own generated config.
const MODEL_SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.astro', 'release', CACHE_DIR]);
const MODEL_MARKER = 'atomcrafter:model';
const ASTRO_SCAN_LIMIT = 512 * 1024;

function writeBreakpoints(jsonPath: string, breakpoints: unknown): void {
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  markSelfWrite(jsonPath);
  writeProjectText(requireRoot(), jsonPath, JSON.stringify(breakpoints, null, 2) + '\n');
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

/**
 * Every .css / .astro file under the project that currently holds a compiled
 * style-model block (#214). The engine-backed breakpoint actions (base flip,
 * delete, pause) rewrite these and nothing else — hand-authored CSS outside
 * the markers is never touched. Astro scan covers every `<style>` region
 * (scoped and global), not only `is:global`.
 */
export function listModelFiles(root: string): BreakpointModelFile[] {
  const out: BreakpointModelFile[] = [];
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

function isBreakpointsWriteRequest(value: unknown): value is BreakpointsWriteRequest {
  // Payload envelope only — list shape is checked with isValidBreakpointList
  // before the file write (#792).
  if (!value || typeof value !== 'object') return false;
  return Array.isArray(Reflect.get(value, 'breakpoints'));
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
export function registerBreakpoints({ projectRoot: pr }: RegisterDeps): void {
  projectRoot = pr;

  ipcMain.handle(
    'breakpoints:read',
    async (): Promise<Breakpoint[] | { error: string }> => {
      const root = requireRoot();
      const jsonPath = path.join(root, BREAKPOINTS_JSON);
      if (!fs.existsSync(jsonPath)) {
        writeBreakpoints(jsonPath, DEFAULT_BREAKPOINTS);
        return DEFAULT_BREAKPOINTS;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      } catch (err) {
        return { error: String(errorMessage(err) || err) };
      }
      // Valid JSON that isn't a valid breakpoint list (a hand edit dropped
      // `base` from every entry, an empty array, …) is an error too — the
      // caller falls back to defaults the same way it does for a parse
      // failure, rather than passing a list downstream that would throw the
      // first time something asks for the base breakpoint.
      if (!isValidBreakpointList(parsed)) {
        return {
          error:
            '.atomcrafter/breakpoints.json must be a non-empty array with exactly one entry flagged base' +
            ` and no id spelled ${RESERVED_BREAKPOINT_IDS.map((id) => `"${id}"`).join(' or ')} (reserved for canvas view-modes)`,
        };
      }
      return parsed;
    }
  );

  ipcMain.handle('breakpoints:write', async (_e, payload: unknown): Promise<{ ok: true }> => {
    if (!isBreakpointsWriteRequest(payload)) {
      throw new Error('breakpoints:write expects { breakpoints }');
    }
    const { breakpoints } = payload;
    // Same shape gate as read (#792): refuse reserved ids, missing/duplicate base,
    // and duplicate maxWidth so disk never holds a list that mis-attributes media.
    if (!isValidBreakpointList(breakpoints)) {
      throw new Error(
        '.atomcrafter/breakpoints.json must be a non-empty array with exactly one entry flagged base, ' +
          'unique maxWidth values (including at most one null/fills), ' +
          `and no id spelled ${RESERVED_BREAKPOINT_IDS.map((id) => `"${id}"`).join(' or ')} (reserved for canvas view-modes)`,
      );
    }
    const root = requireRoot();
    const jsonPath = path.join(root, BREAKPOINTS_JSON);
    writeBreakpoints(jsonPath, breakpoints);
    return { ok: true };
  });

  ipcMain.handle('breakpoints:remove', async (): Promise<{ ok: true }> => {
    const root = requireRoot();
    const jsonPath = path.join(root, BREAKPOINTS_JSON);
    if (fs.existsSync(jsonPath)) {
      markSelfWrite(jsonPath);
      try {
        removeProjectFile(root, jsonPath);
      } catch {
        /* already gone */
      }
    }
    return { ok: true };
  });

  ipcMain.handle(
    'breakpoints:listModelFiles',
    async (): Promise<{ files: BreakpointModelFile[] }> => {
      return { files: listModelFiles(requireRoot()) };
    }
  );
}

export function cleanupBreakpoints(): void {}
