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
  const plan = planStructureMove(model, nodeId, dir, insertables);
  if (!plan.ok) {
    if (plan.silent) return { model };
    return { model, toast: { msg: plan.reason, kind: 'info' } };
  }
  return moveNode(model, nodeId, plan.target, insertables ?? []);
}

export function structureMoveCaps(
  model: Pick<PageModel, 'nodes'>,
  nodeId: string,
  insertables: Insertable[] | null | undefined,
): Record<StructureMoveDir, StructureMoveCap> {
  const cap = (dir: StructureMoveDir): StructureMoveCap => {
    const plan = planStructureMove(model, nodeId, dir, insertables);
    if (plan.ok) return { disabled: false };
    if (plan.silent) return { disabled: true };
    return { disabled: true, tooltip: plan.reason };
  };
  return { out: cap('out'), in: cap('in'), up: cap('up'), down: cap('down') };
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
