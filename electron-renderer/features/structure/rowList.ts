import type { Node } from '../../../engine/page/pageModel.js';
import { isTag, nameOf, propsOf, type CommentNode, type TagNode } from '../../../engine/page/node.js';
import { hidesChildRows, noteText } from '../../../engine/drag/treeSelection.js';
import { slotGroupsOf, hasNamedSlotChildren } from '../../../engine/page/astroMeta.ts';
import { elementClasses } from '../../app/structureClassLabels.ts';
import { isElementClass } from '../../../shared/elementClass.ts';
import type { PseudoElementScope } from '../../client/selection/useSelectionStore.ts';
import { thenBranch, rowChildren, rowHost } from './branches.js';

export type RowKey = { id: string; pseudo: PseudoElementScope };

export type DropSpot = { parentId: string | null; index: number };

export type RowChip =
  | { tone: 'element'; text: string; title: string | null; unknown: boolean }
  | { tone: 'component'; text: string; title: string | null };

export type Fold = 'leaf' | 'open' | 'closed' | 'root';

export type NodeLine = {
  kind: 'node';
  key: RowKey;
  node: Node;
  note: CommentNode | null;
  chip: RowChip | null;
  label: string;
  hint: string | null;
  indent: number;
  level: number;
  fold: Fold;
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
  renderedTagsById?: ReadonlyMap<string, string> | null | undefined;
  currentLayoutName?: string | null | undefined;
};

export type RowMove = { select: RowKey } | { expand: string } | { collapse: string };

const ANNOTATABLE = new Set(['element', 'component']);

const CHIP_CHARS = 14;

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
  const fold = foldOf(showModel || before || after, depth === 0, input.collapseOverrides.get(node.id) ?? defaultCollapsed(node));
  const host = rowHost(node) ?? node;
  const chip = chipOf(node, input.renderedTagsById?.get(node.id));
  out.push({
    kind: 'node',
    key: { id: node.id, pseudo: null },
    node,
    note,
    chip,
    ...labelOf(node, note, chip, input),
    indent: depth,
    level: depth + 1,
    fold,
    dropInto: hostsChildren(node) ? { parentId: host.id, index: kids.length } : null,
  });
  if (fold === 'leaf' || fold === 'closed') return;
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

function foldOf(hasRows: boolean, topLevel: boolean, collapsed: boolean): Fold {
  if (!hasRows) return 'leaf';
  if (topLevel) return 'root';
  return collapsed ? 'closed' : 'open';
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

export function drawsIcon(line: NodeLine): boolean {
  return line.chip?.tone !== 'element';
}

function chipOf(node: Node, rendered: string | undefined): RowChip | null {
  if (node.id === 'layout') return null;
  if (node.kind === 'element') return { tone: 'element', ...cut(node.name), unknown: false };
  if (node.kind !== 'component' || node.astroAsset) return null;
  if (!node.dynamicTag) return { tone: 'component', ...cut(node.name) };
  if (!rendered) return { tone: 'element', text: 'TAG', title: null, unknown: true };
  return { tone: 'element', ...cut(rendered), unknown: false };
}

function cut(tag: string): { text: string; title: string | null } {
  return tag.length > CHIP_CHARS ? { text: `${tag.slice(0, CHIP_CHARS)}…`, title: tag } : { text: tag, title: null };
}

function labelOf(node: Node, note: CommentNode | null, chip: RowChip | null, input: RowListInput): { label: string; hint: string | null } {
  if (node.id === 'layout') {
    const layout = input.currentLayoutName;
    const label = nameOf(node) || layout || '';
    return { label, hint: layout && layout !== label ? layout : null };
  }
  if (chip && isTag(node)) {
    return { label: chipLabel(node, note, input.liveClassesById?.get(node.id)), hint: null };
  }
  return { label: nodeLabel(node), hint: null };
}

function chipLabel(node: TagNode, note: CommentNode | null, live: string[] | undefined): string {
  if (note) return noteLabel(note);
  const shared = sharedClass(node, live);
  if (shared) return truncate(`.${shared}`, 40);
  const slotName = node.name === 'slot' ? propsOf(node)?.['name'] : undefined;
  return slotName?.type === 'string' ? truncate(slotName.value.trim(), 40) : '';
}

function sharedClass(node: TagNode, live: string[] | undefined): string | undefined {
  const own = elementClasses(node).find((c) => !isElementClass(c));
  if (own || !classIsExpression(node)) return own;
  return live?.find((c) => !isElementClass(c));
}

function classIsExpression(node: TagNode): boolean {
  const props = propsOf(node);
  return props?.['class']?.type === 'expr' || props?.['class:list']?.type === 'expr';
}

function nodeLabel(node: Node): string {
  switch (node.kind) {
    case 'text':
      return truncate(node.value, 34);
    case 'comment':
      return truncate((node.value ?? '').trim(), 30);
    case 'raw':
      return node.name ?? '';
    case 'raw-line':
      return truncate(node.value, 30);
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

export function branchIds(node: Node): string[] {
  const kids = rowChildren(node);
  if (kids.length === 0 || hidesChildRows(node, kids)) return [];
  return [node.id, ...kids.flatMap(branchIds)];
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

export function guideEnd(lines: readonly StructureLine[], at: number): number {
  const root = lines[at];
  if (root?.kind !== 'node' || root.fold !== 'root') return at;
  let end = at;
  for (let i = at + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.indent === 0) break;
    if (line.kind === 'node' || line.kind === 'pseudo') end = i;
  }
  return end;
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
      if (row.kind !== 'node' || row.fold === 'leaf') return null;
      if (row.fold === 'closed') return { expand: row.key.id };
      const next = rows[at + 1];
      return next && next.level > row.level ? select(next) : null;
    }
    case 'ArrowLeft': {
      if (row.kind === 'node' && row.fold === 'open') return { collapse: row.key.id };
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
