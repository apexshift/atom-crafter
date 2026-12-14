import type { Node } from '../../../engine/page/pageModel.js';
import { nameOf, type CommentNode } from '../../../engine/page/node.js';
import { hidesChildRows, noteText } from '../../../engine/drag/treeSelection.js';
import { slotGroupsOf, hasNamedSlotChildren } from '../../../engine/page/astroMeta.ts';
import { elementLabel, renderedClassLabel } from '../../app/structureClassLabels.ts';
import type { PseudoElementScope } from '../../client/selection/useSelectionStore.ts';
import { thenBranch, rowChildren, rowHost } from './branches.js';

export type RowKey = { id: string; pseudo: PseudoElementScope };

export type DropSpot = { parentId: string | null; index: number };

export type NodeLine = {
  kind: 'node';
  key: RowKey;
  node: Node;
  note: CommentNode | null;
  label: string;
  hint: string | null;
  indent: number;
  level: number;
  expandable: boolean;
  collapsed: boolean;
  dropInto: DropSpot | null;
};

export type StructureLine =
  | { kind: 'frontmatter'; key: RowKey; level: 1; indent: 0 }
  | NodeLine
  | { kind: 'pseudo'; key: RowKey; nodeId: string; pseudo: 'before' | 'after'; indent: number; level: number }
  | { kind: 'slot'; name: string; indent: number }
  | { kind: 'gap'; target: DropSpot; indent: number };

type SelectableLine = Extract<StructureLine, { key: RowKey }>;

export type RowListInput = {
  nodes: Node[];
  collapseOverrides: ReadonlyMap<string, boolean>;
  beforeIds?: ReadonlySet<string> | null | undefined;
  afterIds?: ReadonlySet<string> | null | undefined;
  liveClassesById?: ReadonlyMap<string, string[]> | null | undefined;
  currentLayoutName?: string | null | undefined;
};

export type RowMove = { select: RowKey } | { expand: string } | { collapse: string };

const ANNOTATABLE = new Set(['element', 'component']);

export function buildRowList(input: RowListInput): StructureLine[] {
  const lines: StructureLine[] = [{ kind: 'frontmatter', key: { id: 'frontmatter', pseudo: null }, level: 1, indent: 0 }];
  pushList(lines, input, input.nodes, null, 0);
  return lines;
}

function pushList(out: StructureLine[], input: RowListInput, nodes: Node[], parentId: string | null, depth: number): void {
  const notes = new Map<number, CommentNode>();
  nodes.forEach((n, i) => {
    const next = nodes[i + 1];
    if (n.kind === 'comment' && next && ANNOTATABLE.has(next.kind)) notes.set(i + 1, n);
  });
  nodes.forEach((node, i) => {
    if (notes.has(i + 1)) return;
    const note = notes.get(i) ?? null;
    out.push({ kind: 'gap', target: { parentId, index: note ? i - 1 : i }, indent: depth });
    pushNode(out, input, node, note, depth);
  });
  if (nodes.length > 0) out.push({ kind: 'gap', target: { parentId, index: nodes.length }, indent: depth });
}

function pushNode(out: StructureLine[], input: RowListInput, node: Node, note: CommentNode | null, depth: number): void {
  const kids = rowChildren(node);
  const showModel = kids.length > 0 && !hidesChildRows(node, kids);
  const before = !!input.beforeIds?.has(node.id);
  const after = !!input.afterIds?.has(node.id);
  const expandable = showModel || before || after;
  const collapsed = expandable && (input.collapseOverrides.get(node.id) ?? defaultCollapsed(node));
  const host = rowHost(node) ?? node;
  out.push({
    kind: 'node',
    key: { id: node.id, pseudo: null },
    node,
    note,
    ...labelOf(node, input),
    indent: depth,
    level: depth + 1,
    expandable,
    collapsed,
    dropInto: hostsChildren(node) ? { parentId: host.id, index: kids.length } : null,
  });
  if (!expandable || collapsed) return;
  const inner = depth + 1;
  if (before) out.push(pseudoLine(node.id, 'before', inner));
  if (showModel) {
    if (node.kind === 'component' && !node.dynamicTag && hasNamedSlotChildren(kids)) {
      for (const group of slotGroupsOf(kids)) {
        if (group.slot !== null) out.push({ kind: 'slot', name: group.slot, indent: inner });
        pushList(out, input, group.nodes, host.id, inner);
      }
    } else {
      pushList(out, input, kids, host.id, inner);
    }
  }
  if (after) out.push(pseudoLine(node.id, 'after', inner));
}

function pseudoLine(nodeId: string, pseudo: 'before' | 'after', depth: number): StructureLine {
  return { kind: 'pseudo', key: { id: nodeId, pseudo }, nodeId, pseudo, indent: depth, level: depth + 1 };
}

function hostsChildren(node: Node): boolean {
  return (
    node.kind === 'component' ||
    node.kind === 'element' ||
    node.kind === 'chunk-group' ||
    node.kind === 'map' ||
    node.kind === 'branch' ||
    !!thenBranch(node)
  );
}

function labelOf(node: Node, input: RowListInput): { label: string; hint: string | null } {
  if (node.id === 'layout') {
    const layout = input.currentLayoutName;
    const label = nameOf(node) || layout || '';
    return { label, hint: layout && layout !== label ? layout : null };
  }
  return { label: nodeLabel(node, input.liveClassesById?.get(node.id)), hint: null };
}

function nodeLabel(node: Node, live: string[] | undefined): string {
  switch (node.kind) {
    case 'text':
      return truncate(node.value, 34);
    case 'comment':
      return truncate((node.value ?? '').trim(), 30);
    case 'raw':
      return node.name ?? '';
    case 'raw-line':
      return truncate(node.value, 30);
    case 'element':
      return truncate(renderedClassLabel(node, live), 40);
    case 'chunk-group':
      return node.name ?? '';
    case 'expr':
      return truncate((node.value ?? '').replace(/\s+/g, ' '), 34);
    case 'map': {
      const head = node.head ?? '';
      const at = head.indexOf('.map');
      return at > 0 ? head.slice(0, at + 4) : truncate(head, 24);
    }
    case 'cond':
      return truncate(`if ${node.test ?? ''}`, 40);
    case 'branch':
      return node.name === 'else' ? 'else' : 'then';
    default:
      if (node.dynamicTag) {
        const named = elementLabel(node);
        return truncate(named === node.name && live?.length ? live[0] : named, 40);
      }
      return node.name ?? '';
  }
}

export function noteLabel(note: CommentNode): string {
  return truncate(noteText(note.value).replace(/\s+/g, ' '), 44);
}

function truncate(s: unknown, n: number): string {
  const str = String(s ?? '');
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
}

export function defaultCollapsed(node: Node): boolean {
  return rowChildren(node).length > 0;
}

export function expandAncestors(toggled: Map<string, boolean>, nodes: Node[], selectedId: string): Map<string, boolean> {
  const chain: Node[] = [];
  const walk = (list: Node[], trail: Node[]): boolean => {
    for (const n of list) {
      if (n.id === selectedId) {
        chain.push(...trail);
        return true;
      }
      if (walk(rowChildren(n), [...trail, n])) return true;
    }
    return false;
  };
  walk(nodes, []);
  let next = toggled;
  for (const a of chain) {
    const collapsed = next.get(a.id) ?? defaultCollapsed(a);
    if (!collapsed) continue;
    if (next === toggled) next = new Map(toggled);
    next.set(a.id, false);
  }
  return next;
}

function isSelectable(line: StructureLine): line is SelectableLine {
  return line.kind === 'frontmatter' || line.kind === 'node' || line.kind === 'pseudo';
}

export function moveFromKey(lines: readonly StructureLine[], current: RowKey | null, key: string): RowMove | null {
  const rows = lines.filter(isSelectable);
  const first = rows[0];
  const last = rows.at(-1);
  const select = (row: SelectableLine | undefined): RowMove | null => (row ? { select: row.key } : null);
  if (key === 'Home') return select(first);
  if (key === 'End') return select(last);
  const at = current ? rows.findIndex((r) => r.key.id === current.id && r.key.pseudo === current.pseudo) : -1;
  const row = rows[at];
  if (!row) {
    if (key === 'ArrowDown') return select(first);
    if (key === 'ArrowUp') return select(last);
    return null;
  }
  switch (key) {
    case 'ArrowDown':
      return select(rows[at + 1]);
    case 'ArrowUp':
      return select(rows[at - 1]);
    case 'ArrowRight': {
      if (row.kind !== 'node' || !row.expandable) return null;
      if (row.collapsed) return { expand: row.key.id };
      const next = rows[at + 1];
      return next && next.level > row.level ? select(next) : null;
    }
    case 'ArrowLeft': {
      if (row.kind === 'node' && row.expandable && !row.collapsed) return { collapse: row.key.id };
      for (let i = at - 1; i >= 0; i--) {
        const above = rows[i];
        if (above && above.level < row.level) return select(above);
      }
      return null;
    }
    default:
      return null;
  }
}
