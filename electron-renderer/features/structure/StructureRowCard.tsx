import React, { useRef } from 'react';
import { DND } from '../../../shared/canvasProtocol.ts';
import { useExternalSync, useFocusOnMount } from '../../framework/index.ts';
import { setDrag, clearDrag } from '../../client/drag/dragState.js';
import type { PseudoElementScope } from '../../client/selection/useSelectionStore.ts';
import type { MoveTarget, Node } from '../../../engine/page/pageModel.js';
import { nameOf } from '../../../engine/page/node.js';
import {
  astroAssetIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CodeIcon,
  CommentIcon,
  CornerIcon,
  ElementComponentIcon,
  FileIcon,
  LayoutIcon,
  MoreIcon,
  RepeatIcon,
  BranchIcon,
  TextIcon,
} from '../../primitives/icons/index.ts';
import Tooltip from '../../primitives/ui/Tooltip.tsx';
import { CHANGE_TAG_DISABLED_HINT } from './elementMenu.ts';
import { StructureRowMarkers } from './StructureRowMarkers.tsx';
import StructureRowStripe from './StructureRowStripe.tsx';
import { stripeTooltip, type StructureChip, type StructureRow, type StructureRowIcon } from './rowList.ts';

export type StructureRowCardCtx = {
  selected: boolean;
  empty?: boolean | undefined;
  cssHidden?: boolean | undefined;
  inert?: boolean | undefined;
  isDropInto: boolean;
  dropPlace?: 'before' | 'inside' | 'after' | null;
  node: Node | null;
  onSelect: (id: string, pseudo?: PseudoElementScope, mods?: { shiftKey?: boolean; metaKey?: boolean; rowKey?: string }) => void;
  onHoverNode?: ((id: string | null) => void) | undefined;
  toggleCollapse: (node: Node, subtree?: boolean) => void;
  openContextMenu: (x: number, y: number, row: StructureRow) => void;
  openChangeTag: (x: number, y: number, nodeId: string) => void;
  canHostChildren: boolean;
  acceptsDrag: boolean;
  isDndPayload: (e: React.DragEvent) => boolean;
  setDropTarget: (target: { intoId: string } | { parentId: string | null; index: number; slot?: string | null } | null) => void;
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

function TagChip({
  chip,
  selected,
  onChangeTag,
}: {
  chip: StructureChip;
  selected: boolean;
  onChangeTag?: ((x: number, y: number) => void) | undefined;
}) {
  const className = `structure-chip tone-${chip.tone}${selected ? ' is-filled' : ''}${chip.italic ? ' is-italic' : ''}${chip.disabled ? ' is-disabled' : ''}`;
  if (chip.disabled) {
    return (
      <Tooltip content={CHANGE_TAG_DISABLED_HINT} side="top" align="center">
        <span className={className} aria-disabled="true">
          {chip.text}
        </span>
      </Tooltip>
    );
  }
  if (onChangeTag && chip.tone === 'element') {
    return (
      <button
        type="button"
        className={className}
        title={chip.title}
        aria-label={`Change ${chip.title} to…`}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          onChangeTag(rect.left, rect.bottom);
        }}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        {chip.text}
      </button>
    );
  }
  return (
    <span className={className} title={chip.title}>
      {chip.text}
    </span>
  );
}

function canRenameNode(node: Node | null, row: StructureRow): boolean {
  if (!node || row.pseudo || node.id === 'layout') return false;
  return node.kind === 'element' || node.kind === 'component';
}

function LabelRenameField({
  value,
  onChange,
  onCommit,
  onCancel,
}: {
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const skipped = useRef(false);
  useFocusOnMount(inputRef, { select: true });
  return (
    <input
      ref={inputRef}
      className="label-input"
      size={1}
      aria-label="Layer label"
      value={value}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          skipped.current = true;
          onCommit();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          skipped.current = true;
          onCancel();
        }
      }}
      onBlur={() => {
        if (!skipped.current) onCommit();
      }}
    />
  );
}

function rowIcon(icon: StructureRowIcon, node: Node | null): React.ReactNode {
  switch (icon) {
    case 'none':
      return null;
    case 'cube':
      return <ElementComponentIcon size={14} />;
    case 'text':
      return <TextIcon size={12} />;
    case 'comment':
      return <CommentIcon size={12} />;
    case 'code':
      return <CodeIcon size={12} />;
    case 'repeat':
      return <RepeatIcon size={12} />;
    case 'branch':
      return <BranchIcon size={12} />;
    case 'corner':
      return <CornerIcon size={12} />;
    case 'file':
      return <FileIcon size={12} />;
    case 'layout':
      return <LayoutIcon size={13} />;
    case 'image':
      return astroAssetIcon(nameOf(node) ?? '', 14);
    default: {
      const _exhaustive: never = icon;
      void _exhaustive;
      return null;
    }
  }
}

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

  const face = row.label || row.chip?.title || row.kind;
  const renaming = !!ctx.renaming;
  const lane = row.kind === 'slot' || row.kind === 'undeclared';
  const draggable =
    !ctx.searching &&
    !renaming &&
    !lane &&
    row.kind !== 'pseudo' &&
    row.kind !== 'chunk-group' &&
    row.kind !== 'branch';
  const renameable = canRenameNode(ctx.node, row);
  const cssHidden = !!ctx.cssHidden && !row.siteHidden && !row.canvasHidden;

  return (
    <div
      ref={rowRef}
      data-node-id={row.nodeId}
      data-depth={row.depth}
      data-pseudo={row.pseudo ?? undefined}
      data-pseudo-for={row.pseudo ? row.nodeId : undefined}
      className={`structure-node${row.isRoot ? ' is-root' : ''}${selected ? ' selected' : ''}${row.kind === 'layout' ? ' layout-node' : ''}${row.kind === 'component' ? ' is-component' : ''}${row.kind === 'map' ? ' is-map' : ''}${lane ? ' structure-lane-head' : ''}${row.siteHidden || row.canvasHidden ? ' is-dimmed' : ''}${row.searchHit === 'match' ? ' is-search-match' : ''}${row.searchHit === 'dim' ? ' is-search-dim' : ''} structure-guided`}
      data-stripe={row.stripe.kind === 'none' ? undefined : row.stripe.kind}
      data-search-hit={row.searchHit ?? undefined}
      aria-description={row.stripe.kind === 'none' ? undefined : stripeTooltip(row.stripe)}
      role="treeitem"
      aria-selected={selected}
      aria-expanded={row.hasKids ? !row.collapsed : undefined}
      aria-level={row.ariaLevel}
      tabIndex={selected ? 0 : -1}
      draggable={draggable}
      data-drop-place={ctx.isDropInto ? (ctx.dropPlace ?? 'inside') : undefined}
      style={ctx.isDropInto ? { borderColor: 'var(--structure-card-selected-border)', background: 'var(--color-info-bg)' } : undefined}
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
        if (row.kind === 'slot' && ctx.acceptsDrag && ctx.isDndPayload(e)) {
          e.preventDefault();
          e.stopPropagation();
          ctx.setDropTarget({ intoId: row.key });
          return;
        }
        if (ctx.canHostChildren && ctx.acceptsDrag && ctx.isDndPayload(e)) {
          e.preventDefault();
          e.stopPropagation();
          ctx.setDropTarget({ intoId: row.nodeId });
        }
      }}
      onDrop={(e) => {
        if (ctx.searching || row.kind === 'pseudo' || row.kind === 'undeclared') {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (row.kind === 'slot') {
          ctx.performDrop(e, {
            parentId: ctx.dropHostId,
            index: row.trailingDropIndex,
            slot: row.slot === 'default' ? null : row.slot,
          });
          return;
        }
        if (ctx.canHostChildren && ctx.acceptsDrag) {
          ctx.performDrop(e, { parentId: ctx.dropHostId, index: ctx.dropChildCount });
        }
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
      {row.expandable ? (
        <span
          className="drag-handle row-hover"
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
      ) : (
        <span className="drag-handle is-spacer" aria-hidden="true" />
      )}
      {row.icon !== 'none' ? (
        <span className="icon" aria-hidden="true">{rowIcon(row.icon, ctx.node)}</span>
      ) : null}
      {row.box === 'layout' || row.box === 'component' ? <span className="structure-box-kind">{row.box === 'layout' ? 'Layout' : 'Component'}</span> : null}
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
        <button
          type="button"
          className="ghost row-action row-hover"
          aria-label={`Open menu for ${face}`}
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            ctx.openContextMenu(rect.left, rect.bottom, row);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          draggable={false}
        >
          <MoreIcon size={13} />
        </button>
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
