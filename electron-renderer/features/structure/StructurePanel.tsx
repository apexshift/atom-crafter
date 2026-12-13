import { DND } from '../../../shared/canvasProtocol.ts';
import React, { useRef, useState } from 'react';
import { nextFrame, useBeforePaint, useDomListener, useExternalSync } from '../../framework/index.ts';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import { canContainTag } from '../../../engine/schema/elementSchemas.js';
import { frontmatterImportCount } from '../../../engine/astro/print.ts';
import { isDataBound } from '../../app/structureDataBound.ts';
import { setDrag, clearDrag, getDrag } from '../../client/drag/dragState.js';
import { elementLabel, renderedClassLabel } from '../../app/structureClassLabels.ts';
import { hidesChildRows, noteText } from '../../../engine/drag/treeSelection.js';
import type { PseudoElementScope } from '../../client/selection/useSelectionStore.ts';
import { thenBranch, rowChildren, rowHost } from './branches.js';
import { isInTextField } from '../../app/shortcutHost.ts';
import ShortcutTooltip from '../../primitives/shortcuts/ShortcutTooltip.tsx';
import Tooltip from '../../primitives/ui/Tooltip.tsx';
import {
  LayoutIcon,
  ElementComponentIcon,
  astroAssetIcon,
  TextIcon,
  CommentIcon,
  CodeIcon,
  ChevronRightIcon,
  HideIcon,
  PointerEventsNoneIcon,
  ChevronDownIcon,
  DragIcon,
  FileIcon,
  RepeatIcon,
  BranchIcon,
  CornerIcon,
  ExpandVerticalIcon,
  CollapseVerticalIcon,
  elementIcon,
  CustomIcon,
  UnlinkIcon,
} from '../../primitives/icons/index.ts';
import type { EditorPageState } from '../../../engine/page/pageModel.ts';
import type { MoveTarget, Node } from '../../../engine/page/pageModel.js';
import { clientDirectiveOf, slotGroupsOf, hasNamedSlotChildren } from '../../../engine/page/astroMeta.ts';
import { hasProps, isParent, nameOf, propsOf, type CommentNode } from '../../../engine/page/node.js';
import { openTagPicker, clearDropFeedback, defaultName, setDropParent, setZone, startRename, toast, useRowPrototype, zoneFromPointer } from './prototype/structureRowPrototype.ts';
import { ElementMenu, SearchBar, TagPicker, relatedTags, type MenuItem } from './prototype/StructureMenusPrototype.tsx';
import { isElementClass } from '../../../shared/elementClass.ts';
import { AddAfterPill, LeadingGutter, PrototypeSwitcher, RenameField, TrailingActions, type RowActionHandlers } from './prototype/StructureRowPrototype.tsx';

/** Gap highlight vs drop-into-row highlight while dragging. */
type DropTarget =
  | { parentId: string | null; index: number; intoId?: undefined }
  | { intoId: string; parentId?: undefined; index?: undefined };

type CtxMenuPos = { x: number; y: number; nodeId: string };

/** Minimal page identity the structure reads for injected routes. */
type CurrentPageInfo = {
  kind?: string;
  route?: string;
  from?: string;
  path?: string;
};

type CtxAction = 'copy' | 'paste' | 'duplicate' | 'convert' | 'unlink' | 'hide' | 'delete';

interface StructurePanelProps {
  'data-tour'?: string;
  pageState: EditorPageState;
  currentPage?: CurrentPageInfo | null;
  /** Passed by App; unused in this panel (layouts live in LayoutsPanel). */
  layouts?: unknown;
  currentLayoutName?: string | null;
  selectedId?: string | null;
  selectedIds?: readonly string[];
  emptyNodeIds?: ReadonlySet<string> | null;
  hiddenNodeIds?: ReadonlySet<string> | null;
  inertNodeIds?: ReadonlySet<string> | null;
  /** Page nodes whose rendered element generates a ::before box. Null: no report yet. */
  beforeIds?: ReadonlySet<string> | null;
  /** Page nodes whose rendered element generates a ::after box. Null: no report yet. */
  afterIds?: ReadonlySet<string> | null;
  /** Which generated box of the selected page node is open. Null is the element. */
  pseudoScope?: PseudoElementScope;
  liveClassesById?: ReadonlyMap<string, string[]> | null;
  revealTick?: number;
  onSelect: (id: string, pseudo?: PseudoElementScope, shiftKey?: boolean) => void;
  onHoverNode?: (id: string | null) => void;
  onOpenComponent?: (name: string, id: string) => void;
  onChangeLayout?: (layout: unknown) => void;
  onDropComponent: (compName: string, target: MoveTarget) => void;
  onMoveNode: (nodeId: string, target: MoveTarget) => void;
  onRemoveNode: (nodeId: string) => void;
  onSetHidden?: (nodeId: string, hidden: boolean) => void;
  onCopyNode: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  onConvertNode: (nodeId: string) => void;
  canConvertNode?: (nodeId: string) => boolean;
  onUnlinkNode: (nodeId: string) => void;
  canUnlinkNode?: (nodeId: string) => boolean;
  onPasteNode: () => void;
  hasClipboard?: () => boolean;
  onRawChange: (source: string) => void;
  onSetLabel?: (text: string) => void;
  onChangeTag?: (tag: string) => Promise<boolean>;
  tagNames?: readonly string[];
  slotsOf?: (node: Node) => readonly string[] | null;
  onSetSlot?: (nodeId: string, slot: string) => void;
}

/** Shared tree-row callbacks and drag state threaded through NodeList/TreeNode/Gap. */
interface TreeCtx {
  selectedId?: string | null;
  selectedIds?: readonly string[];
  emptyNodeIds?: ReadonlySet<string> | null;
  hiddenNodeIds?: ReadonlySet<string> | null;
  inertNodeIds?: ReadonlySet<string> | null;
  beforeIds?: ReadonlySet<string> | null;
  afterIds?: ReadonlySet<string> | null;
  pseudoScope?: PseudoElementScope;
  liveClassesById?: ReadonlyMap<string, string[]> | null;
  currentLayoutName?: string | null;
  onChangeLayout?: (layout: unknown) => void;
  onHoverNode?: (id: string | null) => void;
  onOpenComponent?: (name: string, id: string) => void;
  onUnlinkNode?: (nodeId: string) => void;
  canUnlinkNode?: (nodeId: string) => boolean;
  isCollapsed: (node: Node) => boolean;
  dropTarget: DropTarget | null;
  setDropTarget: React.Dispatch<React.SetStateAction<DropTarget | null>>;
  isDndPayload: (e: React.DragEvent) => boolean;
  performDrop: (e: React.DragEvent, target: MoveTarget, slot?: string) => void;
  nodeById: (id: string) => Node | null;
  onSelect: (id: string, pseudo?: PseudoElementScope, shiftKey?: boolean) => void;
  onRemoveNode?: (nodeId: string) => void;
  onDuplicateNode?: (nodeId: string) => void;
  onSetHidden?: (nodeId: string, hidden: boolean) => void;
  branchOf?: (node: Node) => Node[];
  onSetLabel?: (text: string) => void;
  onChangeTag?: (tag: string) => Promise<boolean>;
  tagNames?: readonly string[];
  slotsOf?: (node: Node) => readonly string[] | null;
  onSetSlot?: (nodeId: string, slot: string) => void;
  visibleIds?: ReadonlySet<string> | null;
  matchIds?: ReadonlySet<string> | null;
  setBranchCollapsed?: (node: Node, collapsed: boolean) => void;
  toggleCollapse: (node: Node) => void;
  openContextMenu: (x: number, y: number, nodeId: string) => void;
}

// The page structure tree: layout wrapper + nested nodes (components,
// elements, text, comments). Supports:
//  - dropping palette items (atom/component) on gaps (sibling insert) or
//    directly on a node row (append as child)
//  - reordering/reparenting existing nodes (atom/node) the same way
//  - collapse/expand for nodes with children
export default function StructurePanel({
  'data-tour': dataTour,
  pageState,
  currentPage,
  layouts: _layouts,
  currentLayoutName,
  selectedId,
  selectedIds,
  emptyNodeIds,
  hiddenNodeIds,
  inertNodeIds,
  beforeIds,
  afterIds,
  pseudoScope = null,
  liveClassesById,
  revealTick,
  onSelect,
  onHoverNode,
  onOpenComponent,
  onChangeLayout,
  onDropComponent,
  onMoveNode,
  onRemoveNode,
  onSetHidden,
  onCopyNode,
  onDuplicateNode,
  onConvertNode,
  canConvertNode,
  onUnlinkNode,
  canUnlinkNode,
  onPasteNode,
  hasClipboard,
  onRawChange,
  onSetLabel,
  onChangeTag,
  tagNames,
  slotsOf,
  onSetSlot,
}: StructurePanelProps) {
  // dropTarget: {parentId, index} for gaps, {intoId} for node rows
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const proto = useRowPrototype();
  // Manual expand/collapse overrides by node id; nodes not in the map use
  // their default (text-only children start collapsed).
  const [toggled, setToggled] = useState(() => new Map<string, boolean>());
  const [ctxMenu, setCtxMenu] = useState<CtxMenuPos | null>(null); // {x, y, nodeId}
  // Expand-all / collapse-all toggle in the header.
  const [allExpanded, setAllExpanded] = useState(false);

  // Arrow-key navigation from the selected node: ←/→ between siblings,
  // ↑ to the parent, ↓ to the first child (expanding a collapsed node so
  // the child is visible).
  // widget-local: arrow keys walk the structure tree, a convention of the tree and not a command.
  useDomListener(() => window, 'keydown', (e) => {
    if (!(e instanceof KeyboardEvent)) return;
    if (!pageState?.editable || !pageState.model || !selectedId) return;
    const nodes = pageState.model.nodes;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    if (isInTextField(e.target)) return;
    const found = findWithParent(nodes, selectedId, null);
    if (!found) return;
    e.preventDefault();
    const { node, parent } = found;
    const go = (stop: LayerStop | null) => {
      if (stop) onSelect(stop.id, stop.pseudo);
    };
    if (pseudoScope) {
      const stops = childStops(node, beforeIds, afterIds);
      const at = stops.findIndex((s) => s.pseudo === pseudoScope);
      if (e.key === 'ArrowUp') go({ id: node.id, pseudo: null });
      else if (e.key === 'ArrowLeft') go(stops[at - 1] ?? null);
      else if (e.key === 'ArrowRight') go(stops[at + 1] ?? null);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const list = parent
        ? childStops(parent, beforeIds, afterIds)
        : nodes.map((n) => ({ id: n.id, pseudo: null as PseudoElementScope }));
      const at = list.findIndex((s) => s.id === node.id && s.pseudo == null);
      go(e.key === 'ArrowLeft' ? list[at - 1] ?? null : list[at + 1] ?? null);
      return;
    }
    if (e.key === 'ArrowUp') {
      if (parent) go({ id: parent.id, pseudo: null });
      return;
    }
    const stops = childStops(node, beforeIds, afterIds);
    if (e.key === 'ArrowDown' && stops.length > 0) {
      const collapsed = toggled.has(node.id) ? toggled.get(node.id) === true : defaultCollapsed(node);
      if (collapsed) setToggled((prev) => new Map(prev).set(node.id, false));
      go(stops[0] ?? null);
    }
  });

  // The row is gone when the preview stops generating that box. The page node stays.
  const boxedLayer = useRef<string | null>(null);
  useExternalSync(() => {
    if (!selectedId || !pseudoScope) {
      boxedLayer.current = null;
      return;
    }
    const ids = pseudoScope === 'before' ? beforeIds : afterIds;
    if (!ids) return;
    const layer = `${selectedId}:${pseudoScope}`;
    if (ids.has(selectedId)) {
      boxedLayer.current = layer;
      return;
    }
    const lost = boxedLayer.current === layer;
    boxedLayer.current = null;
    if (lost) onSelect(selectedId, null);
  }, [selectedId, pseudoScope, beforeIds, afterIds, onSelect]);

  // Reveal the selection: with everything collapsed by default, selecting a
  // node from the canvas or breadcrumbs must expand its ancestors.
  const [revealed, setRevealed] = useState<{ pageState: typeof pageState; selectedId: typeof selectedId } | null>(null);
  if (revealed === null || revealed.pageState !== pageState || revealed.selectedId !== selectedId) {
    setRevealed({ pageState, selectedId });
    if (pageState?.editable && pageState.model && selectedId && selectedId !== 'frontmatter') {
      const nodes = pageState.model.nodes;
      setToggled((prev) => expandAncestors(prev, nodes, selectedId));
    }
  }

  const bodyRef = useRef<HTMLDivElement>(null);
  const lastReveal = useRef(revealTick);
  useExternalSync(() => {
    if (revealTick === lastReveal.current) return; // a plain selection change
    lastReveal.current = revealTick;
    if (!selectedId) return;
    return nextFrame(() => {
      const body = bodyRef.current;
      if (!body) return;
      const row = body.querySelector(`[data-node-id="${CSS.escape(selectedId)}"]`);
      if (!row) return;
      const b = body.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      if (r.top >= b.top && r.bottom <= b.bottom) return;
      body.scrollTop += r.top - b.top - (b.height - r.height) / 2;
    });
  }, [revealTick, selectedId]);

  const editableModel = pageState?.editable ? pageState.model ?? null : null;

  // Alternates between expanding and collapsing every node with children.
  const toggleAll = () => {
    if (!editableModel) return;
    const collapsed = allExpanded;
    const map = new Map<string, boolean>();
    const walk = (list: Node[]) =>
      list.forEach((n) => {
        if (rowChildren(n).length > 0 || beforeIds?.has(n.id) || afterIds?.has(n.id)) {
          map.set(n.id, collapsed);
          walk(rowChildren(n));
        }
      });
    walk(editableModel.nodes);
    setToggled(map);
    setAllExpanded(!allExpanded);
  };

  usePanelViewHead(
    pageState && !pageState.editable ? <h2>Code</h2> : <h2>Structure</h2>,
    editableModel ? (
      <Tooltip content={allExpanded ? 'Collapse all' : 'Expand all'} side="bottom" align="center">
        <button className="ghost" onClick={toggleAll}>
          {allExpanded ? <CollapseVerticalIcon size={14} /> : <ExpandVerticalIcon size={14} />}
        </button>
      </Tooltip>
    ) : undefined,
  );

  if (!pageState) {
    // A route with no file in this project: an integration injected it, and its
    // source lives in a dependency. It previews, and that is all — saying so
    // beats an empty panel that reads as something being broken.
    const injected = currentPage?.kind === 'route';
    return (
      <div className="props-empty" data-tour={dataTour}>
        {injected ? (
          <>
            <strong>{currentPage.route}</strong> comes from{' '}
            {currentPage.from ? <code>{currentPage.from}</code> : 'an integration'}, not from this
            project — it can be previewed here, but its markup lives in a dependency and isn't
            editable.
          </>
        ) : (
          'Select a page to edit.'
        )}
      </div>
    );
  }

  if (!pageState.editable) {
    return (
      <div className="code-editor" data-tour={dataTour}>
        <div className="code-note">
          {pageState.reason || 'This page cannot be edited visually.'} You can still edit
          the source here — the preview updates live.
        </div>
        <textarea
          spellCheck={false}
          value={pageState.source ?? ''}
          onChange={(e) => onRawChange(e.target.value)}
        />
      </div>
    );
  }

  const model = editableModel;
  if (!model) {
    return (
      <div className="props-empty">Select a page to edit.</div>
    );
  }
  const importCount = frontmatterImportCount(model);

  const clearDrop = () => {
    setDropTarget(null);
    clearDropFeedback();
  };

  const isDndPayload = (e: React.DragEvent) =>
    e.dataTransfer.types.includes(DND.component) || e.dataTransfer.types.includes(DND.node);

  const performDrop = (e: React.DragEvent, target: MoveTarget, slot?: string) => {
    e.preventDefault();
    e.stopPropagation();
    clearDrop();
    const compName = e.dataTransfer.getData(DND.component);
    const nodeId = e.dataTransfer.getData(DND.node);
    if (compName) onDropComponent(compName, target);
    else if (nodeId) {
      onMoveNode(nodeId, target);
      if (slot !== undefined && onSetSlot) onSetSlot(nodeId, slot);
    }
  };

  const isCollapsed = (node: Node) =>
    toggled.has(node.id) ? toggled.get(node.id) === true : defaultCollapsed(node);

  const toggleCollapse = (node: Node) =>
    setToggled((prev) => new Map(prev).set(node.id, !isCollapsed(node)));

  const branchOf = (node: Node): Node[] => {
    const out: Node[] = [];
    const walk = (n: Node) => {
      const kids = rowChildren(n);
      if (!kids.length || hidesChildRows(n, kids)) return;
      out.push(n);
      kids.forEach(walk);
    };
    walk(node);
    return out;
  };

  const search = (() => {
    const q = proto.variant === 'E' ? proto.search.trim().toLowerCase() : '';
    const f = proto.variant === 'E' ? proto.filter : 'all';
    if (!q && f === 'all') return { visible: null, matches: null };
    const visible = new Set<string>();
    const matches = new Set<string>();
    const walk = (list: Node[], ancestors: string[], noteText_: string | null) => {
      list.forEach((n, i) => {
        if (n.kind === 'comment') return;
        const prev = list[i - 1];
        const note = prev?.kind === 'comment' ? noteText(prev.value).toLowerCase() : '';
        const d = defaultName(n);
        const raw = hasProps(n) ? n.props?.['class'] : undefined;
        const classes = raw?.type === 'string' ? raw.value.toLowerCase() : '';
        const hay = `${note} ${d.tag.toLowerCase()} ${classes}`;
        const passes =
          f === 'all' ||
          (f === 'elements' && n.kind === 'element') ||
          (f === 'components' && n.kind === 'component') ||
          (f === 'text' && n.kind === 'text') ||
          (f === 'hidden' && bareHidden(n)) ||
          (f === 'labelled' && !!note);
        if (passes && (!q || hay.includes(q))) {
          matches.add(n.id);
          visible.add(n.id);
          ancestors.forEach((a) => visible.add(a));
        }
        const kids = rowChildren(n);
        if (kids.length) walk(kids, [...ancestors, n.id], noteText_);
      });
    };
    walk(model.nodes, [], null);
    return { visible, matches };
  })();

  const menuFor = (nodeId: string): { title: string; items: MenuItem[] } => {
    const found = findWithParent(model.nodes, nodeId, null);
    const node = found?.node ?? null;
    if (!found || !node) return { title: '', items: [] };
    const { parent, siblings, index } = found;
    const parentId = parent ? parent.id : null;
    const isEl = node.kind === 'element';
    const isComp = node.kind === 'component' && !node.dynamicTag && !node.astroAsset;
    const d = defaultName(node);
    const prev = siblings[index - 1];
    const note = prev?.kind === 'comment' ? noteText(prev.value) : null;
    const rowSibs = siblings.map((n, i) => ({ n, i })).filter(({ n }) => n.kind !== 'comment');
    const at = rowSibs.findIndex(({ n }) => n.id === nodeId);
    const before = rowSibs[at - 1];
    const after = rowSibs[at + 1];
    const startOf = (i: number) => (siblings[i - 1]?.kind === 'comment' ? i - 1 : i);
    const prevHost = before && rowChildren(before.n) !== undefined && (before.n.kind === 'element' || before.n.kind === 'component') ? before.n : null;
    const grand = parent ? findWithParent(model.nodes, parent.id, null) : null;
    const hasKids = rowChildren(node).length > 0;
    const hasElementClass = (() => {
      const raw = hasProps(node) ? node.props?.['class'] : undefined;
      return raw?.type === 'string' && raw.value.split(/\s+/).some((c) => isElementClass(c));
    })();
    const branch = branchOf(node);
    const branchOpen = branch.length > 0 && branch.every((n) => !isCollapsed(n));
    const items: MenuItem[] = [
      {
        kind: 'move',
        ...(grand ? { left: () => onMoveNode(nodeId, { parentId: grand.parent ? grand.parent.id : null, index: grand.index + 1 }) } : {}),
        ...(prevHost ? { right: () => onMoveNode(nodeId, { parentId: prevHost.id, index: rowChildren(prevHost).length }) } : {}),
        ...(before ? { up: () => onMoveNode(nodeId, { parentId, index: startOf(before.i) }) } : {}),
        ...(after ? { down: () => onMoveNode(nodeId, { parentId, index: after.i + 1 }) } : {}),
      },
      { kind: 'divider' },
    ];
    if (isEl || isComp) items.push({ kind: 'item', label: note ? 'Rename label…' : 'Add label…', run: () => { onSelect(nodeId); startRename(nodeId); } });
    if (isEl) items.push({ kind: 'item', label: 'Change tag…', disabled: relatedTags(d.tag).length === 0, run: () => { onSelect(nodeId); openTagPicker(nodeId); } });
    if (isEl && hasElementClass) items.push({ kind: 'item', label: 'Move styles to a class…', run: () => toast('Move to a class: picks or names a shared class, moves this element\'s rules into it') });
    items.push(
      { kind: 'divider' },
      { kind: 'item', label: 'Copy', shortcut: '⌘C', run: () => onCopyNode(nodeId) },
      { kind: 'item', label: 'Paste', shortcut: '⌘V', disabled: !(hasClipboard && hasClipboard()), run: () => onPasteNode() },
      { kind: 'item', label: 'Duplicate', shortcut: '⌘D', run: () => onDuplicateNode(nodeId) },
      { kind: 'item', label: 'Delete', shortcut: '⌫', danger: true, run: () => onRemoveNode(nodeId) },
    );
    if (isEl || isComp) {
      items.push({ kind: 'divider' }, { kind: 'item', label: bareHidden(node) ? 'Show element' : 'Hide element', run: () => onSetHidden?.(nodeId, !bareHidden(node)) });
    }
    if (isEl || isComp) {
      items.push({ kind: 'divider' });
      if (isEl) items.push({ kind: 'item', label: 'Add child (Div)', run: () => toast('Add child: inserts a div as the last child') });
      items.push({ kind: 'item', label: 'Insert after (Div)', run: () => toast('Insert after: inserts a div as the next sibling') });
      items.push({ kind: 'item', label: 'Wrap in Div', run: () => toast('Wrap: puts this element inside a new div') });
      if (isEl && hasKids) items.push({ kind: 'item', label: 'Unwrap', run: () => toast('Unwrap: replaces this element with its children') });
    }
    if (branch.length) items.push({ kind: 'divider' }, { kind: 'item', label: branchOpen ? 'Collapse everything inside' : 'Expand everything inside', run: () => setBranchCollapsed(node, branchOpen) });
    if (isComp) {
      items.push({ kind: 'divider' }, { kind: 'item', label: 'Open component', run: () => { const n = nameOf(node); if (n && onOpenComponent) onOpenComponent(n, nodeId); } });
      if (canUnlinkNode?.(nodeId)) items.push({ kind: 'item', label: 'Unlink component', shortcut: '⇧⌘U', run: () => onUnlinkNode(nodeId) });
    } else if (isEl && canConvertNode?.(nodeId)) {
      items.push({ kind: 'divider' }, { kind: 'item', label: 'Convert to component…', shortcut: '⇧⌘A', run: () => onConvertNode(nodeId) });
    }
    const title = `${((isComp ? nameOf(node) : d.tag) ?? "").toUpperCase()}${note ? ` · ${note}` : d.cls ? ` · .${d.cls}` : ''}`;
    return { title, items };
  };

  const setBranchCollapsed = (node: Node, collapsed: boolean) =>
    setToggled((prev) => {
      const next = new Map(prev);
      branchOf(node).forEach((n) => next.set(n.id, collapsed));
      return next;
    });

  return (
    <>
      <PrototypeSwitcher />
      <div className={`panel__body__view proto-variant-${proto.variant.toLowerCase()}-gaps`} role="tree" aria-label="Page structure" data-tour={dataTour} ref={bodyRef} onDragLeave={clearDrop}>
        {proto.variant === 'E' ? <SearchBar /> : null}
        <div
          className={`structure-node frontmatter-node ${rowInSelection('frontmatter', selectedIds, selectedId, pseudoScope) ? 'selected' : ''}`}
          role="treeitem"
          aria-selected={rowInSelection('frontmatter', selectedIds, selectedId, pseudoScope)}
          aria-level={1}
          style={{ paddingLeft: 6 }}
          onClick={(e) => onSelect('frontmatter', null, e.shiftKey)}
        >
          <span className="drag-handle" style={{ visibility: 'hidden' }} aria-hidden="true">
            <DragIcon size={11} />
          </span>
          <span className="icon" aria-hidden="true">
            <CodeIcon size={12} />
          </span>
          <span className="label">Frontmatter</span>
          <span className="prop-preview">
            {importCount} import{importCount === 1 ? '' : 's'}
          </span>
        </div>

        <NodeList
          nodes={model.nodes}
          parentId={null}
          depth={0}
          selectedId={selectedId}
          selectedIds={selectedIds}
          emptyNodeIds={emptyNodeIds}
          hiddenNodeIds={hiddenNodeIds}
          inertNodeIds={inertNodeIds}
          beforeIds={beforeIds}
          afterIds={afterIds}
          pseudoScope={pseudoScope}
          liveClassesById={liveClassesById}
          currentLayoutName={currentLayoutName}
          onChangeLayout={onChangeLayout}
          onHoverNode={onHoverNode}
          onOpenComponent={onOpenComponent}
          onUnlinkNode={onUnlinkNode}
          canUnlinkNode={canUnlinkNode}
          isCollapsed={isCollapsed}
          dropTarget={dropTarget}
          setDropTarget={setDropTarget}
          isDndPayload={isDndPayload}
          performDrop={performDrop}
          nodeById={(id) => findNodeIn(model.nodes, id)}
          onSelect={onSelect}
          onRemoveNode={onRemoveNode}
          onDuplicateNode={onDuplicateNode}
          onSetHidden={onSetHidden}
          branchOf={branchOf}
          setBranchCollapsed={setBranchCollapsed}
          onSetLabel={onSetLabel}
          onChangeTag={onChangeTag}
          tagNames={tagNames}
          slotsOf={proto.variant === 'E' ? slotsOf : undefined}
          visibleIds={search.visible}
          matchIds={search.matches}
          toggleCollapse={toggleCollapse}
          openContextMenu={(x: number, y: number, nodeId: string) => {
            onSelect(nodeId);
            setCtxMenu({ x, y, nodeId });
          }}
        />

        {model.nodes.length === 0 && (
          <div
            className={`drop-zone-empty ${dropTarget?.parentId === null && dropTarget?.index === 0 ? 'over' : ''}`}
            onDragOver={(e) => {
              if (isDndPayload(e)) {
                e.preventDefault();
                setDropTarget({ parentId: null, index: 0 });
              }
            }}
            onDrop={(e) => performDrop(e, { parentId: null, index: 0 })}
          >
            Drag components here
          </div>
        )}
      </div>

      {ctxMenu && proto.variant === 'E' && (() => {
        const m = menuFor(ctxMenu.nodeId);
        return <ElementMenu x={ctxMenu.x} y={ctxMenu.y} title={m.title} items={m.items} onClose={() => setCtxMenu(null)} />;
      })()}
      {ctxMenu && proto.variant !== 'E' && (
        <ContextMenu
          pos={ctxMenu}
          canPaste={hasClipboard ? hasClipboard() : false}
          canConvert={canConvertNode ? canConvertNode(ctxMenu.nodeId) : false}
          canUnlink={canUnlinkNode ? canUnlinkNode(ctxMenu.nodeId) : false}
          hideLabel={bareHidden(findNodeIn(model.nodes, ctxMenu.nodeId)) ? 'Show' : 'Hide'}
          onClose={() => setCtxMenu(null)}
          onAction={(action) => {
            setCtxMenu(null);
            if (action === 'copy') onCopyNode(ctxMenu.nodeId);
            else if (action === 'duplicate') onDuplicateNode(ctxMenu.nodeId);
            else if (action === 'convert') onConvertNode(ctxMenu.nodeId);
            else if (action === 'unlink') onUnlinkNode(ctxMenu.nodeId);
            else if (action === 'paste') onPasteNode();
            else if (action === 'hide') {
              onSetHidden?.(ctxMenu.nodeId, !bareHidden(findNodeIn(model.nodes, ctxMenu.nodeId)));
            }
            else if (action === 'delete') onRemoveNode(ctxMenu.nodeId);
          }}
        />
      )}
    </>
  );
}

interface ContextMenuProps {
  pos: CtxMenuPos;
  canPaste: boolean;
  canConvert: boolean;
  canUnlink: boolean;
  hideLabel: string;
  onClose: () => void;
  onAction: (action: CtxAction) => void;
}

// Right-click menu for structure nodes.
function ContextMenu({ pos, canPaste, canConvert, canUnlink, hideLabel, onClose, onAction }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useDomListener(() => document, 'mousedown', (e) => {
    if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) onClose();
  });
  // widget-local: Escape closes the node context menu.
  useDomListener(() => document, 'keydown', (e) => {
    if (e instanceof KeyboardEvent && e.key === 'Escape') onClose();
  });
  useDomListener(() => window, 'scroll', (e) => {
    if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
    onClose();
  }, { capture: true });
  useDomListener(() => window, 'resize', onClose);

  // Keep the menu on-screen. It sizes to its content, so it is measured after
  // it renders and pulled back inside the window if it would overflow.
  useBeforePaint(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(pos.x, window.innerWidth - width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(pos.y, window.innerHeight - height - 8))}px`;
  }, [pos.x, pos.y, canPaste, canConvert, canUnlink]);

  const Item = ({
    action,
    label,
    shortcut,
    disabled,
  }: {
    action: CtxAction;
    label: string;
    shortcut?: string;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      role="menuitem"
      className={`ctx-menu-item ${disabled ? 'disabled' : ''}`}
      disabled={disabled}
      aria-disabled={disabled}
      onClick={() => !disabled && onAction(action)}
    >
      <span>{label}</span>
      {shortcut && <span className="ctx-shortcut" aria-hidden="true">{shortcut}</span>}
    </button>
  );

  return (
    <div ref={ref} className="ctx-menu" role="menu" aria-label="Node actions" style={{ left: pos.x, top: pos.y }}>
      <Item action="copy" label="Copy" shortcut="⌘C" />
      <Item action="paste" label="Paste" shortcut="⌘V" disabled={!canPaste} />
      <Item action="duplicate" label="Duplicate" shortcut="⌘D" />
      <div className="ctx-divider" role="separator" />
      <Item action="convert" label="Convert to component…" shortcut="⇧⌘A" disabled={!canConvert} />
      <Item action="unlink" label="Unlink component" shortcut="⇧⌘U" disabled={!canUnlink} />
      <div className="ctx-divider" role="separator" />
      <Item action="hide" label={hideLabel} />
      <Item action="delete" label="Delete" shortcut="⌫" />
    </div>
  );
}

// Kinds a comment can be a note *for* — the ones that read as a thing on the
// page. A comment above another comment (or above text) keeps its own row.
const ANNOTATABLE = new Set(['element', 'component']);

interface NodeListProps extends TreeCtx {
  nodes: Node[];
  parentId: string | null;
  depth: number;
}

function NodeList({ nodes, parentId, depth, ...ctx }: NodeListProps) {
  // A comment directly above an element belongs to it: the element's row reads
  // "name / comment" and the comment gets no row of its own. Ten identical
  // <Section> rows are otherwise indistinguishable, and the note above each is
  // the only thing telling them apart.
  const noteFor = new Map<number, CommentNode>(); // index of the annotated node -> comment node
  const folded = new Set<number>(); // indices that render as part of the row below
  nodes.forEach((n, i) => {
    if (n.kind !== 'comment') return;
    const next = nodes[i + 1];
    if (next && ANNOTATABLE.has(next.kind)) {
      noteFor.set(i + 1, n);
      folded.add(i);
    }
  });

  return (
    <>
      {nodes.map((node, i) =>
        folded.has(i) ? null : (
          <React.Fragment key={node.id}>
            {/* Insert above the note, not between it and its element — the two
                read as one row, so a drop "above" has to clear both. */}
            <Gap
              parentId={parentId}
              index={noteFor.has(i) ? i - 1 : i}
              depth={depth}
              {...ctx}
            />
            <TreeNode
              node={node}
              note={noteFor.get(i) || null}
              parentId={parentId}
              index={i}
              depth={depth}
              {...ctx}
            />
          </React.Fragment>
        )
      )}
      {nodes.length > 0 && <Gap parentId={parentId} index={nodes.length} depth={depth} {...ctx} />}
    </>
  );
}

function bareHidden(node: Node | null): boolean {
  return !!node && hasProps(node) && node.props?.hidden?.type === 'bare';
}

function findNodeIn(nodes: Node[], id: string): Node | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (isParent(n) && Array.isArray(n.children)) {
      const found = findNodeIn(n.children, id);
      if (found) return found;
    }
  }
  return null;
}

// Whether the node currently being dragged may legally live inside `parent`
// (null = page root). Components are opaque — their rendered markup is
// unknown, so they're never blocked.
function acceptsDrag(parent: Node | null | undefined): boolean {
  const d = getDrag();
  if (!d || !d.tag || d.nodeKind !== 'element') return true;
  if (!parent || parent.kind !== 'element') return true;
  return canContainTag(parent.name, d.tag);
}

interface GapProps {
  parentId: string | null;
  index: number;
  depth: number;
  dropTarget: DropTarget | null;
  setDropTarget: React.Dispatch<React.SetStateAction<DropTarget | null>>;
  isDndPayload: (e: React.DragEvent) => boolean;
  performDrop: (e: React.DragEvent, target: MoveTarget) => void;
  nodeById: (id: string) => Node | null;
}

function Gap({ parentId, index, depth, dropTarget, setDropTarget, isDndPayload, performDrop, nodeById }: GapProps) {
  const active =
    dropTarget && dropTarget.parentId === parentId && dropTarget.index === index && !dropTarget.intoId;
  const ok = acceptsDrag(parentId ? nodeById(parentId) : null);
  const { variant } = useRowPrototype();
  return (
    <div
      className="nav-gap"
      style={{ marginLeft: depth * 16 }}
      onDragOver={(e) => {
        if (ok && isDndPayload(e)) {
          e.preventDefault();
          e.stopPropagation();
          setDropTarget({ parentId, index });
          if (variant === 'C') setDropParent(parentId);
        }
      }}
      onDrop={(e) => ok && performDrop(e, { parentId, index })}
    >
      {active && variant === 'B' ? <div className="proto-gap-ghost">Drop here</div> : active && <div className="drop-indicator" />}
    </div>
  );
}

interface LayerStop {
  id: string;
  pseudo: PseudoElementScope;
}

/** Rows under a node, in the order the tree draws them. */
function childStops(
  node: Node,
  beforeIds: ReadonlySet<string> | null | undefined,
  afterIds: ReadonlySet<string> | null | undefined,
): LayerStop[] {
  const kids = rowChildren(node);
  const showModel = kids.length > 0 && !hidesChildRows(node, kids);
  const stops: LayerStop[] = [];
  if (beforeIds?.has(node.id)) stops.push({ id: node.id, pseudo: 'before' });
  if (showModel) for (const kid of kids) stops.push({ id: kid.id, pseudo: null });
  if (afterIds?.has(node.id)) stops.push({ id: node.id, pseudo: 'after' });
  return stops;
}

function PseudoLayer({ nodeId, pseudo, depth, selected, onSelect, onHoverNode }: {
  nodeId: string;
  pseudo: 'before' | 'after';
  depth: number;
  selected: boolean;
  onSelect: (id: string, pseudo?: PseudoElementScope, shiftKey?: boolean) => void;
  onHoverNode?: (id: string | null) => void;
}) {
  const label = pseudo === 'before' ? '::before' : '::after';
  return (
    <div
      data-pseudo={pseudo}
      data-pseudo-for={nodeId}
      className={`structure-node${selected ? ' selected' : ''}`}
      role="treeitem"
      aria-selected={selected}
      aria-level={depth + 1}
      tabIndex={selected ? 0 : -1}
      draggable={false}
      style={{ paddingLeft: 6 + depth * 16 }}
      onDragOver={(e) => e.stopPropagation()}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(nodeId, pseudo, e.shiftKey);
      }}
      onMouseEnter={() => onHoverNode?.(nodeId)}
      onMouseLeave={() => onHoverNode?.(null)}
    >
      <span className="drag-handle" aria-hidden="true">
        <DragIcon size={11} />
      </span>
      <span className="icon" aria-hidden="true"><CodeIcon size={12} /></span>
      <span className="label">{label}</span>
    </div>
  );
}

interface TreeNodeProps extends TreeCtx {
  node: Node;
  note: CommentNode | null;
  parentId: string | null;
  index: number;
  depth: number;
}

function rowInSelection(
  id: string,
  selectedIds: readonly string[] | undefined,
  anchor: string | null | undefined,
  pseudoScope: PseudoElementScope | null | undefined,
): boolean {
  const ids = selectedIds ?? (anchor ? [anchor] : []);
  if (!ids.includes(id)) return false;
  return pseudoScope == null || id !== anchor;
}

function TreeNode({ node, note, parentId, index, depth, ...ctx }: TreeNodeProps) {
  const proto = useRowPrototype();
  const v = proto.variant;
  const zoned = v === 'A' || v === 'D' || v === 'E';
  const isE = v === 'E';
  const searching = !!ctx.visibleIds;
  const {
    selectedId,
    selectedIds,
    currentLayoutName,
    isCollapsed,
    dropTarget,
    setDropTarget,
    isDndPayload,
    performDrop,
    onSelect,
    onHoverNode,
    onOpenComponent,
    onUnlinkNode,
    canUnlinkNode,
    toggleCollapse,
    openContextMenu,
  } = ctx;

  const isLayoutNode = node.id === 'layout';
  const isSelected = rowInSelection(node.id, selectedIds, selectedId, ctx.pseudoScope);

  // Keep the selected row visible while navigating with the arrow keys.
  const rowRef = useRef<HTMLDivElement>(null);
  useExternalSync(() => {
    if (isSelected && node.id === selectedId) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isSelected, selectedId, node.id]);

  if (ctx.visibleIds && !ctx.visibleIds.has(node.id)) return null;

  // Reported by the page: this node's markers wrap nothing.
  const rendersNothing = !!ctx.emptyNodeIds?.has(node.id);
  // Also reported by the page, and different from the above: these DID render.
  // `display: none` is there and not drawn; `pointer-events: none` is drawn and
  // takes no clicks. Neither is readable from the source — the rule can come
  // from any stylesheet — so the row says it.
  const hidden = !!ctx.hiddenNodeIds?.has(node.id);
  const inert = !!ctx.inertNodeIds?.has(node.id);
  // An `if` shows what is inside its then directly — see branches.js. `host` is
  // the node those children really belong to, which is what a drop has to name.
  const kids = rowChildren(node);
  const host = rowHost(node) ?? node;
  const isSlotHost = isE && node.id !== 'layout' && node.kind === 'component' && (ctx.slotsOf?.(host)?.length ?? 0) >= 2;
  const hasChildren = kids.length > 0;
  // Pure text (plus simple {expr} interpolations) is edited via the Content
  // field — showing those as rows is noise until real tags are involved. Only
  // where there is such a field, though: see hidesChildRows.
  const showModelChildren = hasChildren && !hidesChildRows(node, kids);
  const hasBefore = !!ctx.beforeIds?.has(node.id);
  const hasAfter = !!ctx.afterIds?.has(node.id);
  const showChildren = showModelChildren || hasBefore || hasAfter;
  const canHostChildren =
    node.kind === 'component' ||
    node.kind === 'element' ||
    node.kind === 'chunk-group' ||
    node.kind === 'map' ||
    // A condition holds nothing directly; each of its branches does — and the
    // `if` row stands in for the then, whose row is never drawn.
    node.kind === 'branch' ||
    !!thenBranch(node);
  const nodeCollapsed = isE && (depth === 0 || searching) ? false : isCollapsed(node);
  const isDropInto = dropTarget?.intoId === node.id;

  let { icon, label } = describeNode(node, ctx.liveClassesById?.get(node.id));
  // The layout wrapper is the one node whose row named something the markup
  // doesn't: a page that does `import Layout from '…/BaseLayout.astro'` writes
  // `<Layout>`, and showing "BaseLayout" made the tree disagree with the file.
  // The name it was imported under leads, like every other row; the layout it
  // resolves to rides along on the right, since that's the part worth knowing.
  let hint: string | null = null;
  if (isLayoutNode) {
    icon = <LayoutIcon size={13} />;
    label = nameOf(node) || currentLayoutName || '';
    if (currentLayoutName && currentLayoutName !== label) hint = currentLayoutName;
  }
  const nameable = !isLayoutNode && (node.kind === 'element' || node.kind === 'component');
  const protoLabel = proto.labels[node.id] ?? (note ? noteText(note.value).replace(/\s+/g, ' ') : null);
  const dn = defaultName(node);
  const isHiddenBare = bareHidden(node);
  const zoneHere = proto.zone && proto.zone.nodeId === node.id ? proto.zone : null;
  const parentNode = parentId ? ctx.nodeById(parentId) : null;
  const beforeIndex = note ? index - 1 : index;
  const branch = ctx.branchOf ? ctx.branchOf(node) : [];
  const h: RowActionHandlers = {
    hidden: isHiddenBare,
    isComponent: node.kind === 'component' && !node.dynamicTag && !node.astroAsset,
    onToggleHidden: () => ctx.onSetHidden?.(node.id, !isHiddenBare),
    onDuplicate: () => ctx.onDuplicateNode?.(node.id),
    onDelete: () => ctx.onRemoveNode?.(node.id),
    onAddChild: () => toast(`Add child to ${protoLabel ?? dn.tag}: opens the Add panel, inserts as last child`),
    onAddAfter: () => toast(`Add after ${protoLabel ?? dn.tag}: opens the Add panel, inserts as next sibling`),
    onOpenComponent: () => { const n = nameOf(node); if (n) onOpenComponent?.(n, node.id); },
    onMore: (x, y) => openContextMenu(x, y, node.id),
    hasBranch: branch.length > 0,
    branchExpanded: branch.length > 0 && branch.every((n) => !isCollapsed(n)),
    onToggleBranch: () => ctx.setBranchCollapsed?.(node, branch.length > 0 && branch.every((n) => !isCollapsed(n))),
  };
  const protoClasses = [
    `proto-variant-${v.toLowerCase()}`,
    zoned && zoneHere?.zone === 'inside' ? (zoneHere.valid ? 'proto-zone-inside' : 'proto-zone-inside-invalid') : '',
    v === 'B' && isDropInto ? 'proto-into-b' : '',
    v === 'C' && proto.dropParentId === node.id ? 'proto-drop-parent' : '',
    v === 'C' && isHiddenBare ? 'is-hidden-node' : '',
    isE && depth === 0 ? 'proto-e-root' : '',
    isE && ctx.matchIds && !ctx.matchIds.has(node.id) ? 'proto-e-context' : '',
    isE && ctx.matchIds?.has(node.id) ? 'proto-e-match' : '',
    v === 'E' && isHiddenBare ? 'proto-e-hidden' : '',
  ].join(' ');

  const body = (
    <>
      <div
        ref={rowRef}
        data-node-id={node.id}
        className={`structure-node ${protoClasses} ${node.kind === 'component' && !node.dynamicTag ? 'is-component' : ''} ${node.kind === 'map' || node.kind === 'cond' || node.kind === 'branch' || (isDataBound(node) && !(node.kind === 'component' && !node.dynamicTag)) ? 'is-map' : ''} ${isLayoutNode ? 'layout-node' : ''} ${isSelected ? 'selected' : ''}`}
        role="treeitem"
        aria-selected={isSelected}
        aria-expanded={showChildren ? !nodeCollapsed : undefined}
        aria-level={depth + 1}
        tabIndex={isSelected && node.id === selectedId ? 0 : -1}
        style={{
          ...(v === 'E'
            ? { marginLeft: depth === 0 ? 0 : 22 + (depth - 1) * 9, paddingLeft: 8, minWidth: `calc(100% - ${depth === 0 ? 0 : 22 + (depth - 1) * 9}px)`, ['--proto-indent' as string]: `${depth === 0 ? 0 : 22 + (depth - 1) * 9}px` }
            : { paddingLeft: 6 + depth * 16 }),
          ...(isDropInto && !zoned ? { borderColor: 'var(--color-selection-bg)', background: 'var(--color-info-bg)' } : {}),
        }}
        // A branch is part of its condition's shape, not a node you can move
        // or drop somewhere else.
        draggable={!searching && node.kind !== 'chunk-group' && node.kind !== 'branch'}
        onDragStart={(e) => {
          e.stopPropagation();
          e.dataTransfer.setData(DND.node, node.id);
          e.dataTransfer.effectAllowed = 'move';
          setDrag({ kind: 'node', id: node.id, nodeKind: node.kind, tag: nameOf(node) });
        }}
        onDragEnd={() => { clearDrag(); clearDropFeedback(); }}
        onDragOver={(e) => {
          if (!isDndPayload(e)) return;
          if (zoned) {
            e.preventDefault();
            e.stopPropagation();
            const zone = zoneFromPointer(e, canHostChildren && node.kind !== 'branch');
            const valid = zone === 'inside' ? acceptsDrag(node) : acceptsDrag(parentNode);
            setZone({ nodeId: node.id, zone, valid });
            if (!valid) {
              e.dataTransfer.dropEffect = 'none';
              setDropTarget(null);
            } else if (zone === 'inside') setDropTarget({ intoId: node.id });
            else setDropTarget({ parentId, index: zone === 'before' ? beforeIndex : index + 1 });
            return;
          }
          if (canHostChildren && acceptsDrag(node)) {
            e.preventDefault();
            e.stopPropagation();
            setDropTarget({ intoId: node.id });
            if (v === 'C') setDropParent(node.id);
          }
        }}
        onDrop={(e) => {
          if (zoned) {
            const z = proto.zone && proto.zone.nodeId === node.id ? proto.zone : null;
            if (!z || !z.valid) { e.preventDefault(); clearDropFeedback(); return; }
            const hostSlots = ctx.slotsOf?.(host);
            const parentSlots = parentNode ? ctx.slotsOf?.(parentNode) : null;
            if (z.zone === 'inside') performDrop(e, { parentId: host.id, index: kids.length }, hostSlots?.length ? 'default' : undefined);
            else performDrop(e, { parentId, index: z.zone === 'before' ? beforeIndex : index + 1 }, parentSlots?.length ? slotNameOf(node) : undefined);
            return;
          }
          if (canHostChildren && acceptsDrag(node)) {
            performDrop(e, { parentId: host.id, index: kids.length });
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node.id, null, e.shiftKey);
        }}
        onDoubleClick={(e) => {
          if (nameable) {
            e.stopPropagation();
            startRename(node.id);
            return;
          }
          // Drill into a component's own file, the way classic panels opens one.
          // astro:assets components live in Astro, not the project — there is
          // no file to open, so a double-click does nothing rather than
          // hunting for one that can't be found.
          if (node.kind !== 'component' || node.dynamicTag || node.astroAsset) return;
          if (!onOpenComponent || !node.name) return;
          e.stopPropagation();
          onOpenComponent(node.name, node.id);
        }}
        onMouseEnter={() => onHoverNode && onHoverNode(node.id)}
        onMouseLeave={() => onHoverNode && onHoverNode(null)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openContextMenu(e.clientX, e.clientY, node.id);
        }}
      >
        {zoned && zoneHere && zoneHere.zone !== 'inside' ? (
          <span className={`proto-zone-line is-${zoneHere.zone} ${zoneHere.valid ? '' : 'is-invalid'}`} style={{ left: v === 'E' ? 0 : 6 + depth * 16 }} />
        ) : null}
        {nameable ? <LeadingGutter variant={v} h={h} /> : null}
        {showChildren ? (
          <span
            className="drag-handle"
            role="button"
            tabIndex={-1}
            aria-label={nodeCollapsed ? `Expand ${nameable ? protoLabel ?? dn.tag : label}` : `Collapse ${nameable ? protoLabel ?? dn.tag : label}`}
            style={{ cursor: 'pointer', opacity: 1 }}
            onClick={(e) => {
              e.stopPropagation();
              toggleCollapse(node);
            }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); toggleCollapse(node) } }}
          >
            {nodeCollapsed ? <ChevronRightIcon size={10} /> : <ChevronDownIcon size={10} />}
          </span>
        ) : (
          <span className="drag-handle" aria-hidden="true">
            <DragIcon size={11} />
          </span>
        )}
        <span className="icon" aria-hidden="true">{icon}</span>
        {nameable && proto.renamingId === node.id ? (
          <RenameField id={node.id} initial={protoLabel ?? ''} {...(ctx.onSetLabel ? { onCommit: ctx.onSetLabel } : {})} />
        ) : isE && (isLayoutNode || isSlotHost) ? (
          <span className="label proto-e-label proto-e-group-head">
            <span className="proto-e-group-kind">{isLayoutNode ? 'Layout' : 'Component'}</span>
            <span className="proto-e-group-name">{label}</span>
          </span>
        ) : nameable && v === 'E' ? (
          <span className="label proto-e-label">
            {node.kind === 'element' && ctx.onChangeTag && relatedTags(dn.tag).length === 0 ? (
              <button type="button" className="proto-e-chip is-button is-disabled" disabled aria-label={`${dn.tag} has no related tags`} title={`<${dn.tag}> has no related tags to change to`}>
                {dn.tag}
              </button>
            ) : node.kind === 'element' && ctx.onChangeTag ? (
              <button
                type="button"
                className="proto-e-chip is-button"
                aria-label={`Change tag ${dn.tag}`}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(node.id);
                  openTagPicker(proto.tagPickerId === node.id ? null : node.id);
                }}
              >
                {dn.tag}
              </button>
            ) : (
              <span className="proto-e-chip">{dn.tag}</span>
            )}
            <span className="proto-e-name">{protoLabel ?? (dn.cls ? `.${dn.cls}` : '')}</span>
          </span>
        ) : nameable && v === 'B' ? (
          <span className="label proto-two-line">
            <span>{protoLabel ?? dn.tag}</span>
            {protoLabel || dn.cls ? <span className="proto-sub">{dn.cls ? `${dn.tag}.${dn.cls}` : dn.tag}</span> : null}
          </span>
        ) : nameable ? (
          <span className="label">
            {protoLabel ?? (
              <span className="proto-label-default">{dn.tag}{dn.cls ? <span className="proto-cls">.{dn.cls}</span> : null}</span>
            )}
          </span>
        ) : (
        <span className="label" style={node.kind === 'text' ? { fontWeight: 400, fontStyle: 'italic' } : {}}>
          {label}
          {note && (
            <span className="node-note" title={(note.value ?? '').trim()}>
              {' / '}
              {truncate(noteText(note.value).replace(/\s+/g, ' '), 44)}
            </span>
          )}
        </span>
        )}
        {hint && (
          <span className="prop-preview" title={`Imported from ${hint}.astro`}>
            {hint}
          </span>
        )}
        {(() => {
          const directive = node.kind === 'component' && !node.dynamicTag ? clientDirectiveOf(node) : null;
          return directive ? (
            <span
              className="island-badge"
              aria-label={`Astro Island: client:${directive}`}
              title={`client:${directive}`}
            >
              <span aria-hidden="true">{directive}</span>
            </span>
          ) : null;
        })()}
        {selectedId === node.id && onUnlinkNode && canUnlinkNode?.(node.id) && (
          <ShortcutTooltip commandId="unlinkComponent" side="bottom">
            <button
              type="button"
              className="ghost row-action"
              aria-label="Unlink component"
              onClick={(e) => { e.stopPropagation(); onUnlinkNode(node.id); }}
              onDoubleClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              draggable={false}
            >
              <UnlinkIcon size={13} />
            </button>
          </ShortcutTooltip>
        )}
        {(rendersNothing || hidden || inert) && (
          <span className="node-empty">
            {rendersNothing ? (
              <span title="Renders nothing on the page with its current props">
                <HideIcon size={13} />
              </span>
            ) : null}
            {hidden && !rendersNothing ? (
              <span title="display: none — on the page, not drawn">
                <HideIcon size={13} />
              </span>
            ) : null}
            {inert ? (
              <span title="pointer-events: none — drawn, but takes no clicks">
                <PointerEventsNoneIcon size={13} />
              </span>
            ) : null}
          </span>
        )}
        {nameable ? <TrailingActions variant={v} h={h} /> : null}
      </div>
      {nameable && v === 'B' ? <AddAfterPill depth={depth} onAdd={h.onAddAfter} /> : null}
      {isE && proto.tagPickerId === node.id && ctx.onChangeTag ? (
        <div className="proto-tag-anchor" style={{ marginLeft: depth === 0 ? 0 : 22 + (depth - 1) * 9 }}>
          <TagPicker
            current={dn.tag}
            options={ctx.tagNames ?? []}
            onClose={() => openTagPicker(null)}
            onPick={(t) => { openTagPicker(null); void ctx.onChangeTag?.(t); }}
          />
        </div>
      ) : null}

      {showChildren && !nodeCollapsed && (
        <div className={isE && depth === 0 && !ctx.slotsOf?.(host)?.length ? 'proto-e-children' : undefined}>
          {hasBefore && (
            <PseudoLayer nodeId={node.id} pseudo="before" depth={depth + 1} selected={selectedId === node.id && ctx.pseudoScope === 'before'} onSelect={onSelect} onHoverNode={onHoverNode} />
          )}
          {showModelChildren && (
            (ctx.slotsOf?.(host)?.length ?? 0) >= 2
              ? slotLanes(ctx.slotsOf?.(host) ?? [], kids).map((lane) => (
                  <div key={lane.slot} className={`proto-e-group is-slot ${lane.known ? '' : 'is-unknown'}`}>
                    <SlotRow hostId={host.id} slot={lane.slot} known={lane.known} count={lane.nodes.filter((n) => n.kind !== 'comment').length} index={lane.endIndex} depth={depth + 1} ctx={ctx} />
                    <div className="proto-e-slot-kids">
                      <div className="proto-e-slot-track">
                        <NodeList nodes={lane.nodes} parentId={host.id} depth={1} {...ctx} />
                      </div>
                    </div>
                  </div>
                ))
              : isE && isLayoutNode
              ? (
                  <div className="proto-e-slot-kids">
                    <div className="proto-e-slot-track">
                      <NodeList nodes={kids} parentId={host.id} depth={1} {...ctx} />
                    </div>
                  </div>
                )
              : node.kind === 'component' && !node.dynamicTag && hasNamedSlotChildren(kids)
              ? slotGroupsOf(kids).map((group) => (
                  <React.Fragment key={group.slot ?? '__default__'}>
                    {group.slot !== null && (
                      <SlotDivider name={group.slot} depth={depth + 1} />
                    )}
                    <NodeList nodes={group.nodes} parentId={host.id} depth={depth + 1} {...ctx} />
                  </React.Fragment>
                ))
              : <NodeList nodes={kids} parentId={host.id} depth={depth + 1} {...ctx} />
          )}
          {hasAfter && (
            <PseudoLayer nodeId={node.id} pseudo="after" depth={depth + 1} selected={selectedId === node.id && ctx.pseudoScope === 'after'} onSelect={onSelect} onHoverNode={onHoverNode} />
          )}
        </div>
      )}
    </>
  );
  if (isE && isLayoutNode) return <div className="proto-e-group is-layout">{body}</div>;
  if (isSlotHost) {
    const rowIndent = depth === 0 ? 0 : 22 + (depth - 1) * 9;
    return <div className="proto-e-group is-layout is-component-host" style={{ marginLeft: rowIndent, ['--proto-indent' as string]: `${rowIndent}px` }}>{body}</div>;
  }
  return body;
}

function slotNameOf(node: Node): string {
  const slot = propsOf(node)?.['slot'];
  return slot?.type === 'string' && typeof slot.value === 'string' ? slot.value : 'default';
}

type SlotLane = { slot: string; known: boolean; nodes: Node[]; endIndex: number };

function slotLanes(slots: readonly string[], kids: Node[]): SlotLane[] {
  const lanes = new Map<string, SlotLane>();
  for (const slot of slots) lanes.set(slot, { slot, known: true, nodes: [], endIndex: kids.length });
  kids.forEach((kid, i) => {
    const slot = slotNameOf(kid);
    const lane = lanes.get(slot) ?? { slot, known: false, nodes: [], endIndex: kids.length };
    lane.nodes.push(kid);
    lane.endIndex = i + 1;
    lanes.set(slot, lane);
  });
  return [...lanes.values()];
}

function SlotRow({ hostId, slot, known, count, index, depth, ctx }: { hostId: string; slot: string; known: boolean; count: number; index: number; depth: number; ctx: TreeCtx }) {
  const [over, setOver] = useState(false);
  const indent = 22 + (depth - 1) * 9;
  return (
    <div
      className={`proto-e-slot ${over ? 'is-over' : ''} ${known ? '' : 'is-unknown'}`}
      role="group"
      aria-label={`Slot ${slot}`}
      data-indent={indent}
      onDragOver={(e) => {
        if (!ctx.isDndPayload(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        ctx.performDrop(e, { parentId: hostId, index }, slot);
      }}
    >
      <span className="proto-e-slot-name"><span className="proto-e-group-kind">Slot</span> / {slot}</span>
      <span className="proto-e-slot-meta">{known ? (count === 0 ? 'Empty, drop here' : `${count}`) : 'not in layout'}</span>
    </div>
  );
}

function SlotDivider({ name, depth }: { name: string; depth: number }) {
  return (
    <div
      className="slot-divider"
      role="separator"
      aria-label={`Slot: ${name}`}
      style={{ paddingLeft: 6 + depth * 16 }}
    >
      <span className="slot-divider-name">{name}</span>
    </div>
  );
}

// Locates a node plus its parent, sibling list, and index — the context the
// arrow-key navigation needs. Walked the way the tree is drawn, so ↑ from
// inside a lone then reaches the `if` the reader can see rather than the
// branch row standing behind it.
interface FoundWithParent {
  node: Node;
  parent: Node | null;
  siblings: Node[];
  index: number;
}

function findWithParent(nodes: Node[], id: string, parent: Node | null): FoundWithParent | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n) continue;
    if (n.id === id) return { node: n, parent, siblings: nodes, index: i };
    const found = findWithParent(rowChildren(n), id, n);
    if (found) return found;
  }
  return null;
}

// Components/elements whose children are all text (or comments) start
// collapsed — their text is editable via the Content field in the props panel.
// Everything starts collapsed; expanding is always an explicit action
// (chevron, expand-all, arrow-down navigation, or selection reveal).
function defaultCollapsed(node: Node): boolean {
  return rowChildren(node).length > 0;
}

function expandAncestors(toggled: Map<string, boolean>, nodes: Node[], selectedId: string): Map<string, boolean> {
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
    const collapsed = next.has(a.id) ? next.get(a.id) === true : defaultCollapsed(a);
    if (!collapsed) continue;
    if (next === toggled) next = new Map(toggled);
    next.set(a.id, false);
  }
  return next;
}

type NodeDescription = { icon: React.ReactNode; label: string };

// The row's icon already says what kind a node is, so no trailing kind badge
// ("comment", "loop", …) — it only repeated the icon in words.
function describeNode(node: Node, live: string[] | undefined): NodeDescription {
  switch (node.kind) {
    case 'text':
      return { icon: <TextIcon size={12} />, label: truncate(node.value, 34) };
    case 'comment':
      return { icon: <CommentIcon size={12} />, label: truncate((node.value ?? '').trim(), 30) };
    case 'raw':
      return { icon: <CodeIcon size={12} />, label: node.name ?? '' };
    case 'raw-line':
      return { icon: <CodeIcon size={12} />, label: truncate(node.value, 30) };
    case 'element': {
      const label = renderedClassLabel(node, live);
      return { icon: elementIcon(node.name ?? ''), label: truncate(label, 40) };
    }
    case 'chunk-group':
      return { icon: <FileIcon size={12} />, label: node.name ?? '' };
    case 'expr':
      return {
        icon: <CodeIcon size={12} />,
        label: truncate((node.value ?? '').replace(/\s+/g, ' '), 34),
      };
    case 'map': {
      const head = node.head ?? '';
      const at = head.indexOf('.map');
      return {
        icon: <RepeatIcon size={12} />,
        label: at > 0 ? head.slice(0, at + 4) : truncate(head, 24),
      };
    }
    case 'cond':
      // The test is what tells one condition from another, so it's the label.
      return { icon: <BranchIcon size={12} />, label: truncate(`if ${node.test ?? ''}`, 40) };
    case 'branch':
      return {
        icon: <CornerIcon size={12} />,
        label: node.name === 'else' ? 'else' : 'then',
      };
    default:
      // `<Tag>` from `const Tag = tag` is a dynamic element, not a component
      // — no file behind it, so it shouldn't wear the component's colours.
      // Its name is a variable, so it says nothing about what the row is; the
      // class it rendered with does, the same as for any other element.
      if (node.dynamicTag) {
        const named = elementLabel(node);
        return {
          icon: <CustomIcon size={12} />,
          label: truncate(named === node.name && live?.length ? live[0] : named, 40),
        };
      }
      // astro:assets' <Image>/<Picture> aren't the project's components —
      // there's no file to open — so they get Astro's mark, not the green cube.
      if (node.astroAsset) {
        return { icon: astroAssetIcon(node.name ?? '', 14), label: node.name ?? '' };
      }
      return { icon: <ElementComponentIcon size={14} />, label: node.name ?? '' };
  }
}

function truncate(s: unknown, n: number): string {
  const str = String(s ?? '');
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
}
