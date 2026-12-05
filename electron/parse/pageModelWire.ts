// The page:write boundary: is the model the renderer sent shaped like the
// parser's PageModel?
//
// Checked: the structure the serializer walks — `imports` (name + path) and
// the node tree (string `id`, a known `kind`, `children` absent / null / a list
// of nodes, recursively). Not checked: the per-kind optional fields (props,
// source spans, branch tests …). Those stay trusted until the renderer's Node
// union and the parser's AstroNode share one definition (Phase E, #689).

import { NODE_KINDS } from '../../shared/nodeKinds.ts';
import type { AstroNode, PageModel } from '../../engine/astro/types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKnownKind(value: unknown): boolean {
  return NODE_KINDS.some((k) => k === value);
}

function isImport(value: unknown): boolean {
  return isRecord(value) && typeof value['name'] === 'string' && typeof value['path'] === 'string';
}

function isNodeSpine(value: unknown): value is AstroNode {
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
