import { DND } from '../../../shared/canvasProtocol.ts';
import React, { useRef, useState } from 'react';
import { nextFrame, useDomListener, useExternalSync } from '../../framework/index.ts';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import { canContainTag } from '../../../engine/schema/elementSchemas.js';
import { frontmatterImportCount } from '../../../engine/astro/print.ts';
import { getDrag } from '../../client/drag/dragState.js';
import { hidesChildRows, noteText } from '../../../engine/drag/treeSelection.js';
import type { PseudoElementScope } from '../../client/selection/useSelectionStore.ts';
import { thenBranch, rowChildren, rowHost } from './branches.js';
import { findNodeIn, siteHiddenIdsOf, slotDataFromInsertables, structureRows, type ClassRuleIndex, type StructureFilter, type StructureRow } from './rowList.ts';
import { findParentList } from '../../../engine/page/pageModelQueries.ts';
import { selectLabelRenameTick, selectStructureSearchFocus, useSelectionStore } from '../../client/selection/useSelectionStore.ts';
import StructureRowCard from './StructureRowCard.tsx';
import StructureSearchBar from './StructureSearchBar.tsx';
import ElementMenu from './ElementMenu.tsx';
import {
  elementMenuItems,
  menuHeader,
  structureAnchor,
  structureInsertCaps,
  type ElementMenuAction,
} from './elementMenu.ts';
import { layoutMenuHeader, layoutMenuItems, type LayoutMenuChoice } from './layoutMenu.ts';
import type { StructureInsertAnchor, StructureInsertWhere } from '../../../engine/page/structureInsert.ts';
import { structureMoveCaps, type StructureMoveDir } from '../../../engine/page/structureMove.ts';
import { idsForWrap, structureWrapCaps } from '../../../engine/page/structureWrap.ts';
import { isInStructure, isInTextField } from '../../app/shortcutHost.ts';
import {
  currentRowKey,
  nodeIdsInKeyRange,
  rangeRowKeys,
  walkDrawnRows,
  type DrawnWalk,
} from './rowWalk.ts';
import Tooltip from '../../primitives/ui/Tooltip.tsx';
import {
  CodeIcon,
  ExpandVerticalIcon,
  CollapseVerticalIcon,
} from '../../primitives/icons/index.ts';
import type { EditorPageState } from '../../../engine/page/pageModel.ts';
import type { MoveTarget, Node } from '../../../engine/page/pageModel.js';
import { namesIn } from '../../../engine/class/classAttr.ts';
import { isElementClass } from '../../../shared/elementClass.ts';
import { hasProps, nameOf, propsOf } from '../../../engine/page/node.js';

export type StructureSelectMods = {
  shiftKey?: boolean;
  metaKey?: boolean;
  rangeIds?: readonly string[];
  rowKey?: string;
};

/** Gap highlight vs drop-into-row highlight while dragging. */
type DropTarget =
  | { parentId: string | null; index: number; slot?: string | null; place: 'before' | 'after'; intoId?: undefined }
  | { intoId: string; parentId?: string | null; index?: number; slot?: string | null; place: 'inside' };

type CtxMenuPos = { x: number; y: number; nodeId: string; rowKey: string; view: 'menu' | 'change-tag' | 'change-layout' };

/** Minimal page identity the structure reads for injected routes. */
type CurrentPageInfo = {
  kind?: string;
  route?: string;
  from?: string;
  path?: string;
};

interface StructurePanelProps {
  'data-tour'?: string;
  pageState: EditorPageState;
  currentPage?: CurrentPageInfo | null;
  layouts?: readonly LayoutMenuChoice[];
  currentLayoutName?: string | null;
  selectedId?: string | null;
  selectedIds?: readonly string[];
  emptyNodeIds?: ReadonlySet<string> | null;
  hiddenNodeIds?: ReadonlySet<string> | null;
  canvasHiddenIds?: ReadonlySet<string> | null;
  inertNodeIds?: ReadonlySet<string> | null;
  /** Page nodes whose rendered element generates a ::before box. Null: no report yet. */
  beforeIds?: ReadonlySet<string> | null;
  /** Page nodes whose rendered element generates a ::after box. Null: no report yet. */
  afterIds?: ReadonlySet<string> | null;
  /** Which generated box of the selected page node is open. Null is the element. */
  pseudoScope?: PseudoElementScope;
  liveClassesById?: ReadonlyMap<string, string[]> | null;
  liveTagsById?: ReadonlyMap<string, string> | null;
  insertables?: ReadonlyArray<{ name?: string; slots?: readonly string[] }>;
  classesWithRules?: ClassRuleIndex | null;
  revealTick?: number;
  onSelect: (id: string, pseudo?: PseudoElementScope, mods?: StructureSelectMods) => void;
  onHoverNode?: (id: string | null) => void;
  onChangeLayout?: (layout: string | null) => void;
  onDropComponent: (compName: string, target: MoveTarget) => void;
  onMoveNode: (nodeId: string, target: MoveTarget) => void;
  onRemoveNode: (nodeId: string) => void;
  onSetHidden?: (nodeId: string, hidden: boolean) => void;
  onHideOnCanvas?: (nodeId: string) => void;
  onShowOnCanvas?: (nodeId: string) => void;
  onCopyNode: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  onConvertNode: (nodeId: string) => void;
  canConvertNode?: (nodeId: string) => boolean;
  onUnlinkNode: (nodeId: string) => void;
  canUnlinkNode?: (nodeId: string) => boolean;
  onPasteNode: () => void;
  hasClipboard?: () => boolean;
  onMoveToClass?: (nodeId: string, className: string) => void;
  onMoveInlineToElementClass?: (nodeId: string) => void;
  onChangeTag?: (nodeId: string, tag: string) => void;
  onOpenComponent?: (name: string, nodeId: string) => void;
  onSetComment?: (nodeId: string, text: string) => void;
  onRawChange: (source: string) => void;
  onInsertFromStructure?: (anchor: StructureInsertAnchor, where: StructureInsertWhere) => void;
  onOpenInsertSearch?: (anchor: StructureInsertAnchor, where: StructureInsertWhere) => void;
  onMoveStructure?: (nodeId: string, dir: StructureMoveDir) => void;
  onWrapInDiv?: (nodeIds: readonly string[]) => void;
  onUnwrap?: (nodeId: string) => void;
}

/** Shared tree-row callbacks and drag state threaded through NodeList/TreeNode/Gap. */
interface TreeCtx {
  selectedId?: string | null | undefined;
  selectedIds?: readonly string[] | undefined;
  emptyNodeIds?: ReadonlySet<string> | null | undefined;
  hiddenNodeIds?: ReadonlySet<string> | null | undefined;
  canvasHiddenIds?: ReadonlySet<string> | null | undefined;
  inertNodeIds?: ReadonlySet<string> | null | undefined;
  pseudoScope?: PseudoElementScope | undefined;
  onHoverNode?: ((id: string | null) => void) | undefined;
  dropTarget: DropTarget | null;
  setDropTarget: React.Dispatch<React.SetStateAction<DropTarget | null>>;
  isDndPayload: (e: React.DragEvent) => boolean;
  performDrop: (e: React.DragEvent, target: MoveTarget) => void;
  nodeById: (id: string) => Node | null;
  onSelect: (id: string, pseudo?: PseudoElementScope, mods?: StructureSelectMods) => void;
  toggleCollapse: (node: Node, subtree?: boolean) => void;
  pickedKeys: readonly string[] | null;
  openContextMenu: (x: number, y: number, row: StructureRow) => void;
  openChangeTag: (x: number, y: number, nodeId: string) => void;
  renamingId: string | null;
  renameDraft: string;
  onRenameDraft: (value: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
  onStartRename: (nodeId: string) => void;
  onSetHidden?: ((nodeId: string, hidden: boolean) => void) | undefined;
  onShowOnCanvas?: ((nodeId: string) => void) | undefined;
  onMoveInlineToElementClass?: ((nodeId: string) => void) | undefined;
  searching: boolean;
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
  layouts,
  currentLayoutName,
  selectedId,
  selectedIds,
  emptyNodeIds,
  hiddenNodeIds,
  canvasHiddenIds,
  inertNodeIds,
  beforeIds,
  afterIds,
  pseudoScope = null,
  liveClassesById,
  liveTagsById,
  insertables,
  classesWithRules,
  revealTick,
  onSelect,
  onHoverNode,
  onChangeLayout,
  onDropComponent,
  onMoveNode,
  onRemoveNode,
  onSetHidden,
  onHideOnCanvas,
  onShowOnCanvas,
  onCopyNode,
  onDuplicateNode,
  onConvertNode,
  canConvertNode,
  onUnlinkNode,
  canUnlinkNode,
  onPasteNode,
  hasClipboard,
  onMoveToClass,
  onMoveInlineToElementClass,
  onChangeTag,
  onOpenComponent,
  onSetComment,
  onRawChange,
  onInsertFromStructure,
  onOpenInsertSearch,
  onMoveStructure,
  onWrapInDiv,
  onUnwrap,
}: StructurePanelProps) {
  // dropTarget: {parentId, index} for gaps, {intoId} for node rows
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  // Manual expand/collapse overrides by node id; nodes not in the map use
  // their default (text-only children start collapsed).
  const [toggled, setToggled] = useState(() => new Map<string, boolean>());
  const [ctxMenu, setCtxMenu] = useState<CtxMenuPos | null>(null); // {x, y, nodeId}
  // Expand-all / collapse-all toggle in the header.
  const [allExpanded, setAllExpanded] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StructureFilter>('all');
  const searchRef = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<StructureRow[]>([]);
  const pickedKeysRef = useRef<string[] | null>(null);
  const rangeAnchorKeyRef = useRef<string | null>(null);
  const [pickedKeys, setPickedKeys] = useState<string[] | null>(null);
  const [rangeAnchorKey, setRangeAnchorKey] = useState<string | null>(null);
  const labelRenameTick = useSelectionStore(selectLabelRenameTick);
  const searchFocus = useSelectionStore(selectStructureSearchFocus);
  const seenSearchFocus = useRef(0);
  const seenRenameTick = useRef(0);
  const lastRevealForPick = useRef(revealTick);
  const draftFor = (nodeId: string): string => {
    const model = pageState?.editable ? pageState.model : null;
    if (!model) return '';
    const found = findParentList(model, nodeId);
    if (!found || found.index === 0) return '';
    const prev = found.list[found.index - 1];
    return prev && prev.kind === 'comment' ? noteText(prev.value) : '';
  };
  const startRename = (nodeId: string) => {
    const node = pageState?.editable && pageState.model
      ? findNodeIn(pageState.model.nodes, nodeId)
      : null;
    if (!node || node.id === 'layout') return;
    if (node.kind !== 'element' && node.kind !== 'component') return;
    setRenamingId(nodeId);
    setRenameDraft(draftFor(nodeId));
  };
  const cancelRename = () => {
    setRenamingId(null);
    setRenameDraft('');
  };
  const commitRename = () => {
    if (renamingId && onSetComment) onSetComment(renamingId, renameDraft);
    setRenamingId(null);
    setRenameDraft('');
  };
  useExternalSync(() => {
    if (labelRenameTick === seenRenameTick.current) return;
    seenRenameTick.current = labelRenameTick;
    if (!labelRenameTick || !selectedId) return;
    startRename(selectedId);
  }, [labelRenameTick, selectedId, pageState]);
  useExternalSync(() => {
    if (searchFocus === seenSearchFocus.current) return;
    seenSearchFocus.current = searchFocus;
    if (!searchFocus) return;
    searchRef.current?.focus();
  }, [searchFocus]);
  useExternalSync(() => {
    if (revealTick === lastRevealForPick.current) return;
    lastRevealForPick.current = revealTick;
    setPickedKeys(null);
    pickedKeysRef.current = null;
    setRangeAnchorKey(null);
    rangeAnchorKeyRef.current = null;
  }, [revealTick]);

  // widget-local: arrow keys walk drawn Structure rows when the tree has focus, and keep the canvas parent/child/sibling walk otherwise.
  useDomListener(() => window, 'keydown', (e) => {
    if (!(e instanceof KeyboardEvent)) return;
    if (!pageState?.editable || !pageState.model) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isInTextField(e.target)) return;
    if (isInStructure(e.target)) {
      const action = drawnWalkOf(e.key, e.shiftKey);
      if (!action) return;
      const drawn = rowsRef.current;
      if (drawn.length === 0) return;
      e.preventDefault();
      const cursor =
        pickedKeysRef.current?.at(-1)
        ?? currentRowKey(drawn, selectedId, pseudoScope)
        ?? (selectedId === 'frontmatter' ? null : drawn[0]?.key ?? null);
      const next = walkDrawnRows(drawn, cursor, action);
      if (!next) return;
      if (next.collapse) {
        setToggled((prev) => new Map(prev).set(next.collapse!.nodeId, next.collapse!.collapsed));
      }
      const row = drawn.find((item) => item.key === next.key);
      if (!row) return;
      const origin = rangeAnchorKeyRef.current ?? cursor ?? row.key;
      const extend = e.shiftKey && (action === 'up' || action === 'down');
      const keys = extend ? rangeRowKeys(drawn, origin, row.key) : [row.key];
      pickDrawnRow(row, keys, !extend, onSelect, setPickedKeys, pickedKeysRef, setRangeAnchorKey, rangeAnchorKeyRef, drawn);
      return;
    }
    if (e.shiftKey) return;
    if (!selectedId) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const nodes = pageState.model.nodes;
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
      const isRoot = nodes.some((n) => n.id === node.id);
      const collapsed = isRoot
        ? false
        : toggled.has(node.id) ? toggled.get(node.id) === true : defaultCollapsed(node);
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
    const roots = new Set(editableModel.nodes.map((n) => n.id));
    const map = new Map<string, boolean>();
    const walk = (list: Node[]) =>
      list.forEach((n) => {
        if (rowChildren(n).length > 0 || beforeIds?.has(n.id) || afterIds?.has(n.id)) {
          map.set(n.id, roots.has(n.id) ? false : collapsed);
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

  const clearDrop = () => setDropTarget(null);

  const isDndPayload = (e: React.DragEvent) =>
    e.dataTransfer.types.includes(DND.component) || e.dataTransfer.types.includes(DND.node);

  const performDrop = (e: React.DragEvent, target: MoveTarget) => {
    e.preventDefault();
    e.stopPropagation();
    clearDrop();
    const compName = e.dataTransfer.getData(DND.component);
    const nodeId = e.dataTransfer.getData(DND.node);
    if (compName) onDropComponent(compName, target);
    else if (nodeId) onMoveNode(nodeId, target);
  };

  const rootIds = new Set(model.nodes.map((n) => n.id));
  const isCollapsed = (node: Node) => {
    if (rootIds.has(node.id)) return false;
    return toggled.has(node.id) ? toggled.get(node.id) === true : defaultCollapsed(node);
  };

  const toggleCollapse = (node: Node, subtree = false) => {
    if (subtree) {
      const collapse = subtreeMode(node, isCollapsed, rootIds, beforeIds, afterIds) === 'collapse' && !isCollapsed(node);
      setToggled((prev) => {
        const next = new Map(prev);
        if (!rootIds.has(node.id)) next.set(node.id, collapse);
        visitExpandableInside(node, beforeIds, afterIds, (child) => {
          if (rootIds.has(child.id)) return;
          next.set(child.id, collapse);
        });
        return next;
      });
      return;
    }
    setToggled((prev) => new Map(prev).set(node.id, !isCollapsed(node)));
  };

  const setSubtreeCollapsed = (nodeId: string, collapsed: boolean) => {
    const node = findNodeIn(model.nodes, nodeId);
    if (!node) return;
    setToggled((prev) => {
      const next = new Map(prev);
      visitExpandableInside(node, beforeIds, afterIds, (child) => {
        if (rootIds.has(child.id)) return;
        next.set(child.id, collapsed);
      });
      return next;
    });
  };

  const rows = structureRows({
    nodes: model.nodes,
    slotData: slotDataFromInsertables(model.nodes, insertables ?? []),
    ...(classesWithRules ? { classesWithRules } : {}),
    siteHidden: siteHiddenIdsOf(model.nodes),
    canvasHidden: canvasHiddenIds ?? new Set(),
    collapsed: toggled,
    beforeIds,
    afterIds,
    liveClassesById,
    liveTagsById,
    currentLayoutName,
    query,
    filter,
  });
  const searching = query.trim() !== '';
  rowsRef.current = rows;

  const selectDrawn = (row: StructureRow, mods?: StructureSelectMods) => {
    if (mods?.metaKey) {
      const current =
        pickedKeys
        ?? (selectedId ? [currentRowKey(rows, selectedId, pseudoScope) ?? selectedId] : []);
      const next = current.includes(row.key)
        ? current.filter((key) => key !== row.key)
        : [...current, row.key];
      setPickedKeys(next);
      pickedKeysRef.current = next;
      setRangeAnchorKey(row.key);
      rangeAnchorKeyRef.current = row.key;
      onSelect(row.nodeId, row.pseudo, { metaKey: true, rowKey: row.key });
      return;
    }
    if (mods?.shiftKey) {
      const origin = rangeAnchorKey ?? currentRowKey(rows, selectedId, pseudoScope) ?? row.key;
      pickDrawnRow(
        row,
        rangeRowKeys(rows, origin, row.key),
        false,
        onSelect,
        setPickedKeys,
        pickedKeysRef,
        setRangeAnchorKey,
        rangeAnchorKeyRef,
        rows,
      );
      return;
    }
    pickDrawnRow(
      row,
      [row.key],
      true,
      onSelect,
      setPickedKeys,
      pickedKeysRef,
      setRangeAnchorKey,
      rangeAnchorKeyRef,
      rows,
    );
  };

  const treeCtx: TreeCtx = {
    selectedId,
    selectedIds,
    emptyNodeIds,
    hiddenNodeIds,
    canvasHiddenIds,
    inertNodeIds,
    pseudoScope,
    onHoverNode,
    dropTarget,
    setDropTarget,
    isDndPayload,
    performDrop,
    nodeById: (id) => findNodeIn(model.nodes, id),
    onSelect: (id, pseudo, mods) => {
      const key = mods?.rowKey ?? currentRowKey(rows, id, pseudo ?? null) ?? id;
      const row = rows.find((item) => item.key === key);
      if (row) {
        selectDrawn(row, mods);
        return;
      }
      onSelect(id, pseudo, mods);
    },
    toggleCollapse,
    pickedKeys,
    openContextMenu: (x: number, y: number, row: StructureRow) => {
      if (!rowInSelection(row.nodeId, selectedIds, selectedId, pseudoScope)) {
        onSelect(row.nodeId);
      }
      setCtxMenu({ x, y, nodeId: row.nodeId, rowKey: row.key, view: 'menu' });
    },
    openChangeTag: (x: number, y: number, nodeId: string) => {
      onSelect(nodeId);
      setCtxMenu({ x, y, nodeId, rowKey: nodeId, view: 'change-tag' });
    },
    renamingId,
    renameDraft,
    onRenameDraft: setRenameDraft,
    onRenameCommit: commitRename,
    onRenameCancel: cancelRename,
    onStartRename: startRename,
    onSetHidden,
    onShowOnCanvas,
    onMoveInlineToElementClass,
    searching,
  };

  return (
    <>
      <div className="structure-body">
      <StructureSearchBar
        query={query}
        filter={filter}
        inputRef={searchRef}
        onQuery={setQuery}
        onFilter={setFilter}
      />
      <div className="panel__body__view" role="tree" aria-label="Page structure" data-tour={dataTour} ref={bodyRef} onDragLeave={clearDrop}>
        <div
          className={`structure-node frontmatter-node ${rowInSelection('frontmatter', selectedIds, selectedId, pseudoScope) ? 'selected' : ''}`}
          role="treeitem"
          aria-selected={rowInSelection('frontmatter', selectedIds, selectedId, pseudoScope)}
          aria-level={1}
          onClick={(e) => onSelect('frontmatter', null, { shiftKey: e.shiftKey, metaKey: e.metaKey || e.ctrlKey })}
        >
          <span className="drag-handle is-spacer" aria-hidden="true" />
          <span className="icon" aria-hidden="true">
            <CodeIcon size={12} />
          </span>
          <span className="label">Frontmatter</span>
          <span className="prop-preview">
            {importCount} import{importCount === 1 ? '' : 's'}
          </span>
        </div>

        <StructureTree rows={rows} parentKey={null} ctx={treeCtx} />

        {model.nodes.length === 0 && (
          <div
            className={`drop-zone-empty ${dropTarget?.parentId === null && dropTarget?.index === 0 ? 'over' : ''}`}
            onDragOver={(e) => {
              if (isDndPayload(e)) {
                e.preventDefault();
                setDropTarget({ parentId: null, index: 0, place: 'before' });
              }
            }}
            onDrop={(e) => performDrop(e, { parentId: null, index: 0 })}
          >
            Drag components here
          </div>
        )}
      </div>
      </div>

      {ctxMenu ? (
        <OpenedElementMenu
          pos={ctxMenu}
          row={rows.find((row) => row.key === ctxMenu.rowKey) ?? rows.find((row) => row.nodeId === ctxMenu.nodeId && !row.pseudo) ?? null}
          node={findNodeIn(model.nodes, ctxMenu.nodeId)}
          model={model}
          insertables={insertables}
          layouts={layouts ?? []}
          currentLayoutName={currentLayoutName ?? ''}
          canPaste={hasClipboard ? hasClipboard() : false}
          canConvert={canConvertNode ? canConvertNode(ctxMenu.nodeId) : false}
          canUnlink={canUnlinkNode ? canUnlinkNode(ctxMenu.nodeId) : false}
          canMove={!!onMoveToClass && nodeHasElementClass(findNodeIn(model.nodes, ctxMenu.nodeId))}
          canRename={canRenameOpened(findNodeIn(model.nodes, ctxMenu.nodeId))}
          selectedIds={selectedIds ?? []}
          hasLabel={draftFor(ctxMenu.nodeId) !== ''}
          hideLabel={selectionHideLabel(model, selectedIds ?? [], ctxMenu.nodeId)}
          subtree={subtreeMode(findNodeIn(model.nodes, ctxMenu.nodeId), isCollapsed, rootIds, beforeIds, afterIds)}
          onClose={() => setCtxMenu(null)}
          onMove={(className) => {
            setCtxMenu(null);
            onMoveToClass?.(ctxMenu.nodeId, className);
          }}
          onPickTag={(tag) => {
            setCtxMenu(null);
            onChangeTag?.(ctxMenu.nodeId, tag);
          }}
          onPickLayout={(name) => {
            setCtxMenu(null);
            onChangeLayout?.(name);
          }}
          onAction={(action) => {
            runMenuAction(action, ctxMenu, {
              onCopyNode,
              onDuplicateNode,
              onConvertNode,
              onUnlinkNode,
              onPasteNode,
              onRemoveNode,
              onSetHidden,
              onHideOnCanvas,
              onOpenComponent,
              onChangeLayout,
              startRename,
              setSubtreeCollapsed,
              setCtxMenu,
              node: findNodeIn(model.nodes, ctxMenu.nodeId),
              row: rows.find((row) => row.key === ctxMenu.rowKey) ?? null,
              onInsertFromStructure,
              onOpenInsertSearch,
              onMoveStructure,
              onWrapInDiv,
              onUnwrap,
              selectedIds: selectedIds ?? [],
              hideLabel: selectionHideLabel(model, selectedIds ?? [], ctxMenu.nodeId),
            });
          }}
        />
      ) : null}
    </>
  );
}

function nodeHasElementClass(node: Node | null): boolean {
  const props = node ? propsOf(node) : null;
  if (!props) return false;
  return namesIn(props['class']).some((name) => isElementClass(name))
    || namesIn(props['class:list']).some((name) => isElementClass(name));
}

function canRenameOpened(node: Node | null): boolean {
  if (!node || node.id === 'layout') return false;
  return node.kind === 'element' || node.kind === 'component';
}

function canOpenOpened(node: Node | null): boolean {
  return !!node && node.kind === 'component' && !node.dynamicTag && !node.astroAsset && !!node.name;
}

function visitExpandableInside(
  node: Node,
  beforeIds: ReadonlySet<string> | null | undefined,
  afterIds: ReadonlySet<string> | null | undefined,
  visit: (child: Node) => void,
): void {
  rowChildren(node).forEach((child) => {
    const expandable =
      rowChildren(child).length > 0 || !!beforeIds?.has(child.id) || !!afterIds?.has(child.id);
    if (expandable) visit(child);
    visitExpandableInside(child, beforeIds, afterIds, visit);
  });
}

function subtreeMode(
  node: Node | null,
  isCollapsed: (node: Node) => boolean,
  rootIds: ReadonlySet<string>,
  beforeIds: ReadonlySet<string> | null | undefined,
  afterIds: ReadonlySet<string> | null | undefined,
): 'expand' | 'collapse' | null {
  if (!node) return null;
  let any = false;
  let anyOpen = false;
  visitExpandableInside(node, beforeIds, afterIds, (child) => {
    if (rootIds.has(child.id)) return;
    any = true;
    if (!isCollapsed(child)) anyOpen = true;
  });
  if (!any) return null;
  return anyOpen ? 'collapse' : 'expand';
}

function OpenedElementMenu({
  pos,
  row,
  node,
  model,
  insertables,
  layouts,
  currentLayoutName,
  canPaste,
  canConvert,
  canUnlink,
  canMove,
  canRename,
  selectedIds,
  hasLabel,
  hideLabel,
  subtree,
  onClose,
  onMove,
  onPickTag,
  onPickLayout,
  onAction,
}: {
  pos: CtxMenuPos;
  row: StructureRow | null;
  node: Node | null;
  model: { nodes: Node[] };
  insertables: ReadonlyArray<{ name?: string; slots?: readonly string[] }> | null | undefined;
  layouts: readonly LayoutMenuChoice[];
  currentLayoutName: string;
  canPaste: boolean;
  canConvert: boolean;
  canUnlink: boolean;
  canMove: boolean;
  canRename: boolean;
  selectedIds?: readonly string[];
  hasLabel: boolean;
  hideLabel: 'Hide element' | 'Show element';
  subtree: 'expand' | 'collapse' | null;
  onClose: () => void;
  onMove: (className: string) => void;
  onPickTag: (tag: string) => void;
  onPickLayout: (name: string) => void;
  onAction: (action: ElementMenuAction) => void;
}) {
  const kind = row?.kind ?? 'element';
  const isLayout = kind === 'layout';
  const chip = row?.chip ?? (node && nameOf(node) ? { title: nameOf(node) ?? '', text: '', italic: false, tone: 'element' as const, disabled: false } : null);
  const lane = kind === 'slot' || kind === 'undeclared';
  const named = namedInsertables(insertables);
  const insertCaps = row && !isLayout
    ? structureInsertCaps(model, row, named)
    : {};
  const wrapIds = idsForWrap(selectedIds, pos.nodeId);
  const wrapCaps = lane || isLayout ? {} : structureWrapCaps(model, wrapIds, named);
  const items = isLayout
    ? layoutMenuItems({ subtree })
    : elementMenuItems(
      { kind, chip, hasKids: row?.hasKids ?? false },
      {
        hasLabel,
        canRename: canRename && !lane,
        canPaste,
        canMoveToClass: canMove && !lane,
        canConvert,
        canUnlink,
        canOpenComponent: canOpenOpened(node),
        hideLabel,
        subtree,
        selectedCount: wrapIds.length || 1,
        ...insertCaps,
        ...wrapCaps,
        ...(lane ? {} : { move: structureMoveCaps(model, wrapIds.length ? wrapIds : pos.nodeId, named) }),
      },
    );
  const header = isLayout && row
    ? layoutMenuHeader(row)
    : row
      ? menuHeader(row)
      : { tag: nameOf(node) ?? '', label: '' };
  return (
    <ElementMenu
      pos={pos}
      view={pos.view}
      headerTag={header.tag}
      headerLabel={header.label}
      items={items}
      layouts={layouts}
      currentLayout={currentLayoutName}
      onClose={onClose}
      onAction={onAction}
      onPickTag={onPickTag}
      onPickLayout={onPickLayout}
      onMove={onMove}
    />
  );
}

function namedInsertables(
  list: ReadonlyArray<{ name?: string; slots?: readonly string[] }> | null | undefined,
) {
  return (list ?? []).flatMap((item) =>
    typeof item.name === 'string'
      ? [{ name: item.name, ...(item.slots ? { slots: [...item.slots] } : {}) }]
      : [],
  );
}

function runMenuAction(
  action: ElementMenuAction,
  ctxMenu: CtxMenuPos,
  deps: {
    onCopyNode: (nodeId: string) => void;
    onDuplicateNode: (nodeId: string) => void;
    onConvertNode: (nodeId: string) => void;
    onUnlinkNode: (nodeId: string) => void;
    onPasteNode: () => void;
    onRemoveNode: (nodeId: string) => void;
    onSetHidden?: ((nodeId: string, hidden: boolean) => void) | undefined;
    onHideOnCanvas?: ((nodeId: string) => void) | undefined;
    onOpenComponent?: ((name: string, nodeId: string) => void) | undefined;
    onChangeLayout?: ((layout: string | null) => void) | undefined;
    startRename: (nodeId: string) => void;
    setSubtreeCollapsed: (nodeId: string, collapsed: boolean) => void;
    setCtxMenu: (pos: CtxMenuPos | null) => void;
    node: Node | null;
    row: StructureRow | null;
    onInsertFromStructure?: ((anchor: StructureInsertAnchor, where: StructureInsertWhere) => void) | undefined;
    onOpenInsertSearch?: ((anchor: StructureInsertAnchor, where: StructureInsertWhere) => void) | undefined;
    onMoveStructure?: ((nodeId: string, dir: StructureMoveDir) => void) | undefined;
    onWrapInDiv?: ((nodeIds: readonly string[]) => void) | undefined;
    onUnwrap?: ((nodeId: string) => void) | undefined;
    selectedIds: readonly string[];
    hideLabel: 'Hide element' | 'Show element';
  },
): void {
  switch (action) {
    case 'change-tag':
      deps.setCtxMenu({ ...ctxMenu, view: 'change-tag' });
      return;
    case 'move-to-class':
      return;
    case 'rename':
      deps.setCtxMenu(null);
      deps.startRename(ctxMenu.nodeId);
      return;
    case 'copy':
      deps.setCtxMenu(null);
      deps.onCopyNode(ctxMenu.nodeId);
      return;
    case 'cut':
      deps.setCtxMenu(null);
      deps.onCopyNode(ctxMenu.nodeId);
      deps.onRemoveNode(ctxMenu.nodeId);
      return;
    case 'paste':
      deps.setCtxMenu(null);
      deps.onPasteNode();
      return;
    case 'duplicate':
      deps.setCtxMenu(null);
      deps.onDuplicateNode(ctxMenu.nodeId);
      return;
    case 'delete':
      deps.setCtxMenu(null);
      deps.onRemoveNode(ctxMenu.nodeId);
      return;
    case 'hide':
      deps.setCtxMenu(null);
      deps.onSetHidden?.(ctxMenu.nodeId, deps.hideLabel === 'Hide element');
      return;
    case 'hide-on-canvas':
      deps.setCtxMenu(null);
      deps.onHideOnCanvas?.(ctxMenu.nodeId);
      return;
    case 'expand-inside':
      deps.setCtxMenu(null);
      deps.setSubtreeCollapsed(ctxMenu.nodeId, false);
      return;
    case 'collapse-inside':
      deps.setCtxMenu(null);
      deps.setSubtreeCollapsed(ctxMenu.nodeId, true);
      return;
    case 'open-component': {
      deps.setCtxMenu(null);
      const name = deps.node && deps.node.kind === 'component' ? deps.node.name : null;
      if (name) deps.onOpenComponent?.(name, ctxMenu.nodeId);
      return;
    }
    case 'unlink':
      deps.setCtxMenu(null);
      deps.onUnlinkNode(ctxMenu.nodeId);
      return;
    case 'convert':
      deps.setCtxMenu(null);
      deps.onConvertNode(ctxMenu.nodeId);
      return;
    case 'change-layout':
      deps.setCtxMenu({ ...ctxMenu, view: 'change-layout' });
      return;
    case 'open-layout': {
      deps.setCtxMenu(null);
      const name = deps.node && deps.node.kind === 'component' ? deps.node.name : null;
      if (name) deps.onOpenComponent?.(name, ctxMenu.nodeId);
      return;
    }
    case 'remove-layout':
      deps.setCtxMenu(null);
      deps.onChangeLayout?.(null);
      return;
    case 'add-child':
    case 'insert-after': {
      deps.setCtxMenu(null);
      if (!deps.row) return;
      deps.onInsertFromStructure?.(structureAnchor(deps.row), action === 'add-child' ? 'child' : 'after');
      return;
    }
    case 'add-child-search':
    case 'insert-after-search': {
      deps.setCtxMenu(null);
      if (!deps.row) return;
      deps.onOpenInsertSearch?.(structureAnchor(deps.row), action === 'add-child-search' ? 'child' : 'after');
      return;
    }
    case 'move-out':
    case 'move-in':
    case 'move-up':
    case 'move-down': {
      deps.setCtxMenu(null);
      const dir = action === 'move-out' ? 'out'
        : action === 'move-in' ? 'in'
          : action === 'move-up' ? 'up'
            : 'down';
      deps.onMoveStructure?.(ctxMenu.nodeId, dir);
      return;
    }
    case 'wrap-in-div':
      deps.setCtxMenu(null);
      deps.onWrapInDiv?.(idsForWrap(deps.selectedIds, ctxMenu.nodeId));
      return;
    case 'unwrap':
      deps.setCtxMenu(null);
      deps.onUnwrap?.(ctxMenu.nodeId);
      return;
    default: {
      const _exhaustive: never = action;
      void _exhaustive;
    }
  }
}

function canHost(node: Node | null): boolean {
  if (!node) return false;
  return (
    node.kind === 'component' ||
    node.kind === 'element' ||
    node.kind === 'chunk-group' ||
    node.kind === 'map' ||
    node.kind === 'branch' ||
    !!thenBranch(node)
  );
}

function StructureTree({
  rows,
  parentKey,
  ctx,
}: {
  rows: StructureRow[];
  parentKey: string | null;
  ctx: TreeCtx;
}) {
  const kids = rows.filter((row) => row.parentKey === parentKey);
  return (
    <>
      {kids.map((row, index) => {
        const node = ctx.nodeById(row.nodeId);
        const host = node ? rowHost(node) ?? node : null;
        const childCount = node ? rowChildren(node).length : 0;
        const lane = row.kind === 'slot' || row.kind === 'undeclared';
        const droppable = row.kind !== 'pseudo' && !lane;
        const nested = rows.some((child) => child.parentKey === row.key);
        const hostBox = row.box === 'layout' || row.box === 'component';
        const slotBox = row.box === 'slot' || row.box === 'undeclared';
        const wrapClass = hostBox
          ? `structure-host-box is-${row.box}`
          : slotBox
            ? `structure-slot-box${row.box === 'undeclared' ? ' is-undeclared' : ''}`
            : row.isRoot
              ? undefined
              : 'structure-guided-wrap';
        const intoId = ctx.dropTarget && 'intoId' in ctx.dropTarget ? ctx.dropTarget.intoId : undefined;
        const isDropInto = row.kind === 'slot' ? intoId === row.key : intoId === row.nodeId && droppable;
        return (
          <React.Fragment key={row.key}>
            {droppable ? (
              <Gap
                parentId={row.dropParentId}
                index={row.dropIndex}
                slot={row.slot}
                place="before"
                depth={0}
                dropTarget={ctx.dropTarget}
                setDropTarget={ctx.setDropTarget}
                isDndPayload={ctx.isDndPayload}
                performDrop={ctx.performDrop}
                nodeById={ctx.nodeById}
                searching={ctx.searching}
              />
            ) : null}
            <div className={wrapClass}>
              <StructureRowCard
                row={row}
                ctx={{
                  selected: ctx.pickedKeys
                    ? ctx.pickedKeys.includes(row.key)
                    : row.pseudo
                      ? ctx.selectedId === row.nodeId && ctx.pseudoScope === row.pseudo
                      : !lane && rowInSelection(row.nodeId, ctx.selectedIds, ctx.selectedId, ctx.pseudoScope),
                  empty: !!ctx.emptyNodeIds?.has(row.nodeId),
                  cssHidden: !!ctx.hiddenNodeIds?.has(row.nodeId),
                  inert: !!ctx.inertNodeIds?.has(row.nodeId),
                  isDropInto,
                  dropPlace: isDropInto ? 'inside' : null,
                  node,
                  onSelect: ctx.onSelect,
                  onHoverNode: ctx.onHoverNode,
                  toggleCollapse: ctx.toggleCollapse,
                  openContextMenu: ctx.openContextMenu,
                  openChangeTag: ctx.openChangeTag,
                  canHostChildren: canHost(node),
                  acceptsDrag: acceptsDrag(node),
                  isDndPayload: ctx.isDndPayload,
                  setDropTarget: (target) => {
                    if (!target) {
                      ctx.setDropTarget(null);
                      return;
                    }
                    if ('intoId' in target) {
                      ctx.setDropTarget({ intoId: target.intoId, place: 'inside' });
                      return;
                    }
                    ctx.setDropTarget({
                      parentId: target.parentId,
                      index: target.index,
                      place: 'before',
                      ...(target.slot !== undefined ? { slot: target.slot } : {}),
                    });
                  },
                  performDrop: ctx.performDrop,
                  dropHostId: host?.id ?? row.nodeId,
                  dropChildCount: childCount,
                  renaming: ctx.renamingId === row.nodeId && !row.pseudo && !lane,
                  renameDraft: ctx.renameDraft,
                  onRenameDraft: ctx.onRenameDraft,
                  onRenameCommit: ctx.onRenameCommit,
                  onRenameCancel: ctx.onRenameCancel,
                  onStartRename: ctx.onStartRename,
                  onSetHidden: ctx.onSetHidden,
                  onShowOnCanvas: ctx.onShowOnCanvas,
                  onMoveInlineToElementClass: ctx.onMoveInlineToElementClass,
                  searching: ctx.searching,
                }}
              />
              {nested ? (
                <div
                  className={
                    slotBox
                      ? 'structure-slot-track'
                      : `structure-branch${row.isRoot || hostBox ? ' is-from-root' : ''}`
                  }
                >
                  <StructureTree rows={rows} parentKey={row.key} ctx={ctx} />
                </div>
              ) : null}
            </div>
            {droppable && index === kids.length - 1 ? (
              <Gap
                parentId={row.dropParentId}
                index={row.trailingDropIndex}
                slot={row.slot}
                place="after"
                depth={0}
                dropTarget={ctx.dropTarget}
                setDropTarget={ctx.setDropTarget}
                isDndPayload={ctx.isDndPayload}
                performDrop={ctx.performDrop}
                nodeById={ctx.nodeById}
                searching={ctx.searching}
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
}

function bareHidden(node: Node | null): boolean {
  return !!node && hasProps(node) && node.props?.['hidden']?.type === 'bare';
}

function selectionHideLabel(
  model: { nodes: Node[] },
  selectedIds: readonly string[],
  nodeId: string,
): 'Hide element' | 'Show element' {
  const ids = idsForWrap(selectedIds, nodeId);
  const allHidden = ids.length > 0 && ids.every((id) => bareHidden(findNodeIn(model.nodes, id)));
  return allHidden ? 'Show element' : 'Hide element';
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
  slot?: string | null;
  place: 'before' | 'after';
  depth: number;
  dropTarget: DropTarget | null;
  setDropTarget: React.Dispatch<React.SetStateAction<DropTarget | null>>;
  isDndPayload: (e: React.DragEvent) => boolean;
  performDrop: (e: React.DragEvent, target: MoveTarget) => void;
  nodeById: (id: string) => Node | null;
  searching: boolean;
}

function Gap({ parentId, index, slot, place, depth, dropTarget, setDropTarget, isDndPayload, performDrop, nodeById, searching }: GapProps) {
  const active =
    dropTarget &&
    dropTarget.parentId === parentId &&
    dropTarget.index === index &&
    !('intoId' in dropTarget && dropTarget.intoId) &&
    dropTarget.place === place;
  const ok = acceptsDrag(parentId ? nodeById(parentId) : null);
  const slotField = slot === 'default' ? { slot: null } : slot ? { slot } : {};
  return (
    <div
      className="nav-gap"
      data-drop-place={active ? place : undefined}
      style={depth ? { marginLeft: `calc(var(--structure-row-indent) * ${depth})` } : undefined}
      onDragOver={(e) => {
        if (!searching && ok && isDndPayload(e)) {
          e.preventDefault();
          e.stopPropagation();
          setDropTarget({ parentId, index, place, ...slotField });
        }
      }}
      onDrop={(e) => !searching && ok && performDrop(e, { parentId, index, ...slotField })}
    >
      {active && <div className="drop-indicator" />}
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

function drawnWalkOf(key: string, shift: boolean): DrawnWalk | null {
  if (key === 'ArrowUp') return 'up';
  if (key === 'ArrowDown') return 'down';
  if (key === 'ArrowLeft') return shift ? null : 'left';
  if (key === 'ArrowRight') return shift ? null : 'right';
  if (shift) return null;
  if (key === 'Home') return 'home';
  if (key === 'End') return 'end';
  return null;
}

function pickDrawnRow(
  row: StructureRow,
  keys: readonly string[],
  setAnchor: boolean,
  onSelect: (id: string, pseudo?: PseudoElementScope, mods?: StructureSelectMods) => void,
  setPickedKeys: (keys: string[] | null) => void,
  pickedKeysRef: { current: string[] | null },
  setRangeAnchorKey: (key: string | null) => void,
  rangeAnchorKeyRef: { current: string | null },
  drawn: readonly StructureRow[],
): void {
  const next = [...keys];
  setPickedKeys(next);
  pickedKeysRef.current = next;
  if (setAnchor) {
    setRangeAnchorKey(row.key);
    rangeAnchorKeyRef.current = row.key;
  }
  const ids = nodeIdsInKeyRange(drawn, next);
  const ordered = ids.filter((id) => id !== row.nodeId).concat(row.nodeId);
  onSelect(
    row.nodeId,
    row.pseudo,
    ordered.length > 1 ? { rangeIds: ordered, rowKey: row.key } : { rowKey: row.key },
  );
}

function expandAncestors(toggled: Map<string, boolean>, nodes: Node[], selectedId: string): Map<string, boolean> {
  const chain: Node[] = [];
  const roots = new Set(nodes.map((n) => n.id));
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
    if (roots.has(a.id)) continue;
    const collapsed = next.has(a.id) ? next.get(a.id) === true : defaultCollapsed(a);
    if (!collapsed) continue;
    if (next === toggled) next = new Map(toggled);
    next.set(a.id, false);
  }
  return next;
}

