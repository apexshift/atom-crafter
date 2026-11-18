// Writes an Atom Design System project: the shared Astro scaffold, entitled
// project meta, the settings and CSS the renderer generated, and a layout import.

import fs from 'node:fs';
import path from 'node:path';
import { designSystemEntitled } from '../../shared/designSystemEntitlement.ts';
import { scaffoldProject } from '../project/scaffold.ts';
import { DESIGN_SYSTEM_CSS, DESIGN_SYSTEM_JSON } from './designSystemMigrate.ts';
import { markSelfWrite } from '../project/watch.ts';

const NAME_RE = /^[A-Za-z0-9._-]+$/;
const PROJECT_META = path.join('.atomcrafter', 'project.json');
const BASE_LAYOUT = path.join('src', 'layouts', 'BaseLayout.astro');
const IMPORT_LINE = "@import '../styles/design-system.css';";
const GLOBAL_STYLE_OPEN = /<style\b[^>]*\bis:global\b[^>]*>/i;

export type DesignSystemSeed = {
  settings: unknown;
  css: unknown;
};

export function readDesignSystemEntitled(root: string): boolean {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(root, PROJECT_META), 'utf8'));
    return designSystemEntitled(raw);
  } catch {
    return false;
  }
}

export function atomDesignSystemDir(parentPath: string, name: string): string {
  if (!parentPath || !fs.existsSync(parentPath)) {
    throw new Error('Choose where the site should go first.');
  }
  const folder = name.trim();
  if (!folder || !NAME_RE.test(folder)) {
    throw new Error('Use letters, numbers, dashes, dots or underscores for the folder name.');
  }
  const dir = path.join(parentPath, folder);
  if (fs.existsSync(dir)) throw new Error(`${folder} already exists in that folder.`);
  return dir;
}

function injectImport(source: string): string {
  if (source.includes(IMPORT_LINE)) return source;
  const open = GLOBAL_STYLE_OPEN.exec(source);
  if (!open) return `<style is:global>\n  ${IMPORT_LINE}\n</style>\n${source}`;
  const at = open.index + open[0].length;
  return `${source.slice(0, at)}\n  ${IMPORT_LINE}${source.slice(at)}`;
}

function writeStamped(file: string, contents: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  markSelfWrite(file);
  fs.writeFileSync(file, contents, 'utf8');
}

export function writeAtomDesignSystemProject(dir: string, name: string, seed: DesignSystemSeed): string {
  if (typeof seed.css !== 'string' || !seed.settings || typeof seed.settings !== 'object') {
    throw new Error('Invalid Design System.');
  }
  scaffoldProject(dir, name);

  const meta = { version: 1, starter: 'atom-design-system', designSystem: true };
  writeStamped(path.join(dir, PROJECT_META), `${JSON.stringify(meta, null, 2)}\n`);
  writeStamped(path.join(dir, DESIGN_SYSTEM_JSON), JSON.stringify(seed.settings, null, 2));
  writeStamped(path.join(dir, DESIGN_SYSTEM_CSS), seed.css);

  const layoutPath = path.join(dir, BASE_LAYOUT);
  const layout = fs.readFileSync(layoutPath, 'utf8');
  const next = injectImport(layout);
  if (next !== layout) writeStamped(layoutPath, next);
  return dir;
}
