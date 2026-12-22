import postcss from 'postcss';
import {
  CSS_LAYERS_DECLINED,
  CSS_LAYERS_VERSION,
  ELEMENT_STYLESHEET_REL,
  THIRD_PARTY_WRAPPER_REL,
  isElementStylesheetPath,
  type CssLayersMarker,
} from '../../shared/cascadeLayers.ts';
import type { LayerUpgradeInventory, LayerUpgradeItem, LayerUpgradeSourceFile } from '../../shared/layerUpgrade.ts';
import { layerStylesheetText, readCssImport } from './layerStylesheet.ts';

export type { LayerUpgradeInventory, LayerUpgradeItem, LayerUpgradeSourceFile };

export type LayerUpgradeInput = {
  cssLayers: CssLayersMarker | null;
  files: readonly LayerUpgradeSourceFile[];
  items: readonly LayerUpgradeItem[];
  ticked: ReadonlySet<string>;
};

export type LayerUpgradeRewrite = { rel: string; before: string | null; after: string };

export type LayerUpgradePlan = {
  rewrites: readonly LayerUpgradeRewrite[];
  cssLayers: typeof CSS_LAYERS_VERSION;
};

const STYLE_BLOCK = /<style\b([^>]*)>([\s\S]*?)<\/style>/gi;
const JS_IMPORT =
  /^([ \t]*import\s+(?:[^'"\n]*from\s+)?)(['"])([^'"]+)\2;?[ \t]*\r?\n?/gm;

export function stylesheetItemId(rel: string): string {
  return `css:${rel}`;
}

export function styleBlockItemId(rel: string, index: number): string {
  return `style:${rel}#${index}`;
}

export function thirdPartyItemId(rel: string, spec: string): string {
  return `pkg:${rel}:${spec}`;
}

export function isPackageSpec(spec: string): boolean {
  const clean = spec.trim();
  if (!clean) return false;
  if (clean.startsWith('.') || clean.startsWith('/')) return false;
  if (clean.startsWith('http://') || clean.startsWith('https://')) return true;
  return true;
}

function posixDir(rel: string): string {
  const slash = rel.lastIndexOf('/');
  return slash === -1 ? '' : rel.slice(0, slash);
}

export function posixRelativeImport(fromFile: string, toFile: string): string {
  const fromParts = posixDir(fromFile).split('/').filter(Boolean);
  const toParts = toFile.split('/').filter(Boolean);
  let i = 0;
  while (i < fromParts.length && i < toParts.length && fromParts[i] === toParts[i]) i += 1;
  const up = fromParts.length - i;
  const downs = toParts.slice(i);
  const rel = [...Array.from({ length: up }, () => '..'), ...downs].join('/');
  if (!rel) return `./${toFile.split('/').pop() ?? toFile}`;
  return rel.startsWith('.') ? rel : `./${rel}`;
}

function dropCssImports(css: string, specs: ReadonlySet<string>): string {
  if (specs.size === 0) return css;
  try {
    const root = postcss.parse(css);
    root.walkAtRules('import', (at) => {
      const parsed = readCssImport(at.params);
      if (parsed && specs.has(parsed.url)) at.remove();
    });
    return root.toString();
  } catch {
    return css;
  }
}

function dropJsImports(source: string, specs: ReadonlySet<string>): string {
  if (specs.size === 0) return source;
  return source.replace(JS_IMPORT, (full, _pre: string, _quote: string, spec: string) =>
    specs.has(spec) ? '' : full,
  );
}

function replaceStyleInner(source: string, index: number, nextInner: string): string {
  let n = 0;
  const re = new RegExp(STYLE_BLOCK.source, 'gi');
  return source.replace(re, (full, attrs: string) => {
    if (n++ !== index) return full;
    const body = nextInner.endsWith('\n') ? nextInner : `${nextInner}\n`;
    return `<style${attrs}>\n${body}</style>`;
  });
}

function withJsImport(source: string, spec: string): string {
  if (source.includes(spec)) return source;
  const line = `import '${spec}';\n`;
  if (source.startsWith('---')) {
    const openEnd = source.indexOf('\n');
    if (openEnd === -1) return `---\n${line}${source.slice(3)}`;
    return `${source.slice(0, openEnd + 1)}${line}${source.slice(openEnd + 1)}`;
  }
  return `---\n${line}---\n${source}`;
}

function pickWrapperHost(files: readonly LayerUpgradeSourceFile[]): string | null {
  const astro = files.filter((file) => file.rel.endsWith('.astro'));
  const layout = astro.find((file) => file.rel.includes('/layouts/'));
  if (layout) return layout.rel;
  const page = astro.find((file) => file.rel.includes('/pages/'));
  if (page) return page.rel;
  return astro[0]?.rel ?? null;
}

function takeFile(drafts: Map<string, { before: string | null; after: string }>, rel: string, original: string): string {
  const current = drafts.get(rel);
  return current?.after ?? original;
}

function writeFile(
  drafts: Map<string, { before: string | null; after: string }>,
  originals: Map<string, string>,
  rel: string,
  after: string,
): void {
  const before = originals.has(rel) ? originals.get(rel)! : null;
  if (before === after) {
    drafts.delete(rel);
    return;
  }
  drafts.set(rel, { before, after });
}

export function planLayerUpgrade(input: LayerUpgradeInput): LayerUpgradePlan {
  if (input.cssLayers === CSS_LAYERS_VERSION) {
    return { rewrites: [], cssLayers: CSS_LAYERS_VERSION };
  }

  const originals = new Map(input.files.map((file) => [file.rel, file.text]));
  const drafts = new Map<string, { before: string | null; after: string }>();
  const ticked = input.ticked;
  const tickedThirdParty = input.items.filter(
    (item): item is Extract<LayerUpgradeItem, { kind: 'third-party' }> =>
      item.kind === 'third-party' && ticked.has(item.id),
  );
  const specsByFile = new Map<string, Set<string>>();
  for (const item of tickedThirdParty) {
    const set = specsByFile.get(item.rel) ?? new Set<string>();
    set.add(item.spec);
    specsByFile.set(item.rel, set);
  }

  for (const item of input.items) {
    if (item.kind !== 'stylesheet' || !ticked.has(item.id)) continue;
    if (item.rel === ELEMENT_STYLESHEET_REL || isElementStylesheetPath(item.rel)) continue;
    const current = takeFile(drafts, item.rel, originals.get(item.rel) ?? item.css);
    const dropped = dropCssImports(current, specsByFile.get(item.rel) ?? new Set());
    const next = layerStylesheetText(dropped, [], item.layer);
    if (next != null) writeFile(drafts, originals, item.rel, next);
  }

  const blocks = input.items.filter(
    (item): item is Extract<LayerUpgradeItem, { kind: 'style-block' }> => item.kind === 'style-block',
  );
  const byFile = new Map<string, Extract<LayerUpgradeItem, { kind: 'style-block' }>[]>();
  for (const item of blocks) {
    const list = byFile.get(item.rel) ?? [];
    list.push(item);
    byFile.set(item.rel, list);
  }
  for (const [rel, list] of byFile) {
    let source = dropJsImports(
      takeFile(drafts, rel, originals.get(rel) ?? ''),
      specsByFile.get(rel) ?? new Set(),
    );
    const ordered = [...list].sort((a, b) => a.index - b.index);
    for (const item of ordered) {
      if (!ticked.has(item.id)) continue;
      const wrapped = layerStylesheetText(dropCssImports(item.css, specsByFile.get(rel) ?? new Set()), [], 'shared');
      if (wrapped == null) continue;
      source = replaceStyleInner(source, item.index, wrapped);
    }
    writeFile(drafts, originals, rel, source);
  }

  for (const [rel, specs] of specsByFile) {
    if (drafts.has(rel)) continue;
    const original = originals.get(rel);
    if (original == null) continue;
    writeFile(drafts, originals, rel, dropJsImports(dropCssImports(original, specs), specs));
  }

  if (tickedThirdParty.length > 0) {
    const specs = [...new Set(tickedThirdParty.map((item) => item.spec))];
    const wrapper = layerStylesheetText('', specs, 'framework');
    if (wrapper != null) writeFile(drafts, originals, THIRD_PARTY_WRAPPER_REL, wrapper);
    const host = pickWrapperHost(input.files);
    if (host) {
      const spec = posixRelativeImport(host, THIRD_PARTY_WRAPPER_REL);
      const current = takeFile(drafts, host, originals.get(host) ?? '');
      writeFile(drafts, originals, host, withJsImport(current, spec));
    }
  }

  const rewrites: LayerUpgradeRewrite[] = [...drafts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([rel, change]) => ({ rel, before: change.before, after: change.after }));

  return { rewrites, cssLayers: CSS_LAYERS_VERSION };
}

export function planLayerDecline(cssLayers: CssLayersMarker | null): CssLayersMarker {
  if (cssLayers === CSS_LAYERS_VERSION) return CSS_LAYERS_VERSION;
  return CSS_LAYERS_DECLINED;
}
