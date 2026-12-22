import postcss, { AtRule, type Container, type Document, type Rule } from 'postcss';
import { CASCADE_LAYER_ORDER, SHARED_LAYER } from '../../shared/cascadeLayers.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { classPattern } from './copyClassRules.ts';

const PSEUDO = String.raw`(?:::?[\w-]+(?:\([^()]*\))?)*`;
const ONE_CLASS = new RegExp(`^\\.([\\w-]+)${PSEUDO}$`);

export type BrokenClassMove = {
  readonly elementCss: string;
  readonly surfaceCss: string;
  readonly moved: readonly string[];
};

type Wrapper = { name: string; params: string };

type Take = { selector: string; from: string; dest: string };

type Planned = {
  rule: Rule;
  take: Take[];
  keeping: string[];
  wrappers: Wrapper[];
};

function layerKey(params: string): string {
  return params.replace(/\s+/g, '').toLowerCase();
}

function classNameOf(selector: string): string | null {
  return ONE_CLASS.exec(selector.trim())?.[1] ?? null;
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

function renameIn(rule: Rule, from: string, to: string): void {
  const pattern = classPattern(from);
  rule.selectors = rule.selectors.map((selector) => selector.replace(pattern, `.${to}`));
}

function retarget(rule: Rule, take: readonly Take[]): void {
  rule.selectors = take.map((item) => item.selector.replace(classPattern(item.from), `.${item.dest}`));
  const pairs: Array<{ from: string; dest: string }> = [];
  const seen = new Set<string>();
  for (const item of take) {
    if (item.from === item.dest) continue;
    const key = `${item.from}\0${item.dest}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push({ from: item.from, dest: item.dest });
  }
  if (pairs.length === 0) return;
  rule.walkRules((inner) => {
    for (const pair of pairs) renameIn(inner, pair.from, pair.dest);
  });
}

export function brokenClassNotice(names: readonly string[]): string | null {
  const first = names[0];
  if (!first) return null;
  if (names.length === 1) return `${first} is a shared class now.`;
  const last = names[names.length - 1] ?? first;
  const listed = names.length === 2 ? `${first} and ${last}` : `${names.slice(0, -1).join(', ')}, and ${last}`;
  return `${listed} are shared classes now.`;
}

export function moveClassRulesToShared(
  elementCss: string,
  surfaceCss: string,
  destFor: (className: string) => string | null,
): BrokenClassMove {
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
    const take: Take[] = [];
    const keeping: string[] = [];
    for (const selector of rule.selectors) {
      const from = classNameOf(selector);
      const dest = from ? destFor(from) : null;
      if (!from || !dest) {
        keeping.push(selector);
        continue;
      }
      take.push({ selector, from, dest });
      if (seen.has(from)) continue;
      seen.add(from);
      moved.push(from);
    }
    if (take.length === 0) return;
    planned.push({ rule, take, keeping, wrappers: keptAncestors(rule) });
  });
  if (moved.length === 0) return { elementCss, surfaceCss, moved: [] };
  const layer = ensureShared(surfaceRoot);
  ensureOrder(surfaceRoot);
  for (const plan of planned) {
    const clone = plan.rule.clone();
    retarget(clone, plan.take);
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

export function moveBrokenElementRules(elementCss: string, surfaceCss: string): BrokenClassMove {
  return moveClassRulesToShared(elementCss, surfaceCss, (name) => (isElementClass(name) ? null : name));
}

export function moveElementRulesToClass(
  elementCss: string,
  surfaceCss: string,
  from: string,
  to: string,
): BrokenClassMove {
  return moveClassRulesToShared(elementCss, surfaceCss, (name) => (name === from ? to : null));
}
