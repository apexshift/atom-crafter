import postcss, { type ChildNode, type Root } from 'postcss';
import {
  CSS_LAYER_ORDER_LINE,
  CSS_LAYERS_VERSION,
  FRAMEWORK_LAYER,
  type CssLayersMarker,
} from '../../shared/cssLayers.ts';

export type LayerSourceKind = 'stylesheet' | 'astro';

export type LayerSource = { path: string; kind: LayerSourceKind; text: string };

export type ThirdPartyImport = { path: string; specifier: string };

export type LayerUpgradeInput = {
  sources: readonly LayerSource[];
  designSystemPath: string | null;
  wrapperPath: string;
  unticked: ReadonlySet<string>;
  marker: CssLayersMarker | null;
};

export type PlannedWrite = { path: string; before: string | null; after: string };

export type LayerUpgradeFileKind = LayerSourceKind | 'framework' | 'wrapper';

export type LayerUpgradeFile = { path: string; kind: LayerUpgradeFileKind; ticked: boolean };

export type LayerUpgradePlan = { files: LayerUpgradeFile[]; writes: PlannedWrite[] };

type Routing = { designSystem: string | null; wrapper: string | null };

type Context = { known: ReadonlySet<string>; designSystem: string | null };

type Moved = { specifier: string; line: string };

type Rewrite = { text: string; moved: Moved[]; designSystem: boolean };

type ImportKind = 'design-system' | 'third-party' | 'local';

const SHARED_OPEN = '@layer ac.shared {';
const INTO_FRAMEWORK = ` layer(${FRAMEWORK_LAYER})`;
const SQUASHED_ORDER_LINE = CSS_LAYER_ORDER_LINE.replace(/\s+/g, '');
const DETECT_WRAPPER = 'src/third-party.css';
const FRONTMATTER = /^(\s*---[^\S\r\n]*\r?\n)([\s\S]*?)(\r?\n---)/;
const STYLE_BLOCK = /<style\b([^>]*)>([\s\S]*?)(<\/style\s*>)/gi;
const IMPORT_LINE = /^([ \t]*)import\s*(['"])([^'"\r\n]+)\2[ \t]*;?[ \t]*(\r?\n|$)/gm;
const CSS_IMPORT = /^\s*(url\(\s*(['"]?)([^'")]+)\2\s*\)|(['"])([^'"]+)\4)([\s\S]*)$/i;
const EXTERNAL = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

function carriesOrderLine(source: LayerSource): boolean {
  return source.text.replace(/\s+/g, '').includes(SQUASHED_ORDER_LINE);
}

function relativeSpec(from: string, to: string): string {
  const fromDir = from.split('/').slice(0, -1);
  const target = to.split('/');
  let shared = 0;
  while (shared < fromDir.length && shared < target.length - 1 && fromDir[shared] === target[shared]) shared++;
  const rest = target.slice(shared).join('/');
  const up = fromDir.length - shared;
  return up === 0 ? `./${rest}` : `${'../'.repeat(up)}${rest}`;
}

function joinPath(from: string, spec: string): string {
  const parts = from.split('/').slice(0, -1);
  for (const segment of (spec.split('?')[0] ?? '').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return parts.join('/');
}

function resolveLocal(from: string, spec: string, ctx: Context, css: boolean): string | null {
  if (EXTERNAL.test(spec)) return null;
  if (spec.startsWith('@/')) return joinPath('src/_', spec.slice(2));
  if (spec.startsWith('/')) return joinPath('_', spec.slice(1));
  if (spec.startsWith('./') || spec.startsWith('../')) return joinPath(from, spec);
  const sibling = joinPath(from, spec);
  return css && ctx.known.has(sibling) ? sibling : null;
}

function classify(from: string, spec: string, ctx: Context, css: boolean): ImportKind {
  const local = resolveLocal(from, spec, ctx, css);
  if (local === null) return 'third-party';
  return local === ctx.designSystem ? 'design-system' : 'local';
}

function indent(text: string, pad: string): string {
  return text
    .split('\n')
    .map((line) => (line.trim() ? `${pad}${line}` : ''))
    .join('\n');
}

function leadingRun(root: Root): ChildNode[] {
  let end = 0;
  for (const [i, node] of root.nodes.entries()) {
    if (node.type === 'comment') continue;
    if (node.type !== 'atrule' || !/^(charset|import)$/i.test(node.name)) break;
    end = i + 1;
  }
  return root.nodes.slice(0, end);
}

function layerCss(css: string, file: string, ctx: Context, routing: Routing): Rewrite | null {
  let root: Root;
  try {
    root = postcss.parse(css);
  } catch {
    return null;
  }
  if (!root.nodes.some((node) => node.type !== 'comment')) return null;
  const head = leadingRun(root);
  const charset: string[] = [];
  const lines: string[] = [];
  const moved: Moved[] = [];
  let designSystem = false;
  let linked = false;
  for (const node of head) {
    node.remove();
    if (node.type === 'comment') {
      lines.push(node.toString());
      continue;
    }
    if (node.type !== 'atrule') continue;
    const statement = `@${node.name} ${node.params};`;
    if (node.name.toLowerCase() === 'charset') {
      charset.push(statement);
      continue;
    }
    const parsed = CSS_IMPORT.exec(node.params);
    const token = parsed?.[1];
    const specifier = parsed?.[3] ?? parsed?.[5];
    const rest = (parsed?.[6] ?? '').trimEnd();
    const kind = token && specifier && !/\blayer\b/i.test(rest) ? classify(file, specifier, ctx, true) : 'local';
    if (kind === 'design-system') designSystem = true;
    if (kind === 'design-system' && routing.designSystem) {
      lines.push(`@import ${token}${INTO_FRAMEWORK}${rest};`);
    } else if (kind === 'third-party' && routing.wrapper && specifier) {
      moved.push({ specifier, line: `@import ${token}${INTO_FRAMEWORK}${rest};` });
      if (!linked) lines.push(`@import '${relativeSpec(file, routing.wrapper)}';`);
      linked = true;
    } else {
      lines.push(statement);
    }
  }
  const body = root.toString().trim();
  const out = [...charset, CSS_LAYER_ORDER_LINE, ...lines];
  if (body) out.push(SHARED_OPEN, indent(body, '  '), '}');
  return { text: out.join('\n'), moved, designSystem };
}

function lineIndent(text: string, offset: number): string {
  const start = text.lastIndexOf('\n', offset - 1) + 1;
  return /^[ \t]*/.exec(text.slice(start))?.[0] ?? '';
}

function dedent(content: string, tagIndent: string): { css: string; base: string; closing: string } {
  const lines = content.split('\n');
  const last = lines[lines.length - 1] ?? '';
  const closing = lines.length > 1 && /^[ \t]*$/.test(last) ? last : tagIndent;
  const inner = lines.slice(1).filter((line) => line.trim());
  const base = inner.reduce<string | null>((min, line) => {
    const lead = /^[ \t]*/.exec(line)?.[0] ?? '';
    return min === null || lead.length < min.length ? lead : min;
  }, null) ?? `${tagIndent}  `;
  const css = lines.map((line, i) => (i === 0 ? line : line.slice(Math.min(base.length, /^[ \t]*/.exec(line)?.[0].length ?? 0)))).join('\n');
  return { css: css.trim(), base, closing };
}

function rewriteStyles(template: string, file: string, ctx: Context, routing: Routing, into: Rewrite): string {
  return template.replace(STYLE_BLOCK, (block: string, attrs: string, content: string, close: string, offset: number) => {
    if (/\bis:inline\b/i.test(attrs)) return block;
    const lang = /\blang\s*=\s*["']?([\w-]+)/i.exec(attrs)?.[1];
    if (lang && lang.toLowerCase() !== 'css') return block;
    const { css, base, closing } = dedent(content, lineIndent(template, offset));
    const layered = layerCss(css, file, ctx, routing);
    if (!layered) return block;
    into.moved.push(...layered.moved);
    into.designSystem ||= layered.designSystem;
    return `<style${attrs}>\n${indent(layered.text, base)}\n${closing}${close}`;
  });
}

function rewriteFrontmatter(code: string, file: string, ctx: Context, routing: Routing, into: Rewrite): string {
  let linked = false;
  return code.replace(IMPORT_LINE, (line: string, pad: string, _quote: string, spec: string, eol: string) => {
    if (!/\.css(\?|$)/i.test(spec)) return line;
    const kind = classify(file, spec, ctx, false);
    if (kind === 'local') return line;
    if (kind === 'design-system') into.designSystem = true;
    if (!routing.wrapper || (kind === 'design-system' && !routing.designSystem)) return line;
    const target = kind === 'design-system' && ctx.designSystem ? relativeSpec(routing.wrapper, ctx.designSystem) : spec;
    into.moved.push({ specifier: spec, line: `@import '${target}'${INTO_FRAMEWORK};` });
    if (linked) return '';
    linked = true;
    return `${pad}import '${relativeSpec(file, routing.wrapper)}';${eol}`;
  });
}

function rewrite(source: LayerSource, ctx: Context, routing: Routing): Rewrite {
  const result: Rewrite = { text: source.text, moved: [], designSystem: false };
  if (source.kind === 'stylesheet') {
    const layered = layerCss(source.text, source.path, ctx, routing);
    return layered ? { ...layered, text: `${layered.text}\n` } : result;
  }
  const fence = FRONTMATTER.exec(source.text);
  const open = fence?.[1] ?? '';
  const code = fence?.[2] ?? '';
  const shut = fence?.[3] ?? '';
  const template = source.text.slice(fence ? fence[0].length : 0);
  const frontmatter = fence ? rewriteFrontmatter(code, source.path, ctx, routing, result) : '';
  result.text = `${open}${frontmatter}${shut}${rewriteStyles(template, source.path, ctx, routing, result)}`;
  return result;
}

export function detectThirdPartyCss(sources: readonly LayerSource[]): ThirdPartyImport[] {
  const ctx: Context = { known: new Set(sources.map((s) => s.path)), designSystem: null };
  return sources.flatMap((source) =>
    rewrite(source, ctx, { designSystem: null, wrapper: DETECT_WRAPPER }).moved.map((m) => ({
      path: source.path,
      specifier: m.specifier,
    })),
  );
}

export function planLayerUpgrade(input: LayerUpgradeInput): LayerUpgradePlan {
  if (input.marker === CSS_LAYERS_VERSION || input.sources.some(carriesOrderLine)) return { files: [], writes: [] };
  const ticked = (path: string): boolean => !input.unticked.has(path);
  const designSystemPath = input.designSystemPath;
  const ctx: Context = { known: new Set(input.sources.map((s) => s.path)), designSystem: designSystemPath };
  const everything: Routing = { designSystem: designSystemPath, wrapper: input.wrapperPath };
  const chosen: Routing = {
    designSystem: designSystemPath && ticked(designSystemPath) ? designSystemPath : null,
    wrapper: ticked(input.wrapperPath) ? input.wrapperPath : null,
  };
  const files: LayerUpgradeFile[] = [];
  const writes: PlannedWrite[] = [];
  const wrapperLines: string[] = [];
  let framework = false;
  let wrapper = false;
  for (const source of input.sources) {
    if (source.path === designSystemPath || source.path === input.wrapperPath) continue;
    const all = rewrite(source, ctx, everything);
    if (all.text === source.text) continue;
    framework ||= all.designSystem;
    wrapper ||= all.moved.length > 0;
    files.push({ path: source.path, kind: source.kind, ticked: ticked(source.path) });
    if (!ticked(source.path)) continue;
    const mine = rewrite(source, ctx, chosen);
    if (mine.text !== source.text) writes.push({ path: source.path, before: source.text, after: mine.text });
    wrapperLines.push(...mine.moved.map((m) => m.line));
  }
  if (framework && designSystemPath) files.push({ path: designSystemPath, kind: 'framework', ticked: ticked(designSystemPath) });
  if (wrapper) files.push({ path: input.wrapperPath, kind: 'wrapper', ticked: ticked(input.wrapperPath) });
  if (wrapperLines.length > 0) {
    const before = input.sources.find((s) => s.path === input.wrapperPath)?.text ?? null;
    writes.push({ path: input.wrapperPath, before, after: `${[CSS_LAYER_ORDER_LINE, ...new Set(wrapperLines)].join('\n')}\n` });
  }
  return { files, writes };
}
