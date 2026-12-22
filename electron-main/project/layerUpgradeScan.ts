import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR } from '../../shared/canvasProtocol.ts';
import { ELEMENT_STYLESHEET_REL, THIRD_PARTY_WRAPPER_REL, isElementStylesheetPath } from '../../shared/cascadeLayers.ts';
import { readCssImport } from '../../engine/css/layerStylesheet.ts';
import {
  isPackageSpec,
  stylesheetItemId,
  styleBlockItemId,
  thirdPartyItemId,
  type LayerUpgradeInventory,
  type LayerUpgradeItem,
  type LayerUpgradeSourceFile,
} from '../../engine/css/planLayerUpgrade.ts';
import { readCssLayers } from '../design-system/designSystemProject.ts';

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.astro', 'release', '.atomcrafter', CACHE_DIR]);
const STYLE_BLOCK = /<style\b([^>]*)>([\s\S]*?)<\/style>/gi;
const JS_CSS_IMPORT = /\bimport\s+(?:[^'"\n]*from\s+)?(['"])([^'"]+\.css)\1/g;

type TextFile = { rel: string; text: string };

function toPosix(rel: string): string {
  return rel.split(path.sep).join('/');
}

function listText(dir: string): TextFile[] {
  const out: TextFile[] = [];
  const walk = (abs: string, rel: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') && rel === '') continue;
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      const nextAbs = path.join(abs, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(nextAbs, nextRel);
        continue;
      }
      if (!entry.isFile()) continue;
      if (!/\.(css|astro|mjs|ts|js)$/i.test(entry.name)) continue;
      if (entry.name.startsWith('.')) continue;
      let text: string;
      try {
        text = fs.readFileSync(nextAbs, 'utf8');
      } catch {
        continue;
      }
      out.push({ rel: toPosix(nextRel), text });
    }
  };
  walk(dir, '');
  return out;
}

function isFrameworkSheet(rel: string): boolean {
  const base = rel.split('/').pop() ?? rel;
  return base === 'design-system.css' || base === 'framework.css';
}

function cssImports(css: string): string[] {
  const found: string[] = [];
  const re = /@import\s+([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css))) {
    const parsed = readCssImport(match[1] ?? '');
    if (parsed && isPackageSpec(parsed.url) && !parsed.layer) found.push(parsed.url);
  }
  return found;
}

function jsCssImports(source: string): string[] {
  const found: string[] = [];
  const re = new RegExp(JS_CSS_IMPORT.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const spec = match[2];
    if (spec && isPackageSpec(spec)) found.push(spec);
  }
  return found;
}

function styleBlocks(source: string): { index: number; scoped: boolean; css: string }[] {
  const out: { index: number; scoped: boolean; css: string }[] = [];
  const re = new RegExp(STYLE_BLOCK.source, 'gi');
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = re.exec(source))) {
    const attrs = match[1] ?? '';
    const css = match[2] ?? '';
    out.push({ index, scoped: !/\bis:global\b/i.test(attrs), css });
    index += 1;
  }
  return out;
}

export type { LayerUpgradeInventory };

export function scanLayerUpgrade(root: string): LayerUpgradeInventory {
  const files: LayerUpgradeSourceFile[] = listText(root);
  const items: LayerUpgradeItem[] = [];
  for (const file of files) {
    if (!file.rel.endsWith('.css')) continue;
    if (file.rel === THIRD_PARTY_WRAPPER_REL) continue;
    if (file.rel === ELEMENT_STYLESHEET_REL || isElementStylesheetPath(file.rel)) continue;
    items.push({
      id: stylesheetItemId(file.rel),
      kind: 'stylesheet',
      rel: file.rel,
      css: file.text,
      layer: isFrameworkSheet(file.rel) ? 'framework' : 'shared',
    });
    for (const spec of cssImports(file.text)) {
      items.push({
        id: thirdPartyItemId(file.rel, spec),
        kind: 'third-party',
        spec,
        rel: file.rel,
        form: 'css-import',
      });
    }
  }
  for (const file of files) {
    if (!file.rel.endsWith('.astro')) continue;
    for (const block of styleBlocks(file.text)) {
      items.push({
        id: styleBlockItemId(file.rel, block.index),
        kind: 'style-block',
        rel: file.rel,
        index: block.index,
        scoped: block.scoped,
        css: block.css,
      });
      for (const spec of cssImports(block.css)) {
        items.push({
          id: thirdPartyItemId(file.rel, spec),
          kind: 'third-party',
          spec,
          rel: file.rel,
          form: 'css-import',
        });
      }
    }
  }
  for (const file of files) {
    if (!/\.(astro|mjs|ts|js)$/i.test(file.rel)) continue;
    for (const spec of jsCssImports(file.text)) {
      items.push({
        id: thirdPartyItemId(file.rel, spec),
        kind: 'third-party',
        spec,
        rel: file.rel,
        form: 'js-import',
      });
    }
  }
  return { cssLayers: readCssLayers(root), files, items };
}
