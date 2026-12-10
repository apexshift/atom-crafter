// consumer: narrow page-model adapters used by inspector bodies (#700)
import type { Node } from '../../engine/page/pageModel.ts';
import type { BindCtx } from '../features/props/propBindings.tsx';
import type { HostNode } from '../features/style-panel/lib/host.ts';
import { isParent } from '../../engine/page/node';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

export function asHostModel(
  value: unknown,
): { nodes?: HostNode[] } | null | undefined {
  if (value == null) return value;
  if (!isRecord(value)) return null;
  return value as { nodes?: HostNode[] };
}

export function asBindCtx(value: unknown): BindCtx | undefined {
  if (value == null) return undefined;
  if (!isRecord(value)) return undefined;
  return value as BindCtx;
}

export function asPageNode(value: unknown): Node | null {
  if (!isRecord(value)) return null;
  // id is not required — setNodeInline regenerates all ids via withIds().
  if (typeof value['kind'] !== 'string') return null;
  return value as Node;
}

export function findNodeById(
  nodes: Node[] | null | undefined,
  id: string,
): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (isParent(node) && Array.isArray(node.children)) {
      const found = findNodeById(node.children, id);
      if (found) return found;
    }
  }
  return null;
}
