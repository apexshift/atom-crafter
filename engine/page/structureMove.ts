import { acceptsChildren, tagOfNode } from '../drag/insertTarget.ts';
import { VOID_TAGS } from '../schema/elementSchemas.ts';
import { childSlotKey } from './astroMeta.ts';
import type { Insertable } from './insertable.ts';
import { childrenOf, isParent, nameOf, type Node } from './node.ts';
import { findParentNode } from './pageModelQueries.ts';
import { moveNode, type MoveTarget, type PageModel, type Toast } from './pageModel.ts';

export type StructureMoveDir = 'up' | 'down' | 'out' | 'in';

export type StructureMovePlan =
  | { ok: true; target: NonNullable<MoveTarget>; label: string }
  | { ok: false; reason: string; silent: boolean };

export type StructureMoveCap = { disabled: boolean; tooltip?: string };

export const STRUCTURE_MOVE_LABELS: Record<StructureMoveDir, string> = {
  up: 'Move up',
  down: 'Move down',
  out: 'Move out',
  in: 'Move in',
};

export const STRUCTURE_MOVE_REASONS = {
  missing: 'Nothing is selected.',
  noParent: 'This element has no parent to move out of.',
  noPrevious: 'There is no previous sibling to move into.',
  voidChild: 'This element cannot have children.',
  noDefaultSlot: 'This component has no default slot.',
  notSiblings: 'Move needs elements that share a parent.',
} as const;

export function planStructureMove(
  model: Pick<PageModel, 'nodes'>,
  nodeId: string,
  dir: StructureMoveDir,
  insertables: Insertable[] | null | undefined,
): StructureMovePlan {
  const found = parentList(model, nodeId);
  if (!found) return fail(STRUCTURE_MOVE_REASONS.missing, false);
  const node = found.list[found.index];
  if (!node) return fail(STRUCTURE_MOVE_REASONS.missing, false);
  const parent = findParentNode(model.nodes, node.id);
  switch (dir) {
    case 'up':
      return planAmongSiblings(found, parent, -1);
    case 'down':
      return planAmongSiblings(found, parent, 1);
    case 'out':
      return planOut(model, parent, node, insertables);
    case 'in':
      return planIn(found, node, insertables);
    default: {
      const _exhaustive: never = dir;
      return _exhaustive;
    }
  }
}

export function structureMove(
  model: PageModel,
  nodeId: string,
  dir: StructureMoveDir,
  insertables: Insertable[] | null | undefined,
): { model: PageModel; toast?: Toast } {
  return structureMoveMany(model, [nodeId], dir, insertables);
}

export function structureMoveMany(
  model: PageModel,
  nodeIds: readonly string[],
  dir: StructureMoveDir,
  insertables: Insertable[] | null | undefined,
): { model: PageModel; toast?: Toast } {
  const ids = uniqueIds(nodeIds);
  if (ids.length <= 1) return applyOne(model, ids[0] ?? '', dir, insertables);
  const plan = planStructureMoveMany(model, ids, dir, insertables);
  if (!plan.ok) {
    if (plan.silent) return { model };
    return { model, toast: { msg: plan.reason, kind: 'info' } };
  }
  const ordered = orderedSiblings(model, ids);
  if (!ordered) return { model };
  const tools = insertables ?? [];
  const firstId = ordered.nodes[0]!.id;
  const first = moveNode(model, firstId, plan.target, tools);
  if (first.toast?.kind === 'error') return first;
  let next = first.model;
  let cursor = firstId;
  for (const node of ordered.nodes.slice(1)) {
    const found = parentList(next, cursor);
    if (!found) break;
    const parent = findParentNode(next.nodes, cursor);
    const slot = 'slot' in plan.target ? { slot: plan.target.slot } : {};
    const moved = moveNode(
      next,
      node.id,
      { parentId: parent?.id ?? null, index: found.index + 1, ...slot },
      tools,
    );
    if (moved.toast?.kind === 'error') return moved;
    next = moved.model;
    cursor = node.id;
  }
  return { model: next };
}

export function structureMoveCaps(
  model: Pick<PageModel, 'nodes'>,
  nodeId: string | readonly string[],
  insertables: Insertable[] | null | undefined,
): Record<StructureMoveDir, StructureMoveCap> {
  const ids = uniqueIds(typeof nodeId === 'string' ? [nodeId] : nodeId);
  const cap = (dir: StructureMoveDir): StructureMoveCap => {
    const plan = ids.length <= 1
      ? planStructureMove(model, ids[0] ?? '', dir, insertables)
      : planStructureMoveMany(model, ids, dir, insertables);
    if (plan.ok) return { disabled: false };
    if (plan.silent) return { disabled: true };
    return { disabled: true, tooltip: plan.reason };
  };
  return { out: cap('out'), in: cap('in'), up: cap('up'), down: cap('down') };
}

function applyOne(
  model: PageModel,
  nodeId: string,
  dir: StructureMoveDir,
  insertables: Insertable[] | null | undefined,
): { model: PageModel; toast?: Toast } {
  const plan = planStructureMove(model, nodeId, dir, insertables);
  if (!plan.ok) {
    if (plan.silent) return { model };
    return { model, toast: { msg: plan.reason, kind: 'info' } };
  }
  return moveNode(model, nodeId, plan.target, insertables ?? []);
}

function planStructureMoveMany(
  model: Pick<PageModel, 'nodes'>,
  nodeIds: readonly string[],
  dir: StructureMoveDir,
  insertables: Insertable[] | null | undefined,
): StructureMovePlan {
  const ordered = orderedSiblings(model, nodeIds);
  if (!ordered) {
    const present = nodeIds.filter((id) => parentList(model, id));
    if (present.length === 0) return fail(STRUCTURE_MOVE_REASONS.missing, false);
    return fail(STRUCTURE_MOVE_REASONS.notSiblings, false);
  }
  const first = ordered.nodes[0]!;
  const lastIndex = ordered.indexes[ordered.indexes.length - 1]!;
  const parent = findParentNode(model.nodes, first.id);
  switch (dir) {
    case 'up': {
      const prev = previousRowIndex(ordered.list, ordered.indexes[0]!);
      if (prev == null) return fail('', true);
      return {
        ok: true,
        target: { parentId: parent?.id ?? null, index: unitStart(ordered.list, prev) },
        label: STRUCTURE_MOVE_LABELS.up,
      };
    }
    case 'down': {
      const next = nextRowIndex(ordered.list, lastIndex);
      if (next == null) return fail('', true);
      return {
        ok: true,
        target: { parentId: parent?.id ?? null, index: next + 1 },
        label: STRUCTURE_MOVE_LABELS.down,
      };
    }
    case 'out': {
      const firstPlan = planOut(model, parent, first, insertables);
      if (!firstPlan.ok) return firstPlan;
      for (const node of ordered.nodes.slice(1)) {
        const next = planOut(model, parent, node, insertables);
        if (!next.ok) return next;
      }
      return firstPlan;
    }
    case 'in': {
      const firstPlan = planIn(
        { list: ordered.list, index: ordered.indexes[0]! },
        first,
        insertables,
      );
      if (!firstPlan.ok) return firstPlan;
      const prev = previousRowIndex(ordered.list, ordered.indexes[0]!);
      const host = prev == null ? null : ordered.list[prev];
      if (!host) return fail(STRUCTURE_MOVE_REASONS.noPrevious, false);
      for (const node of ordered.nodes.slice(1)) {
        const childTag = tagOfNode(node, insertables);
        if (!isParent(host) || !hostTakes(host, childTag, insertables, false)) {
          return fail(holdReason(host, childTag, insertables, false), false);
        }
      }
      return firstPlan;
    }
    default: {
      const _exhaustive: never = dir;
      return _exhaustive;
    }
  }
}

function uniqueIds(nodeIds: readonly string[]): string[] {
  const out: string[] = [];
  for (const id of nodeIds) {
    if (id && id !== 'frontmatter' && !out.includes(id)) out.push(id);
  }
  return out;
}

function orderedSiblings(
  model: Pick<PageModel, 'nodes'>,
  nodeIds: readonly string[],
): { list: Node[]; nodes: Node[]; indexes: number[] } | null {
  const ids = uniqueIds(nodeIds);
  if (ids.length === 0) return null;
  const first = parentList(model, ids[0]!);
  if (!first) return null;
  const parent = findParentNode(model.nodes, ids[0]!);
  const entries: Array<{ node: Node; index: number }> = [];
  for (const id of ids) {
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

function planAmongSiblings(
  found: { list: Node[]; index: number },
  parent: Node | null,
  step: -1 | 1,
): StructureMovePlan {
  const sibling = step < 0
    ? previousRowIndex(found.list, found.index)
    : nextRowIndex(found.list, found.index);
  if (sibling == null) return fail('', true);
  const index = step < 0 ? unitStart(found.list, sibling) : sibling + 1;
  return {
    ok: true,
    target: { parentId: parent?.id ?? null, index },
    label: STRUCTURE_MOVE_LABELS[step < 0 ? 'up' : 'down'],
  };
}

function planOut(
  model: Pick<PageModel, 'nodes'>,
  parent: Node | null,
  node: Node,
  insertables: Insertable[] | null | undefined,
): StructureMovePlan {
  if (!parent) return fail(STRUCTURE_MOVE_REASONS.noParent, false);
  const grand = findParentNode(model.nodes, parent.id);
  const outer = grand ? (childrenOf(grand) ?? []) : model.nodes;
  const at = outer.findIndex((child) => child.id === parent.id);
  if (at < 0) return fail(STRUCTURE_MOVE_REASONS.noParent, false);
  const childTag = tagOfNode(node, insertables);
  if (grand && !hostTakes(grand, childTag, insertables, childSlotKey(parent) !== 'default')) {
    return fail(holdReason(grand, childTag, insertables, true), false);
  }
  return {
    ok: true,
    target: {
      parentId: grand?.id ?? null,
      index: unitStart(outer, at),
      slot: namedSlot(childSlotKey(parent)),
    },
    label: STRUCTURE_MOVE_LABELS.out,
  };
}

function planIn(
  found: { list: Node[]; index: number },
  node: Node,
  insertables: Insertable[] | null | undefined,
): StructureMovePlan {
  const prev = previousRowIndex(found.list, found.index);
  if (prev == null) return fail(STRUCTURE_MOVE_REASONS.noPrevious, false);
  const host = found.list[prev];
  if (!host) return fail(STRUCTURE_MOVE_REASONS.noPrevious, false);
  const childTag = tagOfNode(node, insertables);
  if (!isParent(host) || !hostTakes(host, childTag, insertables, false)) {
    return fail(holdReason(host, childTag, insertables, false), false);
  }
  const kids = childrenOf(host) ?? [];
  const slots = declaredSlots(host, insertables);
  const index = slots.includes('default') ? lastIndexInSlot(kids, 'default') : kids.length;
  return {
    ok: true,
    target: slots.includes('default')
      ? { parentId: host.id, index, slot: null }
      : { parentId: host.id, index },
    label: STRUCTURE_MOVE_LABELS.in,
  };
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
    if (tag && childTag) {
      return acceptsChildren(
        { id: 'probe', kind: 'element', name: tag, props: {}, children: [] },
        childTag,
        [],
      );
    }
    return true;
  }
  if (!isParent(host)) return false;
  return acceptsChildren(host, childTag, insertables);
}

function holdReason(
  host: Node,
  childTag: string | null,
  insertables: Insertable[] | null | undefined,
  leaving: boolean,
): string {
  if (!isParent(host) || (host.kind === 'element' && VOID_TAGS.has(String(host.name).toLowerCase()))) {
    return STRUCTURE_MOVE_REASONS.voidChild;
  }
  if (host.kind === 'component' && host.id !== 'layout') {
    const slots = declaredSlots(host, insertables);
    if (slots.length > 0 && !slots.includes('default')) return STRUCTURE_MOVE_REASONS.noDefaultSlot;
  }
  const noun = childTag || 'element';
  if (noun === 'div' || !childTag) {
    return leaving ? 'The parent cannot hold a Div.' : 'This element cannot hold a Div.';
  }
  return leaving ? `The parent cannot hold a ${noun}.` : `This element cannot hold a ${noun}.`;
}

function declaredSlots(node: Node, insertables: Insertable[] | null | undefined): string[] {
  if (node.kind !== 'component') return [];
  const named = nameOf(node);
  if (!named) return [];
  return (insertables || []).find((item) => item.name === named)?.slots ?? [];
}

function lastIndexInSlot(kids: readonly Node[], slot: string): number {
  let last = -1;
  kids.forEach((kid, index) => {
    if (childSlotKey(kid) === slot) last = index;
  });
  return last === -1 ? kids.length : last + 1;
}

function namedSlot(slot: string | null | undefined): string | null {
  if (!slot || slot === 'default') return null;
  return slot;
}

function previousRowIndex(list: readonly Node[], index: number): number | null {
  for (let i = unitStart(list, index) - 1; i >= 0; i--) {
    if (!isAttachedComment(list, i)) return i;
  }
  return null;
}

function nextRowIndex(list: readonly Node[], index: number): number | null {
  for (let i = index + 1; i < list.length; i++) {
    if (!isAttachedComment(list, i)) return i;
  }
  return null;
}

function unitStart(list: readonly Node[], index: number): number {
  const prev = index > 0 ? list[index - 1] : null;
  return prev && prev.kind === 'comment' ? index - 1 : index;
}

function isAttachedComment(list: readonly Node[], index: number): boolean {
  return list[index]?.kind === 'comment' && index + 1 < list.length;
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

function fail(reason: string, silent: boolean): StructureMovePlan {
  return { ok: false, reason, silent };
}
