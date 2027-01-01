import React, { useRef } from 'react';
import { DND } from '../../../shared/canvasProtocol.ts';
import { useExternalSync } from '../../framework/index.ts';
import { setDrag, clearDrag } from '../../client/drag/dragState.js';
import type { PseudoElementScope } from '../../client/selection/useSelectionStore.ts';
import type { MoveTarget, Node } from '../../../engine/page/pageModel.js';
import { nameOf } from '../../../engine/page/node.js';
import { ChevronDownIcon, ChevronRightIcon } from '../../primitives/icons/index.ts';
import { StructureRowActions } from './StructureRowActions.tsx';
import { StructureRowMarkers } from './StructureRowMarkers.tsx';
import { canRenameNode, LabelRenameField, rowIcon, TagChip } from './StructureRowParts.tsx';
import StructureRowStripe from './StructureRowStripe.tsx';
import { dropTargetForZone, zoneFromPointer, type StructureDropHit } from './rowGeometry.ts';
import { stripeTooltip, type StructureRow } from './rowList.ts';

export type StructureRowCardCtx = {
  selected: boolean;
  empty?: boolean | undefined;
  cssHidden?: boolean | undefined;
  inert?: boolean | undefined;
  isDropInto: boolean;
  dropPlace?: 'before' | 'inside' | 'after' | null;
  dropValid?: boolean | undefined;
  afterDropIndex: number;
  acceptsParentDrag: boolean;
  node: Node | null;
  onSelect: (id: string, pseudo?: PseudoElementScope, mods?: { shiftKey?: boolean; metaKey?: boolean; rowKey?: string }) => void;
  onHoverNode?: ((id: string | null) => void) | undefined;
  toggleCollapse: (node: Node, subtree?: boolean) => void;
  openContextMenu: (x: number, y: number, row: StructureRow) => void;
  openChangeTag: (x: number, y: number, nodeId: string) => void;
  canHostChildren: boolean;
  acceptsDrag: boolean;
  isDndPayload: (e: React.DragEvent) => boolean;
  setDropTarget: (target: StructureDropHit | null) => void;
  performDrop: (e: React.DragEvent, target: MoveTarget) => void;
  dropHostId: string;
  dropChildCount: number;
  renaming?: boolean;
  renameDraft?: string;
  onRenameDraft?: (value: string) => void;
  onRenameCommit?: () => void;
  onRenameCancel?: () => void;
  onStartRename?: (nodeId: string) => void;
  onSetHidden?: ((nodeId: string, hidden: boolean) => void) | undefined;
  onShowOnCanvas?: ((nodeId: string) => void) | undefined;
  onMoveInlineToElementClass?: ((nodeId: string) => void) | undefined;
  searching?: boolean;
};

export default function StructureRowCard({
  row,
  ctx,
}: {
  row: StructureRow;
  ctx: StructureRowCardCtx;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const selected = ctx.selected;
  useExternalSync(() => {
    if (selected && !row.pseudo) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selected, row.pseudo, row.key]);

  const renaming = !!ctx.renaming;
  const lane = row.kind === 'slot' || row.kind === 'undeclared';
  const hostBox = row.box === 'layout' || row.box === 'component';
  const hostName = row.box === 'component' ? (row.chip?.title ?? row.label) : row.label;
  const face = lane ? `Slot / ${row.slot ?? row.label}` : row.label || row.chip?.title || row.kind;
  const draggable =
    !ctx.searching &&
    !renaming &&
    !lane &&
    row.kind !== 'pseudo' &&
    row.kind !== 'chunk-group' &&
    row.kind !== 'branch';
  const renameable = canRenameNode(ctx.node, row);
  const cssHidden = !!ctx.cssHidden && !row.siteHidden && !row.canvasHidden;
  const slotField = row.slot === 'default' ? { slot: null } : row.slot ? { slot: row.slot } : {};
  const indentStyle: React.CSSProperties & { '--structure-indent': string } = {
    '--structure-indent': `${row.indentPx}px`,
  };

  return (
    <div
      ref={rowRef}
      data-node-id={row.nodeId}
      data-depth={row.depth}
      data-pseudo={row.pseudo ?? undefined}
      data-pseudo-for={row.pseudo ? row.nodeId : undefined}
      className={`structure-node${row.isRoot ? ' is-root' : ''}${selected ? ' selected' : ''}${row.kind === 'layout' ? ' layout-node' : ''}${row.kind === 'component' ? ' is-component' : ''}${row.kind === 'map' ? ' is-map' : ''}${lane ? ' structure-lane-head' : ''}${row.kind === 'undeclared' ? ' is-undeclared' : ''}${row.siteHidden || row.canvasHidden ? ' is-dimmed' : ''}${row.searchHit === 'match' ? ' is-search-match' : ''}${row.searchHit === 'dim' ? ' is-search-dim' : ''} structure-guided`}
      data-stripe={row.stripe.kind === 'none' ? undefined : row.stripe.kind}
      data-search-hit={row.searchHit ?? undefined}
      aria-description={row.stripe.kind === 'none' ? undefined : stripeTooltip(row.stripe)}
      role="treeitem"
      aria-selected={selected}
      aria-expanded={row.hasKids ? !row.collapsed : undefined}
      aria-level={row.ariaLevel}
      tabIndex={selected ? 0 : -1}
      draggable={draggable}
      data-drop-place={ctx.dropPlace ?? undefined}
      data-drop-ok={ctx.dropPlace ? (ctx.dropValid === false ? 'false' : 'true') : undefined}
      style={indentStyle}
      onDragStart={(e) => {
        if (!draggable || !ctx.node) return;
        e.stopPropagation();
        e.dataTransfer.setData(DND.node, row.nodeId);
        e.dataTransfer.effectAllowed = 'move';
        setDrag({ kind: 'node', id: row.nodeId, nodeKind: ctx.node.kind, tag: nameOf(ctx.node) ?? '' });
      }}
      onDragEnd={clearDrag}
      onDragOver={(e) => {
        if (ctx.searching || row.kind === 'pseudo' || row.kind === 'undeclared') {
          e.stopPropagation();
          return;
        }
        if (!ctx.isDndPayload(e)) return;
        e.preventDefault();
        e.stopPropagation();
        if (row.kind === 'slot') {
          ctx.setDropTarget({ intoId: row.key, place: 'inside', valid: ctx.acceptsDrag });
          return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const zone = zoneFromPointer(e.clientY, rect.top, rect.height, ctx.canHostChildren);
        if (zone === 'inside') {
          ctx.setDropTarget({ intoId: row.nodeId, place: 'inside', valid: ctx.acceptsDrag });
          return;
        }
        ctx.setDropTarget({
          parentId: row.dropParentId,
          index: zone === 'before' ? row.dropIndex : ctx.afterDropIndex,
          place: zone,
          valid: ctx.acceptsParentDrag,
          rowKey: row.key,
          ...slotField,
        });
      }}
      onDrop={(e) => {
        if (ctx.searching || row.kind === 'pseudo' || row.kind === 'undeclared') {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (row.kind === 'slot') {
          if (!ctx.acceptsDrag) {
            e.preventDefault();
            e.stopPropagation();
            ctx.setDropTarget(null);
            return;
          }
          ctx.performDrop(e, {
            parentId: ctx.dropHostId,
            index: row.trailingDropIndex,
            slot: row.slot === 'default' ? null : row.slot,
          });
          return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const zone = zoneFromPointer(e.clientY, rect.top, rect.height, ctx.canHostChildren);
        const allowed = zone === 'inside' ? ctx.acceptsDrag : ctx.acceptsParentDrag;
        if (!allowed) {
          e.preventDefault();
          e.stopPropagation();
          ctx.setDropTarget(null);
          return;
        }
        ctx.performDrop(e, dropTargetForZone(zone, row, ctx.afterDropIndex, ctx.dropHostId, ctx.dropChildCount));
      }}
      onClick={(e) => {
        e.stopPropagation();
        e.currentTarget.focus();
        ctx.onSelect(row.nodeId, row.pseudo, { shiftKey: e.shiftKey, metaKey: e.metaKey || e.ctrlKey, rowKey: row.key });
      }}
      onDoubleClick={(e) => {
        if (!renameable || !ctx.onStartRename) return;
        e.stopPropagation();
        ctx.onSelect(row.nodeId, row.pseudo);
        ctx.onStartRename(row.nodeId);
      }}
      onMouseEnter={() => ctx.onHoverNode?.(row.nodeId)}
      onMouseLeave={() => ctx.onHoverNode?.(null)}
      onContextMenu={(e) => {
        if (row.kind === 'pseudo') return;
        e.preventDefault();
        e.stopPropagation();
        ctx.openContextMenu(e.clientX, e.clientY, row);
      }}
    >
      {row.stripe.kind !== 'none' ? <StructureRowStripe stripe={row.stripe} onMoveInline={row.stripe.kind === 'inline' ? () => ctx.onMoveInlineToElementClass?.(row.nodeId) : undefined} /> : null}
      {ctx.dropPlace === 'before' || ctx.dropPlace === 'after' ? (
        <span className={`structure-zone-line is-${ctx.dropPlace}${ctx.dropValid === false ? ' is-invalid' : ''}`} />
      ) : null}
      {row.expandable ? (
        <span
          className="drag-handle"
          role="button"
          tabIndex={-1}
          aria-label={row.collapsed ? `Expand ${face}` : `Collapse ${face}`}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (ctx.node) ctx.toggleCollapse(ctx.node, e.altKey);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.stopPropagation();
              e.preventDefault();
              if (ctx.node) ctx.toggleCollapse(ctx.node, e.altKey);
            }
          }}
        >
          {row.collapsed ? <ChevronRightIcon size={10} /> : <ChevronDownIcon size={10} />}
        </span>
      ) : null}
      {row.icon !== 'none' ? (
        <span className="icon" aria-hidden="true">{rowIcon(row.icon, ctx.node)}</span>
      ) : null}
      {lane ? (
        <>
          <span className="structure-box-kind">Slot</span>
          <span className="label">{` / ${row.slot ?? row.label}`}</span>
        </>
      ) : hostBox ? (
        <>
          <span className="structure-box-kind">{row.box === 'layout' ? 'Layout' : 'Component'}</span>
          {renaming ? (
            <LabelRenameField
              value={ctx.renameDraft ?? ''}
              onChange={(value) => ctx.onRenameDraft?.(value)}
              onCommit={() => ctx.onRenameCommit?.()}
              onCancel={() => ctx.onRenameCancel?.()}
            />
          ) : row.box === 'component' && row.labelled ? (
            <span className="structure-host-note">{row.label}</span>
          ) : null}
          <span className="label">{hostName}</span>
        </>
      ) : (
      <span className="structure-face">
      {row.chip ? (
        <TagChip
          chip={row.chip}
          selected={selected}
          onChangeTag={
            row.chip.disabled
              ? undefined
              : (x, y) => ctx.openChangeTag(x, y, row.nodeId)
          }
        />
      ) : null}
      {renaming ? (
        <LabelRenameField
          value={ctx.renameDraft ?? ''}
          onChange={(value) => ctx.onRenameDraft?.(value)}
          onCommit={() => ctx.onRenameCommit?.()}
          onCancel={() => ctx.onRenameCancel?.()}
        />
      ) : (
        <span className="label" style={row.labelItalic ? { fontWeight: 400, fontStyle: 'italic' } : undefined}>
          {row.label}
        </span>
      )}
      </span>
      )}
      {row.hint ? (
        <span
          className={`prop-preview${row.hint === 'Empty, drop here' ? ' is-empty-slot' : ''}`}
          title={row.box === 'layout' || row.box === 'component' ? `Imported from ${row.hint}.astro` : undefined}
        >
          {row.hint}
        </span>
      ) : null}
      {row.island ? (
        <span
          className="island-badge"
          aria-label={`Astro Island: client:${row.island}`}
          title={`client:${row.island}`}
        >
          <span aria-hidden="true">{row.island}</span>
        </span>
      ) : null}
      {row.kind !== 'pseudo' && row.kind !== 'undeclared' ? (
        <StructureRowActions
          row={row}
          node={ctx.node}
          toggleCollapse={ctx.toggleCollapse}
          openContextMenu={ctx.openContextMenu}
        />
      ) : null}
      <StructureRowMarkers
        row={row}
        empty={!!ctx.empty}
        cssHidden={cssHidden}
        inert={!!ctx.inert}
        onShowElement={(nodeId) => ctx.onSetHidden?.(nodeId, false)}
        onShowOnCanvas={ctx.onShowOnCanvas}
      />
    </div>
  );
}
