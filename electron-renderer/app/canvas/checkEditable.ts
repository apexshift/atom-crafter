// App-side gate for canvas inline text editing.
// consumer: canvas inline text editing — called by App.tsx onCheckEditable
//
// Called before the preload makes an element contenteditable; the check runs
// against the page model so it is authoritative over the rendered DOM, which
// carries no signal for expression vs plain-text nodes.

import type { Node, PageModel } from '../../../engine/page/pageModel.js';
import { INLINE_EDIT_TAGS } from '../../../shared/inlineEditTags.js';
import { childrenOf, nameOf } from '../../../engine/page/node.js';

export { INLINE_EDIT_TAGS };

export type CheckEditableResult =
  | { editable: true }
  | { editable: false; reason: 'disallowed-type' | 'expression' };

function nodeAtTrail(nodes: Node[], trail: number[]): Node | null {
  let list: Node[] | null | undefined = nodes;
  let node: Node | null = null;
  for (const i of trail) {
    node = list?.[i] ?? null;
    if (!node) return null;
    list = childrenOf(node) || [];
  }
  return node;
}

export function checkEditable(model: PageModel, path: string): CheckEditableResult {
  const trail = String(path).split('|').pop()!.split('.').map(Number);
  const node = nodeAtTrail(model.nodes, trail);
  const name = nameOf(node);
  if (!node || !name || !INLINE_EDIT_TAGS.has(name.toLowerCase())) {
    return { editable: false, reason: 'disallowed-type' };
  }
  const children = childrenOf(node) || [];
  if (children.some((c) => c.kind === 'expr')) {
    return { editable: false, reason: 'expression' };
  }
  return { editable: true };
}

// The canvas overlay label for `path`: the node keeps its own name, and the
// one being inline-edited says so — "h1: editing".
export function inlineEditLabel<L extends string | undefined>(
  label: L,
  path: string,
  editingPath: string | null,
): L | string {
  return label !== undefined && editingPath !== null && path === editingPath ? `${label}: editing` : label;
}
