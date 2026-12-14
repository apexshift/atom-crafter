import { isElementClass, mintElementClass, type ElementClass } from '../../shared/elementClass.ts';
import { renameClassInCss } from '../css/renameClass.ts';
import { renameClassInExpression, renameClassWords } from '../class/classUses.ts';
import { childrenOf, hasProps, isParent, propsOf, type Node, type PropsNode } from './node.ts';
import { withClass } from '../class/classAttr.ts';
import { producePageModel } from './pageModelProduce.ts';
import type { PageModel } from '../../shared/domain/pageModel.ts';
import type { UndoExtender } from './history.ts';
import type { Insertable } from './insertable.ts';
import { astroAsset } from '../asset/astroAssets.ts';

export type ElementClassRenames = ReadonlyMap<ElementClass, ElementClass>;

export type ElementClassAdd = { nodeId: string; className: ElementClass };

export type ElementSheetCommit = { adds: ReadonlyArray<ElementClassAdd>; extendUndo: UndoExtender };

export type AcceptsClass = (componentName: string) => boolean;

type BoxCandidate = { readonly kind: string; readonly name?: string | undefined };

const NON_BOX: ReadonlySet<string> = new Set(['head', 'title', 'meta', 'link', 'base', 'script', 'style', 'template', 'slot', 'br', 'wbr']);

const BOX_RULES: ReadonlyMap<string, (name: string, acceptsClass: AcceptsClass) => boolean> = new Map([
  ['element', (name: string) => !NON_BOX.has(name.toLowerCase())],
  ['component', (name: string, acceptsClass: AcceptsClass) => acceptsClass(name)],
]);

export function getsElementClass(node: BoxCandidate, acceptsClass: AcceptsClass): boolean {
  const rule = BOX_RULES.get(node.kind);
  return rule !== undefined && node.name !== undefined && rule(node.name, acceptsClass);
}

export function acceptsClassIn(insertables: readonly Insertable[]): AcceptsClass {
  return (name) => insertables.find((c) => c.name === name)?.acceptsClass ?? astroAsset(name)?.acceptsClass ?? false;
}

function classTokens(node: Node): string[] {
  const prop = propsOf(node)?.['class'];
  return prop?.type === 'string' ? prop.value.split(/\s+/).filter(Boolean) : [];
}

function walk(nodes: readonly Node[], visit: (node: Node) => void): void {
  for (const node of nodes) {
    visit(node);
    walk(childrenOf(node) ?? [], visit);
  }
}

export function classesIn(nodes: readonly Node[]): Set<string> {
  const out = new Set<string>();
  walk(nodes, (node) => classTokens(node).forEach((c) => out.add(c)));
  return out;
}

export function elementClassRenames(
  nodes: readonly Node[],
  taken: ReadonlySet<string>,
  random: () => number = Math.random,
): ElementClassRenames {
  const used = new Set(taken);
  const renames = new Map<ElementClass, ElementClass>();
  walk(nodes, (n) => {
    for (const c of classTokens(n)) {
      if (!isElementClass(c) || renames.has(c)) continue;
      const next = mintElementClass(used, random);
      used.add(next);
      renames.set(c, next);
    }
  });
  return renames;
}

export function withElementClasses(
  node: Node,
  taken: ReadonlySet<string>,
  acceptsClass: AcceptsClass,
  random: () => number = Math.random,
): Node {
  const used = new Set(taken);
  const minted = (n: PropsNode): Node => {
    const name = mintElementClass(used, random);
    used.add(name);
    const write = withClass(n.props, name);
    return write ? { ...n, props: { ...n.props, [write.key]: write.value } } : n;
  };
  const visit = (n: Node): Node => {
    const own = hasProps(n) && getsElementClass(n, acceptsClass) && !classTokens(n).some(isElementClass) ? minted(n) : n;
    return isParent(own) && own.children ? { ...own, children: own.children.map(visit) } : own;
  };
  return visit(node);
}

export function dropElementClasses(node: Node): ElementClass[] {
  const props = propsOf(node);
  const prop = props?.['class'];
  if (!props || prop?.type !== 'string') return [];
  const words = prop.value.split(/\s+/).filter(Boolean);
  const gone = words.filter(isElementClass);
  if (gone.length === 0) return [];
  const kept = words.filter((c) => !isElementClass(c));
  if (kept.length === 0) delete props['class'];
  else prop.value = kept.join(' ');
  return gone;
}

export function renameElementClasses(node: Node, renames: ElementClassRenames): void {
  const prop = propsOf(node)?.['class'];
  if (prop?.type !== 'string' || renames.size === 0) return;
  prop.value = prop.value.replace(/\S+/g, (c) => (isElementClass(c) ? renames.get(c) ?? c : c));
}

export function goneElementClasses(before: PageModel, after: PageModel): ElementClass[] {
  const left = classesIn(after.nodes);
  return [...classesIn(before.nodes)].filter((c): c is ElementClass => isElementClass(c) && !left.has(c));
}

export function renameClassInPage(model: PageModel, from: string, to: string): PageModel {
  return producePageModel(model, (draft) => {
    walk(draft.nodes, (node) => {
      if (node.kind === 'raw' && node.name === 'style' && node.inner) {
        const css = renameClassInCss(node.inner, from, to).css;
        if (css !== node.inner) node.inner = css;
      }
      if (node.kind === 'raw') return;
      for (const key of ['class', 'className']) {
        const prop = propsOf(node)?.[key];
        if (prop?.type !== 'string' && prop?.type !== 'expr') continue;
        const value = prop.type === 'string' ? renameClassWords(prop.value, from, to) : renameClassInExpression(prop.value, from, to);
        if (value !== prop.value) prop.value = value;
      }
    });
  });
}
