import { applyElementClassEdit, type ElementClassMutation, type Stylesheet } from './elementClassEdit.ts';
import { classesIn } from './elementClasses.ts';
import { childrenOf, type Node } from './node.ts';
import { findNodeById, findParentNode } from './pageModelQueries.ts';
import type { PageModel } from './pageModel.ts';
import { idsForWrap } from './structureWrap.ts';

export { idsForWrap as idsForSelection };

export const STRUCTURE_BULK_REASONS = {
  selectOne: 'This action needs one element.',
} as const;

export function uncoveredNodeIds(
  model: Pick<PageModel, 'nodes'>,
  nodeIds: readonly string[],
): string[] {
  const wanted = new Set(nodeIds.filter((id) => id !== '' && id !== 'frontmatter'));
  const covered = new Set<string>();
  for (const id of wanted) {
    if (!findNodeById(model.nodes, id)) {
      covered.add(id);
      continue;
    }
    let parent = findParentNode(model.nodes, id);
    while (parent) {
      if (wanted.has(parent.id)) {
        covered.add(id);
        break;
      }
      parent = findParentNode(model.nodes, parent.id);
    }
  }
  const keep = new Set([...wanted].filter((id) => !covered.has(id)));
  const ordered: string[] = [];
  const walk = (nodes: readonly Node[]) => {
    for (const node of nodes) {
      if (keep.has(node.id)) ordered.push(node.id);
      walk(childrenOf(node) ?? []);
    }
  };
  walk(model.nodes);
  return ordered;
}

export function duplicateNodes(input: {
  model: PageModel;
  stylesheets?: readonly Stylesheet[];
  nodeIds: readonly string[];
  taken?: ReadonlySet<string>;
  random?: () => number;
}): ElementClassMutation & { nodeIds: readonly string[] } {
  const ids = uncoveredNodeIds(input.model, input.nodeIds);
  let model = input.model;
  let stylesheets = input.stylesheets ?? [];
  let taken = new Set(input.taken ?? classesIn(model.nodes));
  const copies: string[] = [];
  for (const nodeId of ids) {
    const result = applyElementClassEdit({
      model,
      stylesheets,
      edit: { type: 'duplicate', nodeId },
      taken,
      ...(input.random ? { random: input.random } : {}),
    });
    if (result.model === model) continue;
    model = result.model;
    stylesheets = result.stylesheets;
    taken = new Set(classesIn(model.nodes));
    if (result.nodeId && result.nodeId !== nodeId) copies.push(result.nodeId);
  }
  return {
    model,
    stylesheets,
    notice: null,
    nodeId: copies[0] ?? null,
    nodeIds: copies,
  };
}
