// The page:write boundary: is the model the renderer sent shaped like the
// parser's PageModel?

import { NODE_KINDS } from '../../shared/nodeKinds.ts';
import type { PageModel } from '../../engine/astro/types.ts';
import type { Node } from '../../shared/domain/pageNode.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKnownKind(value: unknown): boolean {
  return NODE_KINDS.some((k) => k === value);
}

function isImport(value: unknown): boolean {
  return isRecord(value) && typeof value['name'] === 'string' && typeof value['path'] === 'string';
}

function isNodeSpine(value: unknown): value is Node {
  if (!isRecord(value)) return false;
  if (typeof value['id'] !== 'string' || !isKnownKind(value['kind'])) return false;
  const children = value['children'];
  return children === undefined || children === null || (Array.isArray(children) && children.every(isNodeSpine));
}

export function isPageModel(value: unknown): value is PageModel {
  if (!isRecord(value)) return false;
  const { imports, nodes } = value;
  return Array.isArray(imports) && imports.every(isImport) && Array.isArray(nodes) && nodes.every(isNodeSpine);
}
