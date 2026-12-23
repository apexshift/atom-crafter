import React, { useRef } from 'react';
import { useFocusOnMount } from '../../framework/index.ts';
import { nameOf } from '../../../engine/page/node.js';
import type { Node } from '../../../engine/page/pageModel.js';
import {
  astroAssetIcon,
  BranchIcon,
  CodeIcon,
  CommentIcon,
  CornerIcon,
  ElementComponentIcon,
  FileIcon,
  LayoutIcon,
  RepeatIcon,
  TextIcon,
} from '../../primitives/icons/index.ts';
import Tooltip from '../../primitives/ui/Tooltip.tsx';
import { CHANGE_TAG_DISABLED_HINT } from './elementMenu.ts';
import type { StructureChip, StructureRow, StructureRowIcon } from './rowList.ts';

export function canRenameNode(node: Node | null, row: StructureRow): boolean {
  if (!node || row.pseudo || node.id === 'layout') return false;
  return node.kind === 'element' || node.kind === 'component';
}

export function TagChip({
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

export function LabelRenameField({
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

export function rowIcon(icon: StructureRowIcon, node: Node | null): React.ReactNode {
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
