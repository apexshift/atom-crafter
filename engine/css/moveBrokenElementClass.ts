import postcss, { AtRule, type Container, type Document, type Rule } from 'postcss';
import { CASCADE_LAYER_ORDER, SHARED_LAYER } from '../../shared/cascadeLayers.ts';
import { isElementClass } from '../../shared/elementClass.ts';

const PSEUDO = String.raw`(?:::?[\w-]+(?:\([^()]*\))?)*`;
const ONE_CLASS = new RegExp(`^\\.([\\w-]+)${PSEUDO}$`);

export type BrokenClassMove = {
  readonly elementCss: string;
  readonly surfaceCss: string;
  readonly moved: readonly string[];
};

type Wrapper = { name: string; params: string };

type Planned = {
  rule: Rule;
  failing: string[];
  keeping: string[];
  wrappers: Wrapper[];
};

function layerKey(params: string): string {
  return params.replace(/\s+/g, '').toLowerCase();
}

function namesPassingElementClass(selector: string): boolean {
  for (const match of selector.matchAll(/\.([\w-]+)/g)) {
    const name = match[1];
    if (name && isElementClass(name)) return true;
  }
  return false;
}

function brokenClassName(selector: string): string | null {
  const match = ONE_CLASS.exec(selector.trim());
  const name = match?.[1];
  if (!name || isElementClass(name) || namesPassingElementClass(selector)) return null;
  return name;
}

function insideRule(rule: Rule): boolean {
  for (let parent: Container | Document | undefined = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'rule') return true;
  }
  return false;
}

function keptAncestors(rule: Rule): Wrapper[] {
  const chain: Wrapper[] = [];
  for (
    let parent: Container | Document | undefined = rule.parent;
    parent && parent.type !== 'root';
    parent = parent.parent
  ) {
    if (!(parent instanceof AtRule) || parent.name.toLowerCase() === 'layer') continue;
    chain.unshift({ name: parent.name, params: parent.params });
  }
  return chain;
}

function dropEmptyAtRules(from: Container | Document | undefined): void {
  for (let node = from; node instanceof AtRule && (node.nodes?.length ?? 0) === 0; ) {
    const parent: Container | Document | undefined = node.parent;
    node.remove();
    node = parent;
  }
}

function ensureOrder(root: postcss.Root): void {
  const want = layerKey(CASCADE_LAYER_ORDER);
  let found = false;
  root.each((node) => {
    if (node.type !== 'atrule' || node.name.toLowerCase() !== 'layer' || node.nodes) return;
    if (layerKey(node.params) === want) found = true;
  });
  if (found) return;
  const at = postcss.atRule({ name: 'layer', params: CASCADE_LAYER_ORDER });
  const first = root.first;
  root.prepend(at);
  if (first && !String(first.raws.before ?? '').includes('\n')) first.raws.before = '\n';
}

function ensureShared(root: postcss.Root): AtRule {
  let found: AtRule | null = null;
  root.walkAtRules((at) => {
    if (found || at.name.toLowerCase() !== 'layer' || !at.nodes) return;
    if (layerKey(at.params) === layerKey(SHARED_LAYER)) found = at;
  });
  if (found) return found;
  const at = postcss.atRule({ name: 'layer', params: SHARED_LAYER });
  at.raws.before = '\n';
  root.append(at);
  return at;
}

function place(layer: AtRule, wrappers: readonly Wrapper[], rule: Rule): void {
  let cursor: AtRule = layer;
  for (const wrap of wrappers) {
    const at = postcss.atRule({ name: wrap.name, params: wrap.params });
    at.raws.before = '\n';
    cursor.append(at);
    cursor = at;
  }
  rule.raws.before = '\n';
  cursor.append(rule);
}

export function brokenClassNotice(names: readonly string[]): string | null {
  const first = names[0];
  if (!first) return null;
  if (names.length === 1) return `${first} is a shared class now.`;
  const last = names[names.length - 1] ?? first;
  const listed = names.length === 2 ? `${first} and ${last}` : `${names.slice(0, -1).join(', ')}, and ${last}`;
  return `${listed} are shared classes now.`;
}

export function moveBrokenElementRules(elementCss: string, surfaceCss: string): BrokenClassMove {
  let elementRoot: postcss.Root;
  let surfaceRoot: postcss.Root;
  try {
    elementRoot = postcss.parse(elementCss);
    surfaceRoot = postcss.parse(surfaceCss);
  } catch {
    return { elementCss, surfaceCss, moved: [] };
  }
  const planned: Planned[] = [];
  const moved: string[] = [];
  const seen = new Set<string>();
  elementRoot.walkRules((rule) => {
    if (insideRule(rule)) return;
    const failing: string[] = [];
    const keeping: string[] = [];
    for (const selector of rule.selectors) {
      const name = brokenClassName(selector);
      if (!name) {
        keeping.push(selector);
        continue;
      }
      failing.push(selector);
      if (seen.has(name)) continue;
      seen.add(name);
      moved.push(name);
    }
    if (failing.length === 0) return;
    planned.push({ rule, failing, keeping, wrappers: keptAncestors(rule) });
  });
  if (moved.length === 0) return { elementCss, surfaceCss, moved: [] };
  const layer = ensureShared(surfaceRoot);
  ensureOrder(surfaceRoot);
  for (const plan of planned) {
    const clone = plan.rule.clone();
    clone.selectors = plan.failing;
    place(layer, plan.wrappers, clone);
    if (plan.keeping.length === 0) {
      const parent = plan.rule.parent;
      plan.rule.remove();
      dropEmptyAtRules(parent);
    } else {
      plan.rule.selectors = plan.keeping;
    }
  }
  return { elementCss: elementRoot.toString(), surfaceCss: surfaceRoot.toString(), moved };
}
