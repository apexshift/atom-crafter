// Writes an Atom Design System project: the shared Astro scaffold, entitled
// project meta, the settings and CSS the renderer generated, and a layout import.

import fs from 'node:fs';
import path from 'node:path';
import { CSS_LAYER_ORDER_LINE, FRAMEWORK_LAYER } from '../../shared/cssLayers.ts';
import { designSystemEntitled } from '../../shared/designSystemEntitlement.ts';
import { scaffoldProject } from '../project/scaffold.ts';
import { DESIGN_SYSTEM_CSS, DESIGN_SYSTEM_JSON } from './designSystemMigrate.ts';
import { readProjectMeta } from '../documents/projectMeta.ts';
import { replaceProjectText } from '../documents/projectText.ts';

const NAME_RE = /^[A-Za-z0-9._-]+$/;
const BASE_LAYOUT = path.join('src', 'layouts', 'BaseLayout.astro');
const DESIGN_SYSTEM_HREF = '../styles/design-system.css';
const GLOBAL_STYLE_OPEN = /<style\b[^>]*\bis:global\b[^>]*>/i;

export type DesignSystemSeed = {
  settings: unknown;
  css: unknown;
};

export function readDesignSystemEntitled(root: string): boolean {
  return designSystemEntitled(readProjectMeta(root));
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

export function designSystemImport(href: string, layered: boolean): string {
  return layered ? `@import '${href}' layer(${FRAMEWORK_LAYER});` : `@import '${href}';`;
}

export function injectDesignSystemImport(source: string, href: string): string {
  const open = GLOBAL_STYLE_OPEN.exec(source);
  if (!open) return `<style is:global>\n  ${designSystemImport(href, false)}\n</style>\n${source}`;
  const start = open.index + open[0].length;
  const lead = /^\s*/.exec(source.slice(start))?.[0] ?? '';
  const order = start + lead.length;
  if (!source.startsWith(CSS_LAYER_ORDER_LINE, order)) {
    return `${source.slice(0, start)}\n  ${designSystemImport(href, false)}${source.slice(start)}`;
  }
  const at = order + CSS_LAYER_ORDER_LINE.length;
  const indent = lead.slice(lead.lastIndexOf('\n') + 1);
  return `${source.slice(0, at)}\n${indent}${designSystemImport(href, true)}${source.slice(at)}`;
}

function writeStamped(root: string, file: string, contents: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  replaceProjectText(root, file, contents);
}

export function writeAtomDesignSystemProject(dir: string, name: string, seed: DesignSystemSeed): string {
  if (typeof seed.css !== 'string' || !seed.settings || typeof seed.settings !== 'object') {
    throw new Error('Invalid Design System.');
  }
  scaffoldProject(dir, name, { starter: 'atom-design-system', designSystem: true });
  writeStamped(dir, path.join(dir, DESIGN_SYSTEM_JSON), JSON.stringify(seed.settings, null, 2));
  writeStamped(dir, path.join(dir, DESIGN_SYSTEM_CSS), seed.css);

  const layoutPath = path.join(dir, BASE_LAYOUT);
  writeStamped(dir, layoutPath, injectDesignSystemImport(fs.readFileSync(layoutPath, 'utf8'), DESIGN_SYSTEM_HREF));
  return dir;
}
