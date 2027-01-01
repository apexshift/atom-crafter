export const STRUCTURE_FIRST_INDENT_PX = 22;
export const STRUCTURE_NEST_INDENT_PX = 9;
export const STRUCTURE_GUIDE_INSET_PX = 9;
export const STRUCTURE_ROW_MIN_PX = 180;
export const STRUCTURE_SLOT_MIN_PX = 240;
export const STRUCTURE_HOST_MIN_PX = 260;

export type RowZone = 'before' | 'inside' | 'after';

export type StructureDropHit =
  | { intoId: string; place: 'inside'; valid: boolean; parentId?: undefined; index?: undefined; slot?: undefined; rowKey?: undefined }
  | { parentId: string | null; index: number; place: 'before' | 'after'; valid: boolean; slot?: string | null; intoId?: undefined; rowKey?: string }

export function rowIndentPx(isRoot: boolean, depth: number): number {
  if (isRoot) return 0;
  const level = Math.max(depth, 1);
  return STRUCTURE_FIRST_INDENT_PX + (level - 1) * STRUCTURE_NEST_INDENT_PX;
}

export function slotChildIndentPx(hasKids: boolean): number {
  return hasKids ? STRUCTURE_FIRST_INDENT_PX : 0;
}

export function slotLaneLabel(name: string): string {
  return `Slot: ${name}`;
}

export const SLOT_EMPTY_HINT = 'empty';

export function zoneFromPointer(clientY: number, top: number, height: number, canHost: boolean): RowZone {
  if (canHost && height <= 0) return 'inside';
  const y = (clientY - top) / Math.max(height, 1);
  if (!canHost) return y < 0.5 ? 'before' : 'after';
  if (y < 0.25) return 'before';
  if (y > 0.75) return 'after';
  return 'inside';
}

export function siblingAfterIndex(
  index: number,
  lastIndex: number,
  nextDropIndex: number | undefined,
  trailingDropIndex: number,
): number {
  if (index === lastIndex) return trailingDropIndex;
  return nextDropIndex ?? trailingDropIndex;
}

export type RowMoveTarget = {
  parentId: string | null;
  index: number;
  slot?: string | null;
};

export function dropTargetForZone(
  zone: RowZone,
  row: { dropParentId: string | null; dropIndex: number; slot: string | null },
  afterIndex: number,
  dropHostId: string,
  dropChildCount: number,
): RowMoveTarget {
  if (zone === 'inside') {
    return { parentId: dropHostId, index: dropChildCount };
  }
  const target: RowMoveTarget = {
    parentId: row.dropParentId,
    index: zone === 'before' ? row.dropIndex : afterIndex,
  };
  if (row.slot === 'default') target.slot = null;
  else if (row.slot) target.slot = row.slot;
  return target;
}

export function dropPlaceOnRow(
  hit: StructureDropHit | null,
  row: { key: string; nodeId: string; kind: string },
): { place: RowZone; valid: boolean } | null {
  if (!hit) return null;
  if (hit.place === 'inside') {
    const into = row.kind === 'slot' ? row.key : row.nodeId;
    if (hit.intoId === into) return { place: 'inside', valid: hit.valid };
    return null;
  }
  if (hit.rowKey !== row.key) return null;
  if (hit.place === 'before') return { place: 'before', valid: hit.valid };
  return { place: 'after', valid: hit.valid };
}
