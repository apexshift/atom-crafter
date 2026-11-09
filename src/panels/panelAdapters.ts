// consumer: narrow page-model adapters used by inspector bodies (#700)
import type { Node } from '../page/pageModel.ts';
import type { PropsNode } from './PropsPanel.tsx';
import type { BindCtx } from './propBindings.tsx';
import type { HostNode } from '../style-panel/lib/host.ts';
import { isParent } from '../page/node';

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

export function asPropsNode(value: unknown): PropsNode | null | undefined {
  if (value == null) return value;
  if (!isRecord(value)) return null;
  const id = value['id'];
  const kind = value['kind'];
  if (typeof id !== 'string' || typeof kind !== 'string') return null;
  const node: PropsNode = { id, kind };
  const name = value['name'];
  if (typeof name === 'string') node.name = name;
  const nodeValue = value['value'];
  if (typeof nodeValue === 'string') node.value = nodeValue;
  const test = value['test'];
  if (typeof test === 'string') node.test = test;
  const head = value['head'];
  if (typeof head === 'string') node.head = head;
  const astroAsset = value['astroAsset'];
  if (typeof astroAsset === 'boolean') node.astroAsset = astroAsset;
  const props = value['props'];
  if (isRecord(props)) node.props = props as NonNullable<PropsNode['props']>;
  const children = value['children'];
  if (Array.isArray(children)) {
    const next: PropsNode[] = [];
    for (const child of children) {
      const mapped = asPropsNode(child);
      if (mapped) next.push(mapped);
    }
    node.children = next;
  }
  return node;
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
