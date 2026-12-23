import { hidesChildRows } from '../../../engine/drag/treeSelection.ts';
import {
  childSlotKey,
  clientDirectiveOf,
  slotGroupsOf,
  type SlotGroup,
} from '../../../engine/page/astroMeta.ts';
import {
  hasProps,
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

export type StructureBox = 'layout' | 'component' | 'slot' | 'undeclared';

export const STRUCTURE_ROW_MIN_PX = 180;
export const STRUCTURE_SLOT_MIN_PX = 240;
export const STRUCTURE_HOST_MIN_PX = 260;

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
  box: StructureBox | null;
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

function lanesFor(kids: Node[], declared: readonly string[]): { slots: SlotGroup[]; undeclared: Node[] } {
  const fromModel = slotGroupsOf(kids);
  const bySlot = new Map<string | null, Node[]>();
  for (const group of fromModel) bySlot.set(group.slot, group.nodes);
  const declaredSet = new Set(declared);
  const slots: SlotGroup[] = declared.map((name) => ({
    slot: name,
    nodes:
      name === 'default'
        ? [...(bySlot.get(null) ?? []), ...(bySlot.get('default') ?? [])]
        : (bySlot.get(name) ?? []),
  }));
  const undeclared: Node[] = [];
  for (const group of fromModel) {
    const key = group.slot ?? 'default';
    if (!declaredSet.has(key)) undeclared.push(...group.nodes);
  }
  return { slots, undeclared };
}

function slotRange(kids: Node[], slot: string): { dropIndex: number; trailingDropIndex: number } {
  let first = -1;
  let last = -1;
  kids.forEach((kid, i) => {
    if (childSlotKey(kid) !== slot) return;
    if (first === -1) first = i;
    last = i;
  });
  if (first === -1) return { dropIndex: kids.length, trailingDropIndex: kids.length };
  return { dropIndex: first, trailingDropIndex: last + 1 };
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

function laneHint(count: number): string | null {
  if (count === 0) return 'Empty, drop here';
  return String(count);
}

export function siteHiddenIdsOf(nodes: readonly Node[]): Set<string> {
  const ids = new Set<string>();
  const walk = (list: readonly Node[]) => {
    for (const node of list) {
      if (hasProps(node) && node.props?.['hidden']?.type === 'bare') ids.add(node.id);
      if (isParent(node) && Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(nodes);
  return ids;
}

export function structureRows(input: StructureRowsInput): StructureRow[] {
  const rows: StructureRow[] = [];
  const slotData = input.slotData ?? EMPTY_SLOTS;
  const classesWithRules = input.classesWithRules ?? EMPTY_CLASSES;
  const walk = (
    nodes: readonly Node[],
    parentKey: string | null,
    dropParentId: string | null,
    indentDepth: number,
    ariaDepth: number,
    belongingSlot: string | null,
    sourceList?: readonly Node[],
  ) => {
    const { noteFor, folded } = foldedNotes(nodes);
    const visible = nodes
      .map((node, index) => ({ node, index }))
      .filter((entry) => !folded.has(entry.index));
    const indexList = sourceList ?? nodes;
    const trailingDropIndex = belongingSlot
      ? slotRange([...indexList], belongingSlot).trailingDropIndex
      : indexList.length;
    visible.forEach(({ node, index }) => {
      const isRoot = parentKey === null;
      const note = noteFor.get(index) ?? null;
      const at = sourceList ? sourceList.indexOf(node) : index;
      const dropIndex = noteFor.has(index) ? Math.max(0, at - 1) : at;
      const live = input.liveClassesById?.get(node.id);
      const liveTag = input.liveTagsById?.get(node.id);
      const face = rowFace(node, note, live, liveTag, input.currentLayoutName);
      const { kids, showModel, hasBefore, hasAfter } = childStops(
        node,
        input.beforeIds,
        input.afterIds,
      );
      const declared = slotData.get(node.id);
      const isLayout = node.id === 'layout';
      const showLanes =
        node.kind === 'component' &&
        !node.dynamicTag &&
        (declared?.length ?? 0) >= 2;
      const box: StructureBox | null = isLayout ? 'layout' : showLanes ? 'component' : null;
      const showChildren = showModel || hasBefore || hasAfter || showLanes;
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
        depth: indentDepth,
        ariaLevel: ariaDepth + 1,
        indentPx: isRoot ? 0 : indentDepth * STRUCTURE_INDENT_PX,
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
        slot: belongingSlot,
        box,
        siteHidden: input.siteHidden.has(node.id),
        canvasHidden: input.canvasHidden.has(node.id),
        hasClassRules: nodeHasClassRules(node, classesWithRules),
      };
      rows.push(row);
      if (!showChildren || collapsed) return;
      const host = rowHost(node) ?? node;
      const childIndent = box ? 0 : indentDepth + 1;
      const childAria = ariaDepth + 1;
      if (hasBefore) {
        rows.push({
          key: `${node.id}::before`,
          nodeId: node.id,
          parentKey: key,
          dropParentId: host.id,
          dropIndex: 0,
          trailingDropIndex,
          depth: childIndent,
          ariaLevel: childAria + 1,
          indentPx: childIndent * STRUCTURE_INDENT_PX,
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
          slot: belongingSlot,
          box: null,
          siteHidden: false,
          canvasHidden: false,
          hasClassRules: false,
        });
      }
      if (showLanes && declared) {
        const { slots, undeclared } = lanesFor(kids, declared);
        for (const group of slots) {
          const name = group.slot ?? 'default';
          const range = slotRange(kids, name);
          const slotKey = `${node.id}::slot::${name}`;
          rows.push({
            key: slotKey,
            nodeId: node.id,
            parentKey: key,
            dropParentId: host.id,
            dropIndex: range.dropIndex,
            trailingDropIndex: range.trailingDropIndex,
            depth: childIndent,
            ariaLevel: childAria + 1,
            indentPx: 0,
            isRoot: false,
            kind: 'slot',
            icon: 'none',
            chip: null,
            label: `Slot / ${name}`,
            labelItalic: false,
            hint: laneHint(group.nodes.length),
            island: null,
            expandable: false,
            hasKids: group.nodes.length > 0,
            collapsed: false,
            pseudo: null,
            slot: name,
            box: 'slot',
            siteHidden: false,
            canvasHidden: false,
            hasClassRules: false,
          });
          walk(group.nodes, slotKey, host.id, 0, childAria + 1, name, kids);
        }
        if (undeclared.length > 0) {
          const undeclaredKey = `${node.id}::slot::undeclared`;
          rows.push({
            key: undeclaredKey,
            nodeId: node.id,
            parentKey: key,
            dropParentId: host.id,
            dropIndex: kids.length,
            trailingDropIndex: kids.length,
            depth: childIndent,
            ariaLevel: childAria + 1,
            indentPx: 0,
            isRoot: false,
            kind: 'undeclared',
            icon: 'none',
            chip: null,
            label: 'not in layout',
            labelItalic: true,
            hint: String(undeclared.length),
            island: null,
            expandable: false,
            hasKids: true,
            collapsed: false,
            pseudo: null,
            slot: null,
            box: 'undeclared',
            siteHidden: false,
            canvasHidden: false,
            hasClassRules: false,
          });
          walk(undeclared, undeclaredKey, host.id, 0, childAria + 1, null, kids);
        }
      } else if (showModel) {
        walk(kids, key, host.id, childIndent, childAria, belongingSlot);
      }
      if (hasAfter) {
        rows.push({
          key: `${node.id}::after`,
          nodeId: node.id,
          parentKey: key,
          dropParentId: host.id,
          dropIndex: kids.length,
          trailingDropIndex,
          depth: childIndent,
          ariaLevel: childAria + 1,
          indentPx: childIndent * STRUCTURE_INDENT_PX,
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
          slot: belongingSlot,
          box: null,
          siteHidden: false,
          canvasHidden: false,
          hasClassRules: false,
        });
      }
    });
  };
  walk(input.nodes, null, null, 0, 0, null);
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
