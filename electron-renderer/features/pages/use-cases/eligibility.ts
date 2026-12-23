// consumer: convert/unlink eligibility queries for page use-cases (#701)
import type { Node, PageModel } from '../../../../engine/page/pageModel.ts';
import { isParent } from '../../../../engine/page/node';

export type PageNodeContext = {
  editable: boolean;
  model: PageModel | null;
  nodeId: string;
};

function findNodeById(nodes: Node[] | null | undefined, id: string): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (isParent(node) && Array.isArray(node.children)) {
      const found = findNodeById(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function nodeAt(ctx: PageNodeContext): Node | null {
  if (!ctx.model || !ctx.nodeId) return null;
  return findNodeById(ctx.model.nodes, ctx.nodeId);
}

export function canConvertNode(ctx: PageNodeContext): boolean {
  if (!ctx.editable || !ctx.nodeId || ctx.nodeId === 'layout' || ctx.nodeId === 'frontmatter') {
    return false;
  }
  const node = nodeAt(ctx);
  return !!node && (node.kind === 'element' || node.kind === 'component');
}

export function canUnlinkNode(ctx: PageNodeContext): boolean {
  if (!ctx.editable || !ctx.model || !ctx.nodeId || ctx.nodeId === 'layout') return false;
  const node = nodeAt(ctx);
  return !!node && node.kind === 'component' && !node.dynamicTag && !node.astroAsset;
}

export function countInstancesOf(nodes: Node[] | null | undefined, name: string): number {
  let n = 0;
  for (const node of nodes || []) {
    if (node.kind === 'component' && node.name === name) n++;
    if (isParent(node) && Array.isArray(node.children)) n += countInstancesOf(node.children, name);
  }
  return n;
}
