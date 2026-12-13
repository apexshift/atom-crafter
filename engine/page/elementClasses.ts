import { isElementClass, mintElementClass, type ElementClass } from '../../shared/elementClass.ts';
import { copyClassRules } from '../css/copyClassRules.ts';
import { removeClassRules } from '../css/removeClassRules.ts';
import { renameClassInCss } from '../css/renameClass.ts';
import { renameClassInExpression, renameClassWords } from '../class/classUses.ts';
import { childrenOf, propsOf, type Node } from './node.ts';
import { producePageModel } from './pageModelProduce.ts';
import type { PageModel } from '../../shared/domain/pageModel.ts';

export type ElementClassRenames = ReadonlyMap<ElementClass, ElementClass>;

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
  node: Node,
  taken: ReadonlySet<string>,
  random: () => number = Math.random,
): ElementClassRenames {
  const used = new Set(taken);
  const renames = new Map<ElementClass, ElementClass>();
  walk([node], (n) => {
    for (const c of classTokens(n)) {
      if (!isElementClass(c) || renames.has(c)) continue;
      const next = mintElementClass(used, random);
      used.add(next);
      renames.set(c, next);
    }
  });
  return renames;
}

export function renameElementClasses(node: Node, renames: ElementClassRenames): void {
  const prop = propsOf(node)?.['class'];
  if (prop?.type !== 'string' || renames.size === 0) return;
  prop.value = prop.value.replace(/\S+/g, (c) => (isElementClass(c) ? renames.get(c) ?? c : c));
}

function rewriteStyleBlocks(model: PageModel, rewrite: (css: string) => string): PageModel {
  return producePageModel(model, (draft) => {
    walk(draft.nodes, (node) => {
      if (node.kind !== 'raw' || node.name !== 'style' || !node.inner) return;
      const next = rewrite(node.inner);
      if (next !== node.inner) node.inner = next;
    });
  });
}

export function withElementClassRules(model: PageModel, renames: ElementClassRenames): PageModel {
  if (renames.size === 0) return model;
  return rewriteStyleBlocks(model, (css) => copyClassRules(css, renames));
}

export function goneElementClasses(before: PageModel, after: PageModel): ElementClass[] {
  const left = classesIn(after.nodes);
  return [...classesIn(before.nodes)].filter((c): c is ElementClass => isElementClass(c) && !left.has(c));
}

export function withoutClassRules(model: PageModel, names: ReadonlySet<string>): PageModel {
  if (names.size === 0) return model;
  return rewriteStyleBlocks(model, (css) => removeClassRules(css, names));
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
