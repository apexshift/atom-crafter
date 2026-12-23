import { acceptsChildren, tagOfNode } from '../drag/insertTarget.ts';
import { removeClassRules } from '../css/removeClassRules.ts';
import { isElementStylesheetPath } from '../../shared/cascadeLayers.ts';
import { VOID_TAGS } from '../schema/elementSchemas.ts';
import { childSlotKey } from './astroMeta.ts';
import { goneElementClasses } from './elementClasses.ts';
import {
  applyElementClassEdit,
  type ElementClassMutation,
  type Stylesheet,
} from './elementClassEdit.ts';
import type { Insertable } from './insertable.ts';
import { childrenOf, isParent, type Node } from './node.ts';
import { findNodeById, findParentNode } from './pageModelQueries.ts';
import { moveNode, newId, removeNode, type MoveTarget, type PageModel } from './pageModel.ts';
import { emptyDiv } from './structureInsert.ts';

export type StructureWrapCap = { disabled: boolean; tooltip?: string };

export type StructureWrapPlan =
  | { ok: true; ids: readonly string[]; target: NonNullable<MoveTarget> }
  | { ok: false; reason: string };

export type StructureUnwrapPlan =
  | { ok: true; wrapperId: string; childIds: readonly string[] }
  | { ok: false; reason: string };

export const STRUCTURE_WRAP_REASONS = {
  missing: 'Nothing is selected.',
  notSiblings: 'Wrap needs elements that share a parent.',
  cannotWrap: 'This element cannot be wrapped.',
  parentCannotHold: 'The parent cannot hold a Div.',
  nothingToUnwrap: 'This element has nothing to unwrap.',
  cannotUnwrap: 'This element cannot be unwrapped.',
  unwrapOne: 'Unwrap needs one element.',
} as const;

const DOCUMENT_TAGS = new Set(['html', 'body', 'head']);

export function idsForWrap(
  selectedIds: readonly string[] | undefined,
  rowId: string,
): string[] {
  const ids = (selectedIds ?? []).filter((id) => id !== '' && id !== 'frontmatter');
  if (ids.includes(rowId)) return ids;
  return rowId && rowId !== 'frontmatter' ? [rowId] : [];
}

export function planWrap(
  model: Pick<PageModel, 'nodes'>,
  nodeIds: readonly string[],
  insertables: Insertable[] | null | undefined,
): StructureWrapPlan {
  const ordered = orderedSiblings(model, nodeIds);
  if (!ordered) {
    const present = nodeIds.filter((id) => parentList(model, id));
    if (present.length === 0) return fail(STRUCTURE_WRAP_REASONS.missing);
    return fail(STRUCTURE_WRAP_REASONS.notSiblings);
  }
  for (const node of ordered.nodes) {
    if (node.id === 'layout' || isDocumentTag(node)) {
      return fail(STRUCTURE_WRAP_REASONS.cannotWrap);
    }
  }
  const parent = findParentNode(model.nodes, ordered.nodes[0]!.id);
  const slot = namedSlot(childSlotKey(ordered.nodes[0]!));
  if (!parentHoldsDiv(parent, slot, insertables)) {
    return fail(STRUCTURE_WRAP_REASONS.parentCannotHold);
  }
  return {
    ok: true,
    ids: ordered.nodes.map((node) => node.id),
    target: {
      parentId: parent?.id ?? null,
      index: unitStart(ordered.list, ordered.indexes[0]!),
      slot,
    },
  };
}

export function planUnwrap(
  model: Pick<PageModel, 'nodes'>,
  nodeId: string,
): StructureUnwrapPlan {
  if (!nodeId || nodeId === 'frontmatter') return fail(STRUCTURE_WRAP_REASONS.missing);
  const found = parentList(model, nodeId);
  if (!found) return fail(STRUCTURE_WRAP_REASONS.missing);
  const wrapper = found.list[found.index];
  if (!wrapper) return fail(STRUCTURE_WRAP_REASONS.missing);
  if (
    wrapper.id === 'layout'
    || wrapper.kind !== 'element'
    || isDocumentTag(wrapper)
    || VOID_TAGS.has(String(wrapper.name).toLowerCase())
  ) {
    return fail(STRUCTURE_WRAP_REASONS.cannotUnwrap);
  }
  const kids = childrenOf(wrapper) ?? [];
  if (kids.length === 0) return fail(STRUCTURE_WRAP_REASONS.nothingToUnwrap);
  return { ok: true, wrapperId: wrapper.id, childIds: kids.map((kid) => kid.id) };
}

export function wrapInDiv(input: {
  model: PageModel;
  nodeIds: readonly string[];
  id?: string;
  insertables?: Insertable[] | null;
  taken?: ReadonlySet<string>;
  random?: () => number;
}): { ok: true; mutation: ElementClassMutation } | { ok: false; reason: string } {
  const plan = planWrap(input.model, input.nodeIds, input.insertables);
  if (!plan.ok) return plan;
  const id = input.id ?? newId();
  const minted = applyElementClassEdit({
    model: input.model,
    stylesheets: [],
    edit: { type: 'insert-node', node: emptyDiv(id), target: plan.target },
    ...(input.taken ? { taken: input.taken } : {}),
    ...(input.random ? { random: input.random } : {}),
  });
  let model = minted.model;
  const insertables = input.insertables ?? [];
  for (const nodeId of plan.ids) {
    const host = findNodeById(model.nodes, id);
    const at = (host ? childrenOf(host) ?? [] : []).length;
    model = moveNode(model, nodeId, { parentId: id, index: at, slot: null }, insertables).model;
  }
  return { ok: true, mutation: { ...minted, model, nodeId: id } };
}

export function unwrapDiv(input: {
  model: PageModel;
  stylesheets?: readonly Stylesheet[];
  nodeId: string;
  insertables?: Insertable[] | null;
}): { ok: true; mutation: ElementClassMutation } | { ok: false; reason: string } {
  const plan = planUnwrap(input.model, input.nodeId);
  if (!plan.ok) return plan;
  const wrapper = findNodeById(input.model.nodes, plan.wrapperId);
  if (!wrapper) return fail(STRUCTURE_WRAP_REASONS.missing);
  const slot = namedSlot(childSlotKey(wrapper));
  const insertables = input.insertables ?? [];
  const kids = [...(childrenOf(wrapper) ?? [])];
  const first = firstReleased(kids);
  let model = input.model;
  for (const kid of kids) {
    const found = parentList(model, plan.wrapperId);
    if (!found) break;
    const parent = findParentNode(model.nodes, plan.wrapperId);
    model = moveNode(
      model,
      kid.id,
      { parentId: parent?.id ?? null, index: found.index, slot },
      insertables,
    ).model;
  }
  model = removeNode(model, plan.wrapperId).model;
  const gone = goneElementClasses(input.model, model);
  return {
    ok: true,
    mutation: {
      model,
      stylesheets: dropElementRules(input.stylesheets ?? [], new Set(gone)),
      notice: null,
      nodeId: first,
    },
  };
}

export function structureWrapCaps(
  model: Pick<PageModel, 'nodes'>,
  nodeIds: readonly string[],
  insertables: Insertable[] | null | undefined,
): { wrap: StructureWrapCap; unwrap: StructureWrapCap } {
  const wrap = planWrap(model, nodeIds, insertables);
  const unwrap = nodeIds.length > 1
    ? fail(STRUCTURE_WRAP_REASONS.unwrapOne)
    : planUnwrap(model, nodeIds[0] ?? '');
  return {
    wrap: wrap.ok ? { disabled: false } : { disabled: true, tooltip: wrap.reason },
    unwrap: unwrap.ok ? { disabled: false } : { disabled: true, tooltip: unwrap.reason },
  };
}

function orderedSiblings(
  model: Pick<PageModel, 'nodes'>,
  nodeIds: readonly string[],
): { list: Node[]; nodes: Node[]; indexes: number[] } | null {
  const unique: string[] = [];
  for (const id of nodeIds) {
    if (id && id !== 'frontmatter' && !unique.includes(id)) unique.push(id);
  }
  if (unique.length === 0) return null;
  const first = parentList(model, unique[0]!);
  if (!first) return null;
  const parent = findParentNode(model.nodes, unique[0]!);
  const entries: Array<{ node: Node; index: number }> = [];
  for (const id of unique) {
    const found = parentList(model, id);
    if (!found) return null;
    const node = found.list[found.index];
    if (!node) return null;
    const other = findParentNode(model.nodes, id);
    if (other !== parent || found.list !== first.list) return null;
    entries.push({ node, index: found.index });
  }
  entries.sort((a, b) => a.index - b.index);
  return {
    list: first.list,
    nodes: entries.map((entry) => entry.node),
    indexes: entries.map((entry) => entry.index),
  };
}

function parentHoldsDiv(
  parent: Node | null,
  slot: string | null,
  insertables: Insertable[] | null | undefined,
): boolean {
  if (!parent) return true;
  const named = !!slot;
  if (named && (parent.kind === 'component' || parent.id === 'layout')) {
    if (parent.id === 'layout') return true;
    const tag = tagOfNode(parent, insertables);
    return tag ? acceptsChildren(
      { id: 'probe', kind: 'element', name: tag, props: {}, children: [] },
      'div',
      [],
    ) : true;
  }
  if (!isParent(parent)) return false;
  return acceptsChildren(parent, 'div', insertables);
}

function dropElementRules(
  sheets: readonly Stylesheet[],
  names: ReadonlySet<string>,
): readonly Stylesheet[] {
  if (names.size === 0) return sheets;
  let changed = false;
  const next = sheets.map((sheet) => {
    if (!isElementStylesheetPath(sheet.path)) return sheet;
    const css = removeClassRules(sheet.css, names);
    if (css === sheet.css) return sheet;
    changed = true;
    return { path: sheet.path, css };
  });
  return changed ? next : sheets;
}

function firstReleased(kids: readonly Node[]): string | null {
  for (const kid of kids) {
    if (kid.kind !== 'comment') return kid.id;
  }
  return kids[0]?.id ?? null;
}

function isDocumentTag(node: Node): boolean {
  return node.kind === 'element' && DOCUMENT_TAGS.has(String(node.name).toLowerCase());
}

function namedSlot(slot: string | null | undefined): string | null {
  if (!slot || slot === 'default') return null;
  return slot;
}

function unitStart(list: readonly Node[], index: number): number {
  const prev = index > 0 ? list[index - 1] : null;
  return prev && prev.kind === 'comment' ? index - 1 : index;
}

function parentList(
  model: Pick<PageModel, 'nodes'>,
  nodeId: string,
): { list: Node[]; index: number } | null {
  const parent = findParentNode(model.nodes, nodeId);
  const list = parent ? childrenOf(parent) ?? [] : model.nodes;
  const index = list.findIndex((node) => node.id === nodeId);
  if (index < 0) return null;
  return { list, index };
}

function fail(reason: string): { ok: false; reason: string } {
  return { ok: false, reason };
}
