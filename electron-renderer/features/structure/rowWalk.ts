import type { Node } from '../../../engine/page/pageModel.ts';
import {
  slotDataFromInsertables,
  structureRows,
  type StructureRow,
} from './rowList.ts';

export type DrawnWalk = 'up' | 'down' | 'left' | 'right' | 'home' | 'end';

export type DrawnWalkResult = {
  key: string;
  collapse?: { nodeId: string; collapsed: boolean };
};

export type WalkableRow = {
  key: string;
  nodeId: string;
  parentKey: string | null;
  expandable: boolean;
  collapsed: boolean;
  kind: string;
  pseudo: 'before' | 'after' | null;
};

const LANE = new Set(['slot', 'undeclared']);

export function currentRowKey(
  rows: readonly WalkableRow[],
  selectedId: string | null | undefined,
  pseudo: 'before' | 'after' | null | undefined,
): string | null {
  if (!selectedId) return null;
  if (pseudo) {
    const layer = rows.find((row) => row.nodeId === selectedId && row.pseudo === pseudo);
    if (layer) return layer.key;
  }
  const primary = rows.find(
    (row) => row.nodeId === selectedId && row.pseudo == null && !LANE.has(row.kind),
  );
  return primary?.key ?? rows.find((row) => row.nodeId === selectedId)?.key ?? null;
}

export function walkDrawnRows(
  rows: readonly WalkableRow[],
  currentKey: string | null,
  action: DrawnWalk,
): DrawnWalkResult | null {
  if (rows.length === 0) return null;
  const at = currentKey == null ? -1 : rows.findIndex((row) => row.key === currentKey);
  switch (action) {
    case 'home':
      return { key: rows[0]!.key };
    case 'end':
      return { key: rows[rows.length - 1]!.key };
    case 'up':
      if (at <= 0) return { key: rows[0]!.key };
      return { key: rows[at - 1]!.key };
    case 'down':
      if (at < 0) return { key: rows[0]!.key };
      if (at >= rows.length - 1) return { key: rows[at]!.key };
      return { key: rows[at + 1]!.key };
    case 'right':
      return walkRight(rows, at);
    case 'left':
      return walkLeft(rows, at);
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export function rangeRowKeys(
  rows: readonly WalkableRow[],
  fromKey: string,
  toKey: string,
): string[] {
  const a = rows.findIndex((row) => row.key === fromKey);
  const b = rows.findIndex((row) => row.key === toKey);
  if (a < 0 && b < 0) return [];
  const start = a < 0 ? b : b < 0 ? a : Math.min(a, b);
  const end = a < 0 ? b : b < 0 ? a : Math.max(a, b);
  return rows.slice(start, end + 1).map((row) => row.key);
}

export function nodeIdsInKeyRange(
  rows: readonly WalkableRow[],
  keys: readonly string[],
): string[] {
  const want = new Set(keys);
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!want.has(row.key) || LANE.has(row.kind)) continue;
    if (seen.has(row.nodeId)) continue;
    seen.add(row.nodeId);
    ids.push(row.nodeId);
  }
  return ids;
}

export function rangeNodeIds(
  rows: readonly WalkableRow[],
  fromId: string,
  toId: string,
  fromPseudo?: 'before' | 'after' | null,
  toPseudo?: 'before' | 'after' | null,
): string[] {
  const fromKey = currentRowKey(rows, fromId, fromPseudo ?? null);
  const toKey = currentRowKey(rows, toId, toPseudo ?? null);
  if (!fromKey || !toKey) return [toId];
  const ids = nodeIdsInKeyRange(rows, rangeRowKeys(rows, fromKey, toKey));
  if (ids.length === 0) return [toId];
  return ids.filter((id) => id !== toId).concat(toId);
}

export function drawnRowsForWalk(
  nodes: readonly Node[],
  insertables: ReadonlyArray<{ name?: string; slots?: readonly string[] }> = [],
): StructureRow[] {
  return structureRows({
    nodes,
    siteHidden: new Set(),
    canvasHidden: new Set(),
    expandAll: true,
    slotData: slotDataFromInsertables(nodes, insertables),
  });
}

function walkRight(rows: readonly WalkableRow[], at: number): DrawnWalkResult | null {
  if (at < 0) return { key: rows[0]!.key };
  const row = rows[at]!;
  if (row.expandable && row.collapsed) {
    return { key: row.key, collapse: { nodeId: row.nodeId, collapsed: false } };
  }
  const child = rows.find((item, index) => index > at && item.parentKey === row.key);
  return child ? { key: child.key } : { key: row.key };
}

function walkLeft(rows: readonly WalkableRow[], at: number): DrawnWalkResult | null {
  if (at < 0) return null;
  const row = rows[at]!;
  const openKids =
    row.expandable &&
    !row.collapsed &&
    rows.some((item) => item.parentKey === row.key);
  if (openKids) return { key: row.key, collapse: { nodeId: row.nodeId, collapsed: true } };
  if (row.parentKey) return { key: row.parentKey };
  return { key: row.key };
}
