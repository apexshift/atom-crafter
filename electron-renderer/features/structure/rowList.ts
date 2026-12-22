import { hidesChildRows } from '../../../engine/drag/treeSelection.ts';
import {
  clientDirectiveOf,
  hasNamedSlotChildren,
  slotGroupsOf,
  type SlotGroup,
} from '../../../engine/page/astroMeta.ts';
import {
  isParent,
  nameOf,
  type CommentNode,
  type Node,
} from '../../../engine/page/node.ts';
import { namesIn } from '../../../engine/class/classAttr.ts';
import { rowChildren, rowHost } from './branches.ts';
import {
  firstSharedClass,
  rowFace,
  STRUCTURE_INDENT_PX,
  type StructureChip,
  type StructureFace,
  type StructureRowIcon,
  type StructureRowKind,
} from './rowFace.ts';

export {
  firstSharedClass,
  rowFace,
  STRUCTURE_CHIP_MAX,
  STRUCTURE_INDENT_PX,
} from './rowFace.ts';
export type {
  StructureChip,
  StructureChipTone,
  StructureFace,
  StructureRowIcon,
  StructureRowKind,
} from './rowFace.ts';

export type StructurePseudo = 'before' | 'after';

export type StructureRow = {
  key: string;
  nodeId: string;
  parentKey: string | null;
  dropParentId: string | null;
  dropIndex: number;
  trailingDropIndex: number;
  depth: number;
  ariaLevel: number;
  indentPx: number;
  isRoot: boolean;
  kind: StructureRowKind;
  icon: StructureRowIcon;
  chip: StructureChip | null;
  label: string;
  labelItalic: boolean;
  hint: string | null;
  island: string | null;
  expandable: boolean;
  hasKids: boolean;
  collapsed: boolean;
  pseudo: StructurePseudo | null;
  slot: string | null;
  siteHidden: boolean;
  canvasHidden: boolean;
  hasClassRules: boolean;
};

export type StructureRowsInput = {
  nodes: readonly Node[];
  slotData?: ReadonlyMap<string, readonly string[]> | undefined;
  classesWithRules?: ReadonlySet<string> | undefined;
  siteHidden: ReadonlySet<string>;
  canvasHidden: ReadonlySet<string>;
  collapsed?: ReadonlyMap<string, boolean> | undefined;
  beforeIds?: ReadonlySet<string> | null | undefined;
  afterIds?: ReadonlySet<string> | null | undefined;
  liveClassesById?: ReadonlyMap<string, string[]> | null | undefined;
  liveTagsById?: ReadonlyMap<string, string> | null | undefined;
  currentLayoutName?: string | null | undefined;
};

const EMPTY_SLOTS: ReadonlyMap<string, readonly string[]> = new Map();
const EMPTY_CLASSES: ReadonlySet<string> = new Set();

export function slotDataFromInsertables(
  nodes: readonly Node[],
  insertables: ReadonlyArray<{ name?: string; slots?: readonly string[] }>,
): Map<string, readonly string[]> {
  const byName = new Map<string, readonly string[]>();
  for (const item of insertables) {
    if (item.name && item.slots?.length) byName.set(item.name, item.slots);
  }
  const out = new Map<string, readonly string[]>();
  const walk = (list: readonly Node[]) => {
    for (const node of list) {
      if (node.kind === 'component') {
        const named = nameOf(node);
        const slots = named ? byName.get(named) : undefined;
        if (slots?.length) out.set(node.id, slots);
      }
      if (isParent(node) && Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

function groupsFor(kids: Node[], declared: readonly string[] | undefined): SlotGroup[] {
  const fromModel = slotGroupsOf(kids);
  if (!declared?.length) return fromModel;
  const bySlot = new Map<string | null, Node[]>();
  for (const group of fromModel) bySlot.set(group.slot, group.nodes);
  const seen = new Set<string | null>();
  const out: SlotGroup[] = [];
  for (const name of declared) {
    seen.add(name);
    out.push({ slot: name, nodes: bySlot.get(name) ?? [] });
  }
  for (const group of fromModel) {
    if (seen.has(group.slot)) continue;
    out.push(group);
  }
  return out;
}

const ANNOTATABLE = new Set(['element', 'component']);

function nodeHasClassRules(node: Node, classesWithRules: ReadonlySet<string>): boolean {
  const shared = firstSharedClass(node, undefined);
  if (shared && classesWithRules.has(shared)) return true;
  if (!('props' in node) || !node.props) return false;
  return [...namesIn(node.props['class']), ...namesIn(node.props['class:list'])].some((name) =>
    classesWithRules.has(name),
  );
}

function foldedNotes(nodes: readonly Node[]): {
  noteFor: Map<number, CommentNode>;
  folded: Set<number>;
} {
  const noteFor = new Map<number, CommentNode>();
  const folded = new Set<number>();
  nodes.forEach((node, index) => {
    if (node.kind !== 'comment') return;
    const next = nodes[index + 1];
    if (next && ANNOTATABLE.has(next.kind)) {
      noteFor.set(index + 1, node);
      folded.add(index);
    }
  });
  return { noteFor, folded };
}

function defaultCollapsed(node: Node, isRoot: boolean): boolean {
  if (isRoot) return false;
  return rowChildren(node).length > 0;
}

function isCollapsed(
  node: Node,
  isRoot: boolean,
  collapsed: ReadonlyMap<string, boolean> | undefined,
): boolean {
  if (isRoot) return false;
  if (collapsed?.has(node.id)) return collapsed.get(node.id) === true;
  return defaultCollapsed(node, isRoot);
}

function childStops(
  node: Node,
  beforeIds: ReadonlySet<string> | null | undefined,
  afterIds: ReadonlySet<string> | null | undefined,
): { kids: Node[]; showModel: boolean; hasBefore: boolean; hasAfter: boolean } {
  const kids = rowChildren(node);
  const showModel = kids.length > 0 && !hidesChildRows(node, kids);
  return {
    kids,
    showModel,
    hasBefore: !!beforeIds?.has(node.id),
    hasAfter: !!afterIds?.has(node.id),
  };
}

export function structureRows(input: StructureRowsInput): StructureRow[] {
  const rows: StructureRow[] = [];
  const slotData = input.slotData ?? EMPTY_SLOTS;
  const classesWithRules = input.classesWithRules ?? EMPTY_CLASSES;
  const walk = (
    nodes: readonly Node[],
    parentKey: string | null,
    dropParentId: string | null,
    depth: number,
  ) => {
    const { noteFor, folded } = foldedNotes(nodes);
    const visible = nodes
      .map((node, index) => ({ node, index }))
      .filter((entry) => !folded.has(entry.index));
    const trailingDropIndex = nodes.length;
    visible.forEach(({ node, index }) => {
      const isRoot = parentKey === null;
      const note = noteFor.get(index) ?? null;
      const dropIndex = noteFor.has(index) ? index - 1 : index;
      const live = input.liveClassesById?.get(node.id);
      const liveTag = input.liveTagsById?.get(node.id);
      const face = rowFace(node, note, live, liveTag, input.currentLayoutName);
      const { kids, showModel, hasBefore, hasAfter } = childStops(
        node,
        input.beforeIds,
        input.afterIds,
      );
      const showChildren = showModel || hasBefore || hasAfter;
      const collapsed = isCollapsed(node, isRoot, input.collapsed);
      const expandable = !isRoot && showChildren;
      const key = node.id;
      const row: StructureRow = {
        key,
        nodeId: node.id,
        parentKey,
        dropParentId,
        dropIndex,
        trailingDropIndex,
        depth,
        ariaLevel: depth + 1,
        indentPx: isRoot ? 0 : depth * STRUCTURE_INDENT_PX,
        isRoot,
        kind: face.kind,
        icon: face.icon,
        chip: face.chip,
        label: face.label,
        labelItalic: face.labelItalic,
        hint: face.hint,
        island: face.island ?? clientDirectiveOf(node),
        expandable,
        hasKids: showChildren,
        collapsed,
        pseudo: null,
        slot: null,
        siteHidden: input.siteHidden.has(node.id),
        canvasHidden: input.canvasHidden.has(node.id),
        hasClassRules: nodeHasClassRules(node, classesWithRules),
      };
      rows.push(row);
      if (!showChildren || collapsed) return;
      const host = rowHost(node) ?? node;
      const childDepth = depth + 1;
      if (hasBefore) {
        rows.push({
          key: `${node.id}::before`,
          nodeId: node.id,
          parentKey: key,
          dropParentId: host.id,
          dropIndex: 0,
          trailingDropIndex,
          depth: childDepth,
          ariaLevel: childDepth + 1,
          indentPx: childDepth * STRUCTURE_INDENT_PX,
          isRoot: false,
          kind: 'pseudo',
          icon: 'code',
          chip: null,
          label: '::before',
          labelItalic: false,
          hint: null,
          island: null,
          expandable: false,
          hasKids: false,
          collapsed: false,
          pseudo: 'before',
          slot: null,
          siteHidden: false,
          canvasHidden: false,
          hasClassRules: false,
        });
      }
      if (showModel) {
        const declared = slotData.get(node.id);
        const grouped =
          node.kind === 'component' &&
          !node.dynamicTag &&
          (hasNamedSlotChildren(kids) || (declared?.length ?? 0) >= 2);
        if (grouped) {
          for (const group of groupsFor(kids, declared)) {
            if (group.slot !== null) {
              rows.push({
                key: `${node.id}::slot::${group.slot}`,
                nodeId: node.id,
                parentKey: key,
                dropParentId: host.id,
                dropIndex: 0,
                trailingDropIndex,
                depth: childDepth,
                ariaLevel: childDepth + 1,
                indentPx: childDepth * STRUCTURE_INDENT_PX,
                isRoot: false,
                kind: 'slot-divider',
                icon: 'none',
                chip: null,
                label: group.slot,
                labelItalic: false,
                hint: null,
                island: null,
                expandable: false,
                hasKids: false,
                collapsed: false,
                pseudo: null,
                slot: group.slot,
                siteHidden: false,
                canvasHidden: false,
                hasClassRules: false,
              });
            }
            walk(group.nodes, key, host.id, childDepth);
          }
        } else {
          walk(kids, key, host.id, childDepth);
        }
      }
      if (hasAfter) {
        rows.push({
          key: `${node.id}::after`,
          nodeId: node.id,
          parentKey: key,
          dropParentId: host.id,
          dropIndex: kids.length,
          trailingDropIndex,
          depth: childDepth,
          ariaLevel: childDepth + 1,
          indentPx: childDepth * STRUCTURE_INDENT_PX,
          isRoot: false,
          kind: 'pseudo',
          icon: 'code',
          chip: null,
          label: '::after',
          labelItalic: false,
          hint: null,
          island: null,
          expandable: false,
          hasKids: false,
          collapsed: false,
          pseudo: 'after',
          slot: null,
          siteHidden: false,
          canvasHidden: false,
          hasClassRules: false,
        });
      }
    });
  };
  walk(input.nodes, null, null, 0);
  return rows;
}

export function findNodeIn(nodes: readonly Node[], id: string): Node | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (isParent(node) && Array.isArray(node.children)) {
      const found = findNodeIn(node.children, id);
      if (found) return found;
    }
  }
  return null;
}
