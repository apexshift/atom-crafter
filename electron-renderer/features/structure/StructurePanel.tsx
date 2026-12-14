import { DND } from '../../../shared/canvasProtocol.ts';
import React, { useRef, useState, type CSSProperties } from 'react';
import { nextFrame, useBeforePaint, useDomListener, useExternalSync } from '../../framework/index.ts';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import { canContainTag } from '../../../engine/schema/elementSchemas.js';
import { frontmatterImportCount } from '../../../engine/astro/print.ts';
import { isDataBound } from '../../app/structureDataBound.ts';
import { setDrag, clearDrag, getDrag } from '../../client/drag/dragState.js';
import { hidesChildRows } from '../../../engine/drag/treeSelection.js';
import type { PseudoElementScope } from '../../client/selection/useSelectionStore.ts';
import { rowChildren } from './branches.js';
import { branchIds, buildRowList, defaultCollapsed, drawsIcon, expandAncestors, guideEnd, moveFromKey, noteLabel, type DropSpot, type Fold, type NodeLine, type StructureLine } from './rowList.ts';
import { isInTextField } from '../../app/shortcutHost.ts';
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
} from '../../primitives/icons/index.ts';
import type { EditorPageState } from '../../../engine/page/pageModel.ts';
import type { MoveTarget, Node } from '../../../engine/page/pageModel.js';
import { clientDirectiveOf } from '../../../engine/page/astroMeta.ts';
import { hasProps, isParent, isTag, nameOf } from '../../../engine/page/node.js';
import { noteText } from '../../../engine/drag/treeSelection.js';
import LabelInput from './LabelInput.tsx';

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

type CtxAction = 'copy' | 'paste' | 'duplicate' | 'convert' | 'unlink' | 'open' | 'hide' | 'delete';

const ROW_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];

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
  renderedTagsById?: ReadonlyMap<string, string> | null;
  revealTick?: number;
  onSelect: (id: string, pseudo?: PseudoElementScope, shiftKey?: boolean) => void;
  onHoverNode?: (id: string | null) => void;
  onOpenComponent?: (name: string, id: string) => void;
  onSetLabel?: (nodeId: string, text: string) => void;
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
}

interface TreeCtx {
  selectedId?: string | null | undefined;
  selectedIds?: readonly string[] | undefined;
  emptyNodeIds?: ReadonlySet<string> | null | undefined;
  hiddenNodeIds?: ReadonlySet<string> | null | undefined;
  inertNodeIds?: ReadonlySet<string> | null | undefined;
  pseudoScope?: PseudoElementScope | undefined;
  onHoverNode?: ((id: string | null) => void) | undefined;
  onSetLabel?: ((nodeId: string, text: string) => void) | undefined;
  renamingId: string | null;
  setRenamingId: (id: string | null) => void;
  dropTarget: DropTarget | null;
  setDropTarget: React.Dispatch<React.SetStateAction<DropTarget | null>>;
  isDndPayload: (e: React.DragEvent) => boolean;
  performDrop: (e: React.DragEvent, target: MoveTarget) => void;
  nodeById: (id: string) => Node | null;
  onSelect: (id: string, pseudo?: PseudoElementScope, shiftKey?: boolean) => void;
  toggleCollapse: (line: NodeLine) => void;
  folds: ReadonlyMap<string, Fold>;
  setBranchCollapsed: (ids: readonly string[], collapsed: boolean) => void;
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
  renderedTagsById,
  revealTick,
  onSelect,
  onHoverNode,
  onOpenComponent,
  onSetLabel,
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
}: StructurePanelProps) {
  // dropTarget: {parentId, index} for gaps, {intoId} for node rows
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  // Manual expand/collapse overrides by node id; nodes not in the map use
  // their default (text-only children start collapsed).
  const [toggled, setToggled] = useState(() => new Map<string, boolean>());
  const [ctxMenu, setCtxMenu] = useState<CtxMenuPos | null>(null); // {x, y, nodeId}
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // Expand-all / collapse-all toggle in the header.
  const [allExpanded, setAllExpanded] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const treeHeldFocus = useRef(false);

  useExternalSync(() => {
    const body = bodyRef.current;
    const focused = document.activeElement;
    if (!body) return;
    const lostRow = treeHeldFocus.current && (!focused || focused === document.body);
    if (!lostRow && !(focused && body.contains(focused))) return;
    const row = body.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]');
    if (row && row !== focused) row.focus();
  }, [selectedId, pseudoScope]);

  // Arrow-key navigation from the selected node: ←/→ between siblings,
  // ↑ to the parent, ↓ to the first child (expanding a collapsed node so
  // the child is visible).
  // widget-local: arrow keys walk the structure tree, a convention of the tree and not a command.
  useDomListener(() => window, 'keydown', (e) => {
    if (!(e instanceof KeyboardEvent)) return;
    if (!pageState?.editable || !pageState.model) return;
    const nodes = pageState.model.nodes;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (isInTextField(e.target)) return;
    if (e.target instanceof Element && bodyRef.current?.contains(e.target)) {
      if (!ROW_KEYS.includes(e.key)) return;
      e.preventDefault();
      const lines = buildRowList({ nodes, collapseOverrides: toggled, beforeIds, afterIds, liveClassesById, currentLayoutName });
      const move = moveFromKey(lines, selectedId ? { id: selectedId, pseudo: pseudoScope } : null, e.key);
      if (!move) return;
      if ('select' in move) onSelect(move.select.id, move.select.pseudo);
      else if ('expand' in move) setToggled((prev) => new Map(prev).set(move.expand, false));
      else setToggled((prev) => new Map(prev).set(move.collapse, true));
      return;
    }
    if (!selectedId) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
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

  const lines = buildRowList({ nodes: model.nodes, collapseOverrides: toggled, beforeIds, afterIds, liveClassesById, renderedTagsById, currentLayoutName });
  const ctx: TreeCtx = {
    selectedId,
    selectedIds,
    emptyNodeIds,
    hiddenNodeIds,
    inertNodeIds,
    pseudoScope,
    onHoverNode,
    onSetLabel,
    renamingId,
    setRenamingId,
    dropTarget,
    setDropTarget,
    isDndPayload,
    performDrop,
    nodeById: (id) => findNodeIn(model.nodes, id),
    onSelect,
    toggleCollapse: (line) => setToggled((prev) => new Map(prev).set(line.key.id, line.fold === 'open')),
    folds: new Map(lines.flatMap((l) => (l.kind === 'node' ? [[l.key.id, l.fold] as const] : []))),
    setBranchCollapsed: (ids, collapsed) =>
      setToggled((prev) => {
        const next = new Map(prev);
        for (const id of ids) next.set(id, collapsed);
        return next;
      }),
    openContextMenu: (x, y, nodeId) => {
      onSelect(nodeId);
      setCtxMenu({ x, y, nodeId });
    },
  };
  const frontmatterSelected = rowInSelection('frontmatter', selectedIds, selectedId, pseudoScope);

  const renderLine = (line: StructureLine, i: number) => {
    switch (line.kind) {
      case 'frontmatter':
        return (
          <div
            key="frontmatter"
            className={`structure-node frontmatter-node ${frontmatterSelected ? 'selected' : ''}`}
            role="treeitem"
            aria-selected={frontmatterSelected}
            aria-level={line.level}
            tabIndex={selectedId === 'frontmatter' ? 0 : -1}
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
        );
      case 'node':
        return <TreeRow key={line.key.id} line={line} {...ctx} />;
      case 'pseudo':
        return (
          <PseudoLayer
            key={`${line.nodeId}:${line.pseudo}`}
            nodeId={line.nodeId}
            pseudo={line.pseudo}
            level={line.level}
            indent={line.indent}
            selected={selectedId === line.nodeId && pseudoScope === line.pseudo}
            onSelect={onSelect}
            onHoverNode={onHoverNode}
          />
        );
      case 'slot':
        return <SlotDivider key={`slot:${i}`} name={line.name} indent={line.indent} />;
      case 'gap':
        return <Gap key={`gap:${i}`} target={line.target} indent={line.indent} {...ctx} />;
    }
  };

  const drawn: React.ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    drawn.push(renderLine(line, i));
    const end = guideEnd(lines, i);
    if (end === i || line.kind !== 'node') continue;
    drawn.push(
      <div key={`guide:${line.key.id}`} className="structure-guide">
        {lines.slice(i + 1, end + 1).map((under, k) => renderLine(under, i + 1 + k))}
      </div>,
    );
    i = end;
  }

  return (
    <>
      <div
        className="panel__body__view structure-tree"
        role="tree"
        aria-label="Page structure"
        data-tour={dataTour}
        ref={bodyRef}
        onDragLeave={clearDrop}
        onFocus={() => { treeHeldFocus.current = true; }}
        onBlur={(e) => { treeHeldFocus.current = e.relatedTarget instanceof Element && e.currentTarget.contains(e.relatedTarget); }}
      >
        {drawn}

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

      {ctxMenu && (
        <ContextMenu
          pos={ctxMenu}
          canPaste={hasClipboard ? hasClipboard() : false}
          canConvert={canConvertNode ? canConvertNode(ctxMenu.nodeId) : false}
          canUnlink={canUnlinkNode ? canUnlinkNode(ctxMenu.nodeId) : false}
          canOpen={!!onOpenComponent && !!openableName(findNodeIn(model.nodes, ctxMenu.nodeId))}
          hideLabel={bareHidden(findNodeIn(model.nodes, ctxMenu.nodeId)) ? 'Show' : 'Hide'}
          onClose={() => setCtxMenu(null)}
          onAction={(action) => {
            setCtxMenu(null);
            if (action === 'copy') onCopyNode(ctxMenu.nodeId);
            else if (action === 'duplicate') onDuplicateNode(ctxMenu.nodeId);
            else if (action === 'convert') onConvertNode(ctxMenu.nodeId);
            else if (action === 'unlink') onUnlinkNode(ctxMenu.nodeId);
            else if (action === 'open') {
              const name = openableName(findNodeIn(model.nodes, ctxMenu.nodeId));
              if (name) onOpenComponent?.(name, ctxMenu.nodeId);
            }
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
  canOpen: boolean;
  hideLabel: string;
  onClose: () => void;
  onAction: (action: CtxAction) => void;
}

// Right-click menu for structure nodes.
function ContextMenu({ pos, canPaste, canConvert, canUnlink, canOpen, hideLabel, onClose, onAction }: ContextMenuProps) {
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
      <Item action="open" label="Open component" disabled={!canOpen} />
      <div className="ctx-divider" role="separator" />
      <Item action="hide" label={hideLabel} />
      <Item action="delete" label="Delete" shortcut="⌫" />
    </div>
  );
}

function openableName(node: Node | null): string | null {
  return node?.kind === 'component' && !node.dynamicTag && !node.astroAsset && node.name ? node.name : null;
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
  target: DropSpot;
  indent: number;
  dropTarget: DropTarget | null;
  setDropTarget: React.Dispatch<React.SetStateAction<DropTarget | null>>;
  isDndPayload: (e: React.DragEvent) => boolean;
  performDrop: (e: React.DragEvent, target: MoveTarget) => void;
  nodeById: (id: string) => Node | null;
}

function Gap({ target, indent, dropTarget, setDropTarget, isDndPayload, performDrop, nodeById }: GapProps) {
  const { parentId, index } = target;
  const active =
    dropTarget && dropTarget.parentId === parentId && dropTarget.index === index && !dropTarget.intoId;
  const ok = acceptsDrag(parentId ? nodeById(parentId) : null);
  return (
    <div
      className="nav-gap"
      style={{ marginLeft: indent * ROW_INDENT }}
      onDragOver={(e) => {
        if (ok && isDndPayload(e)) {
          e.preventDefault();
          e.stopPropagation();
          setDropTarget(target);
        }
      }}
      onDrop={(e) => ok && performDrop(e, target)}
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

function PseudoLayer({ nodeId, pseudo, level, indent, selected, onSelect, onHoverNode }: {
  nodeId: string;
  pseudo: 'before' | 'after';
  level: number;
  indent: number;
  selected: boolean;
  onSelect: (id: string, pseudo?: PseudoElementScope, shiftKey?: boolean) => void;
  onHoverNode?: ((id: string | null) => void) | undefined;
}) {
  const label = pseudo === 'before' ? '::before' : '::after';
  return (
    <div
      data-pseudo={pseudo}
      data-pseudo-for={nodeId}
      className={`structure-node structure-card${selected ? ' selected' : ''}`}
      role="treeitem"
      aria-selected={selected}
      aria-level={level}
      tabIndex={selected ? 0 : -1}
      draggable={false}
      style={cardIndent(indent)}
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

interface TreeRowProps extends TreeCtx {
  line: NodeLine;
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

function TreeRow({ line, ...ctx }: TreeRowProps) {
  const { node, note, chip, label, hint, dropInto } = line;
  const name = label || chip?.title || chip?.text || '';
  const {
    selectedId,
    selectedIds,
    dropTarget,
    setDropTarget,
    isDndPayload,
    performDrop,
    onSelect,
    onHoverNode,
    onSetLabel,
    renamingId,
    setRenamingId,
    toggleCollapse,
    folds,
    setBranchCollapsed,
    openContextMenu,
  } = ctx;

  const isLayoutNode = node.id === 'layout';
  const isSelected = rowInSelection(node.id, selectedIds, selectedId, ctx.pseudoScope);
  const canRename = !!onSetLabel && isTag(node) && !isLayoutNode;
  const renaming = canRename && renamingId === node.id;
  const current = note ? noteText(note.value) : '';
  const labelInput = renaming ? (
    <LabelInput
      value={current}
      onDone={(text, refocus) => {
        setRenamingId(null);
        if (text !== null && text.trim() !== current) onSetLabel?.(node.id, text);
        if (refocus) rowRef.current?.focus();
      }}
    />
  ) : null;

  // Keep the selected row visible while navigating with the arrow keys.
  const rowRef = useRef<HTMLDivElement>(null);
  useExternalSync(() => {
    if (isSelected && node.id === selectedId) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isSelected, selectedId, node.id]);

  // Reported by the page: this node's markers wrap nothing.
  const rendersNothing = !!ctx.emptyNodeIds?.has(node.id);
  // Also reported by the page, and different from the above: these DID render.
  // `display: none` is there and not drawn; `pointer-events: none` is drawn and
  // takes no clicks. Neither is readable from the source — the rule can come
  // from any stylesheet — so the row says it.
  const hidden = !!ctx.hiddenNodeIds?.has(node.id);
  const inert = !!ctx.inertNodeIds?.has(node.id);
  const isDropInto = dropTarget?.intoId === node.id;
  const icon = isLayoutNode ? <LayoutIcon size={13} /> : iconOf(node);
  const branch = branchIds(node);
  const branchToggle = branch.length > (line.fold === 'root' ? 1 : 0) ? branchState(branch, folds) : null;
  const style: CSSProperties = {
    ...cardIndent(line.indent),
    ...(isDropInto ? { borderColor: 'var(--color-selection-bg)', background: 'var(--color-info-bg)' } : {}),
  };

  return (
    <div
      ref={rowRef}
      data-node-id={node.id}
      className={`structure-node structure-card ${node.kind === 'component' && !node.dynamicTag ? 'is-component' : ''} ${node.kind === 'map' || node.kind === 'cond' || node.kind === 'branch' || (isDataBound(node) && !(node.kind === 'component' && !node.dynamicTag)) ? 'is-map' : ''} ${isLayoutNode ? 'layout-node' : ''} ${isSelected ? 'selected' : ''}`}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={line.fold === 'leaf' ? undefined : line.fold !== 'closed'}
      aria-level={line.level}
      tabIndex={isSelected && node.id === selectedId ? 0 : -1}
      style={style}
      draggable={!renaming && node.kind !== 'chunk-group' && node.kind !== 'branch'}
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.setData(DND.node, node.id);
        e.dataTransfer.effectAllowed = 'move';
        setDrag({ kind: 'node', id: node.id, nodeKind: node.kind, tag: nameOf(node) });
      }}
      onDragEnd={clearDrag}
      onDragOver={(e) => {
        if (dropInto && acceptsDrag(node) && isDndPayload(e)) {
          e.preventDefault();
          e.stopPropagation();
          setDropTarget({ intoId: node.id });
        }
      }}
      onDrop={(e) => {
        if (dropInto && acceptsDrag(node)) {
          performDrop(e, dropInto);
        }
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(node.id, null, e.shiftKey);
      }}
      onDoubleClick={(e) => {
        if (!canRename) return;
        e.stopPropagation();
        setRenamingId(node.id);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'F2' || e.target !== e.currentTarget || !canRename) return;
        e.preventDefault();
        setRenamingId(node.id);
      }}
      onMouseEnter={() => onHoverNode && onHoverNode(node.id)}
      onMouseLeave={() => onHoverNode && onHoverNode(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openContextMenu(e.clientX, e.clientY, node.id);
      }}
    >
      {line.fold === 'open' || line.fold === 'closed' ? (
        <span
          className="drag-handle"
          role="button"
          tabIndex={-1}
          aria-label={line.fold === 'closed' ? `Expand ${name}` : `Collapse ${name}`}
          style={{ cursor: 'pointer', opacity: 1 }}
          onClick={(e) => {
            e.stopPropagation();
            toggleCollapse(line);
          }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); toggleCollapse(line) } }}
        >
          {line.fold === 'closed' ? <ChevronRightIcon size={10} /> : <ChevronDownIcon size={10} />}
        </span>
      ) : (
        <span className="drag-handle" aria-hidden="true">
          <DragIcon size={11} />
        </span>
      )}
      {drawsIcon(line) && <span className="icon" aria-hidden="true">{icon}</span>}
      {chip ? (
        <span className="label row-label">
          <span className={`row-chip is-${chip.tone}${chip.tone === 'element' && chip.unknown ? ' is-unknown' : ''}`} title={chip.title ?? undefined}>
            {chip.text}
          </span>
          {labelInput ?? (label && (
            <span className="row-name" title={note ? (note.value ?? '').trim() : undefined}>
              {label}
            </span>
          ))}
        </span>
      ) : (
        <span className="label" style={node.kind === 'text' ? { fontWeight: 400, fontStyle: 'italic' } : {}}>
          {label}
          {labelInput}
          {note && !labelInput && (
            <span className="node-note" title={(note.value ?? '').trim()}>
              {' / '}
              {noteLabel(note)}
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
      <span className="row-actions">
        {branchToggle && (
          <Tooltip content={branchToggle.label} side="bottom" align="end">
            <button
              type="button"
              className="ghost row-action"
              aria-label={branchToggle.label}
              tabIndex={-1}
              draggable={false}
              onClick={(e) => { e.stopPropagation(); setBranchCollapsed(branch, branchToggle.open); }}
              onDoubleClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
            >
              {branchToggle.open ? <CollapseVerticalIcon size={12} /> : <ExpandVerticalIcon size={12} />}
            </button>
          </Tooltip>
        )}
        <button
          type="button"
          className="ghost row-action row-menu"
          aria-label="Element actions"
          aria-haspopup="menu"
          tabIndex={-1}
          draggable={false}
          onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            openContextMenu(r.left, r.bottom + 2, node.id);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
        >
          ⠇
        </button>
      </span>
    </div>
  );
}

function SlotDivider({ name, indent }: { name: string; indent: number }) {
  return (
    <div
      className="slot-divider"
      role="separator"
      aria-label={`Slot: ${name}`}
      style={{ paddingLeft: 6 + indent * ROW_INDENT }}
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

const ROW_INDENT = 9;

function branchState(ids: readonly string[], folds: ReadonlyMap<string, Fold>): { open: boolean; label: string } {
  const open = ids.every((id) => folds.get(id) === 'open' || folds.get(id) === 'root');
  return { open, label: open ? 'Collapse this and everything inside' : 'Expand this and everything inside' };
}

function cardIndent(indent: number): CSSProperties & { '--row-indent': string } {
  return { '--row-indent': `${indent * ROW_INDENT}px` };
}

function iconOf(node: Node): React.ReactNode {
  switch (node.kind) {
    case 'text':
      return <TextIcon size={12} />;
    case 'comment':
      return <CommentIcon size={12} />;
    case 'raw':
    case 'raw-line':
    case 'expr':
      return <CodeIcon size={12} />;
    case 'chunk-group':
      return <FileIcon size={12} />;
    case 'map':
      return <RepeatIcon size={12} />;
    case 'cond':
      return <BranchIcon size={12} />;
    case 'branch':
      return <CornerIcon size={12} />;
    default:
      if (node.astroAsset) return astroAssetIcon(node.name ?? '', 14);
      return <ElementComponentIcon size={14} />;
  }
}
