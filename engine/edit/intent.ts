import type { PageModel } from '../../shared/domain/pageModel.ts';
import { childrenOf, hasProps, type Node, type PropValue } from '../../shared/domain/pageNode.ts';
import { err, ok, type Result } from '../../shared/result.ts';

export type Intent =
  | { kind: 'set-prop'; nodeId: string; name: string; value: PropValue | undefined }
  | { kind: 'set-page'; model: PageModel };

export type IntentError = { code: 'node-not-found' | 'node-has-no-props'; message: string };

function findNode(nodes: Node[] | null | undefined, id: string): Node | null {
  for (const n of nodes ?? []) {
    if (n.id === id) return n;
    const found = findNode(childrenOf(n), id);
    if (found) return found;
  }
  return null;
}

export function applyIntent(model: PageModel, intent: Intent): Result<PageModel, IntentError> {
  switch (intent.kind) {
    case 'set-page':
      return ok(intent.model);
    case 'set-prop': {
      const node = findNode(model.nodes, intent.nodeId);
      if (!node) return err({ code: 'node-not-found', message: `No node ${intent.nodeId} on this page.` });
      if (!hasProps(node)) return err({ code: 'node-has-no-props', message: `Node ${intent.nodeId} has no attributes.` });
      const props = { ...node.props };
      if (intent.value === undefined) delete props[intent.name];
      else props[intent.name] = intent.value;
      node.props = props;
      return ok(model);
    }
  }
}
