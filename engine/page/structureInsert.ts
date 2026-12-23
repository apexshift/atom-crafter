import { canContainTag, VOID_TAGS } from '../schema/elementSchemas.ts';
import {
  acceptsChildren,
  tagOfNode,
  type InsertItem,
} from '../drag/insertTarget.ts';
import { childSlotKey } from './astroMeta.ts';
import {
  applyElementClassEdit,
  type ElementClassMutation,
  type Stylesheet,
} from './elementClassEdit.ts';
import type { Insertable } from './insertable.ts';
import { childrenOf, isParent, nameOf, type Node } from './node.ts';
import { findNodeById, findParentNode } from './pageModelQueries.ts';
import type { MoveTarget, PageModel } from './pageModel.ts';

export type StructureInsertWhere = 'child' | 'after';

export type StructureInsertAnchor =
  | { type: 'node'; nodeId: string }
  | { type: 'slot'; hostId: string; slot: string };

export type StructureInsertItem =
  | { type: 'element'; tag: string }
  | { type: 'component'; name: string }
  | { type: 'any' };

export type StructureInsertPlan =
  | { ok: true; target: NonNullable<MoveTarget> }
  | { ok: false; reason: string };

export const STRUCTURE_INSERT_REASONS = {
  missing: 'Nothing is selected.',
  voidChild: 'This element cannot have children.',
  noDefaultSlot: 'This component has no default slot.',
  cannotHold: 'This element cannot hold a Div.',
  parentCannotHold: 'The parent cannot hold a Div.',
  notOnSlot: 'Insert after is not available on a slot.',
} as const;

export const STRUCTURE_DIV_ITEM: StructureInsertItem = { type: 'element', tag: 'div' };

export function emptyDiv(id: string): Node {
  return { id, kind: 'element', name: 'div', props: {}, children: [] };
}

export function planStructureInsert(
  model: Pick<PageModel, 'nodes'>,
  anchor: StructureInsertAnchor,
  where: StructureInsertWhere,
  item: StructureInsertItem,
  insertables: Insertable[] | null | undefined,
): StructureInsertPlan {
  const childTag = tagOfItem(item, insertables);
  if (anchor.type === 'slot') {
    if (where === 'after') return fail(STRUCTURE_INSERT_REASONS.notOnSlot);
    const host = findNodeById(model.nodes, anchor.hostId);
    if (!host) return fail(STRUCTURE_INSERT_REASONS.missing);
    const kids = childrenOf(host) ?? [];
    if (!hostTakes(host, childTag, insertables, true)) {
      return fail(holdReason(where, item));
    }
    return {
      ok: true,
      target: {
        parentId: host.id,
        index: lastIndexInSlot(kids, anchor.slot),
        slot: namedSlot(anchor.slot),
      },
    };
  }

  const node = findNodeById(model.nodes, anchor.nodeId);
  if (!node) return fail(STRUCTURE_INSERT_REASONS.missing);

  if (where === 'child') {
    const childBlock = childRefusal(node, insertables);
    if (childBlock) return fail(childBlock);
    if (!hostTakes(node, childTag, insertables, false)) {
      return fail(holdReason(where, item));
    }
    const kids = childrenOf(node) ?? [];
    const slots = declaredSlots(node, insertables);
    const index = slots.includes('default') ? lastIndexInSlot(kids, 'default') : kids.length;
    return {
      ok: true,
      target: slots.includes('default')
        ? { parentId: node.id, index, slot: null }
        : { parentId: node.id, index },
    };
  }

  const parent = findParentNode(model.nodes, node.id);
  const list = parent ? (childrenOf(parent) ?? []) : model.nodes;
  const at = list.findIndex((child) => child.id === node.id);
  if (at < 0) return fail(STRUCTURE_INSERT_REASONS.missing);
  const slotKey = childSlotKey(node);
  if (parent && !hostTakes(parent, childTag, insertables, slotKey !== 'default')) {
    return fail(holdReason(where, item));
  }
  return {
    ok: true,
    target: {
      parentId: parent?.id ?? null,
      index: at + 1,
      slot: namedSlot(slotKey),
    },
  };
}

export function insertStructureDiv(input: {
  model: PageModel;
  stylesheets?: readonly Stylesheet[];
  anchor: StructureInsertAnchor;
  where: StructureInsertWhere;
  insertables: Insertable[] | null | undefined;
  id: string;
  taken?: ReadonlySet<string>;
  random?: () => number;
}): { ok: true; mutation: ElementClassMutation } | { ok: false; reason: string } {
  const plan = planStructureInsert(
    input.model,
    input.anchor,
    input.where,
    STRUCTURE_DIV_ITEM,
    input.insertables,
  );
  if (!plan.ok) return plan;
  const mutation = applyElementClassEdit({
    model: input.model,
    stylesheets: input.stylesheets ?? [],
    edit: { type: 'insert-node', node: emptyDiv(input.id), target: plan.target },
    ...(input.taken ? { taken: input.taken } : {}),
    ...(input.random ? { random: input.random } : {}),
  });
  return { ok: true, mutation };
}

export function structureInsertItem(item: InsertItem | { type: string; tag?: string; name?: string } | null | undefined): StructureInsertItem {
  if (item && item.type === 'element' && typeof item.tag === 'string' && item.tag) {
    return { type: 'element', tag: item.tag };
  }
  if (item && item.type === 'component' && typeof item.name === 'string' && item.name) {
    return { type: 'component', name: item.name };
  }
  return { type: 'any' };
}

function fail(reason: string): StructureInsertPlan {
  return { ok: false, reason };
}

function namedSlot(slot: string | null | undefined): string | null {
  if (!slot || slot === 'default') return null;
  return slot;
}

function lastIndexInSlot(kids: readonly Node[], slot: string): number {
  let last = -1;
  kids.forEach((kid, index) => {
    if (childSlotKey(kid) === slot) last = index;
  });
  return last === -1 ? kids.length : last + 1;
}

function declaredSlots(node: Node, insertables: Insertable[] | null | undefined): string[] {
  if (node.kind !== 'component') return [];
  const named = nameOf(node);
  if (!named) return [];
  return (insertables || []).find((item) => item.name === named)?.slots ?? [];
}

function childRefusal(node: Node, insertables: Insertable[] | null | undefined): string | null {
  if (node.kind === 'element' && VOID_TAGS.has(String(node.name).toLowerCase())) {
    return STRUCTURE_INSERT_REASONS.voidChild;
  }
  if (node.kind === 'component') {
    const slots = declaredSlots(node, insertables);
    if (node.id === 'layout') {
      if (slots.length > 0 && !slots.includes('default')) return STRUCTURE_INSERT_REASONS.noDefaultSlot;
      return null;
    }
    if (!slots.includes('default')) return STRUCTURE_INSERT_REASONS.noDefaultSlot;
  }
  return null;
}

function hostTakes(
  host: Node,
  childTag: string | null,
  insertables: Insertable[] | null | undefined,
  namedSlot: boolean,
): boolean {
  if (namedSlot && (host.kind === 'component' || host.id === 'layout')) {
    if (host.id === 'layout') return true;
    const tag = tagOfNode(host, insertables);
    return tag && childTag ? canContainTag(tag, childTag) : true;
  }
  if (!isParent(host)) return false;
  return acceptsChildren(host, childTag, insertables);
}

function tagOfItem(
  item: StructureInsertItem,
  insertables: Insertable[] | null | undefined,
): string | null {
  if (item.type === 'element') return item.tag;
  if (item.type === 'component') {
    const comp = (insertables || []).find((entry) => entry.name === item.name);
    return tagOfNode(
      { id: 'probe', kind: 'component', name: item.name, props: {}, children: null },
      comp ? [comp] : insertables,
    );
  }
  return null;
}

function holdReason(where: StructureInsertWhere, item: StructureInsertItem): string {
  const noun = item.type === 'element' ? item.tag : item.type === 'component' ? item.name : 'element';
  const hold = noun === 'div' ? STRUCTURE_INSERT_REASONS.cannotHold : `This element cannot hold a ${noun}.`;
  const parentHold = noun === 'div' ? STRUCTURE_INSERT_REASONS.parentCannotHold : `The parent cannot hold a ${noun}.`;
  return where === 'child' ? hold : parentHold;
}
