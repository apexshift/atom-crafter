// Writes an Atom Design System project: the shared Astro scaffold, entitled
// project meta, the settings and CSS the renderer generated, and a layout import.

import fs from 'node:fs';
import path from 'node:path';
import {
  CSS_LAYERS_VERSION,
  cssLayersOf,
  type CssLayersMarker,
} from '../../shared/cascadeLayers.ts';
import { designSystemEntitled } from '../../shared/designSystemEntitlement.ts';
import { readProjectMeta, writeProjectMeta } from '../documents/projectMeta.ts';
import { replaceProjectText } from '../documents/projectText.ts';
import { layerNewProjectStyles } from '../project/layerNewProject.ts';
import { scaffoldProject } from '../project/scaffold.ts';
import { DESIGN_SYSTEM_CSS, DESIGN_SYSTEM_JSON } from './designSystemMigrate.ts';

const NAME_RE = /^[A-Za-z0-9._-]+$/;
const BASE_LAYOUT = path.join('src', 'layouts', 'BaseLayout.astro');
const IMPORT_LINE = "@import '../styles/design-system.css';";
const GLOBAL_STYLE_OPEN = /<style\b[^>]*\bis:global\b[^>]*>/i;

export type DesignSystemSeed = {
  settings: unknown;
  css: unknown;
};

function isMetaRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function recordNewProjectMeta(dir: string, starter: string, designSystem: boolean): void {
  const existing = readProjectMeta(dir);
  let version = 1;
  let entitled = designSystem;
  if (isMetaRecord(existing)) {
    const priorVersion = existing['version'];
    const priorDesign = existing['designSystem'];
    if (typeof priorVersion === 'number') version = priorVersion;
    if (priorDesign === true) entitled = true;
  }
  writeProjectMeta(dir, {
    version,
    starter,
    designSystem: entitled,
    cssLayers: CSS_LAYERS_VERSION,
  });
}

export function readDesignSystemEntitled(root: string): boolean {
  return designSystemEntitled(readProjectMeta(root));
}

export function readCssLayers(root: string): CssLayersMarker | null {
  return cssLayersOf(readProjectMeta(root));
}

export function writeCssLayers(dir: string, cssLayers: CssLayersMarker | null): CssLayersMarker | null {
  const existing = readProjectMeta(dir);
  const previous = cssLayersOf(existing);
  const record = isMetaRecord(existing) ? existing : {};
  const version = typeof record['version'] === 'number' ? record['version'] : 1;
  const starter = typeof record['starter'] === 'string' ? record['starter'] : 'existing';
  const entitled = record['designSystem'] === true;
  writeProjectMeta(dir, {
    version,
    starter,
    designSystem: entitled,
    ...(cssLayers == null ? {} : { cssLayers }),
  });
  return previous;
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

function writeStamped(root: string, file: string, contents: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  replaceProjectText(root, file, contents);
}

export function writeAtomDesignSystemProject(dir: string, name: string, seed: DesignSystemSeed): string {
  if (typeof seed.css !== 'string' || !seed.settings || typeof seed.settings !== 'object') {
    throw new Error('Invalid Design System.');
  }
  scaffoldProject(dir, name);

  writeProjectMeta(dir, {
    version: 1,
    starter: 'atom-design-system',
    designSystem: true,
    cssLayers: CSS_LAYERS_VERSION,
  });
  writeStamped(dir, path.join(dir, DESIGN_SYSTEM_JSON), JSON.stringify(seed.settings, null, 2));
  writeStamped(dir, path.join(dir, DESIGN_SYSTEM_CSS), seed.css);

  const layoutPath = path.join(dir, BASE_LAYOUT);
  const layout = fs.readFileSync(layoutPath, 'utf8');
  const next = injectImport(layout);
  if (next !== layout) writeStamped(dir, layoutPath, next);
  layerNewProjectStyles(dir);
  return dir;
}
