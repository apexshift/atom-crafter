import React, { useState } from 'react';
import { useDomListener } from '../../../framework/index.ts';
import { isInTextField } from '../../../app/shortcutHost.ts';
import {
  CollapseVerticalIcon,
  CopyIcon,
  ExpandVerticalIcon,
  EyeIcon,
  EyeOffIcon,
  ExternalIcon,
  MoreIcon,
  PlusIcon,
  TrashIcon,
} from '../../../primitives/icons/index.ts';
import {
  VARIANT_NAMES,
  cancelRename,
  commitRename,
  cycleVariant,
  useRowPrototype,
  type RowVariant,
} from './structureRowPrototype.ts';
import './structure-row-prototype.css';

export type RowActionHandlers = {
  hidden: boolean;
  isComponent: boolean;
  onToggleHidden: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAddChild: () => void;
  onAddAfter: () => void;
  onOpenComponent: () => void;
  onMore: (x: number, y: number) => void;
  hasBranch: boolean;
  branchExpanded: boolean;
  onToggleBranch: () => void;
};

function act(fn: () => void) {
  return {
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      fn();
    },
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
    onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
    draggable: false,
  };
}

function Btn({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="proto-row-btn" aria-label={label} title={label} {...act(onPress)}>
      {children}
    </button>
  );
}

export function TrailingActions({ variant, h }: { variant: RowVariant; h: RowActionHandlers }) {
  if (variant === 'E') {
    return (
      <span className="proto-actions proto-actions-a proto-kebab">
        {h.hasBranch ? (
          <Btn label={h.branchExpanded ? 'Collapse this and everything inside' : 'Expand this and everything inside'} onPress={h.onToggleBranch}>
            {h.branchExpanded ? <CollapseVerticalIcon size={12} /> : <ExpandVerticalIcon size={12} />}
          </Btn>
        ) : null}
        <button
          type="button"
          className="proto-row-btn"
          aria-label="Element actions"
          title="Element actions"
          {...act(() => undefined)}
          onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            h.onMore(r.left, r.bottom + 2);
          }}
        >
          ⠇
        </button>
      </span>
    );
  }
  if (variant === 'A' || variant === 'D') {
    return (
      <span className="proto-actions proto-actions-a">
        {variant === 'D' && h.hasBranch ? (
          <Btn label={h.branchExpanded ? 'Collapse this and everything inside' : 'Expand this and everything inside'} onPress={h.onToggleBranch}>
            {h.branchExpanded ? <CollapseVerticalIcon size={12} /> : <ExpandVerticalIcon size={12} />}
          </Btn>
        ) : null}
        {h.isComponent ? <Btn label="Open component" onPress={h.onOpenComponent}><ExternalIcon size={12} /></Btn> : null}
        <Btn label={h.hidden ? 'Show' : 'Hide'} onPress={h.onToggleHidden}>{h.hidden ? <EyeOffIcon size={12} /> : <EyeIcon size={12} />}</Btn>
        <Btn label="Duplicate" onPress={h.onDuplicate}><CopyIcon size={12} /></Btn>
        <Btn label="Delete" onPress={h.onDelete}><TrashIcon size={12} /></Btn>
        <Btn label="Add child" onPress={h.onAddChild}><PlusIcon size={12} /></Btn>
      </span>
    );
  }
  if (variant === 'B') {
    return (
      <span className="proto-actions proto-actions-b">
        {h.hidden ? <span className="proto-hidden-flag" title="Hidden"><EyeOffIcon size={12} /></span> : null}
        <button
          type="button"
          className="proto-row-btn"
          aria-label="More actions"
          title="More actions"
          {...act(() => undefined)}
          onClick={(e) => {
            e.stopPropagation();
            h.onMore(e.clientX, e.clientY);
          }}
        >
          <MoreIcon size={12} />
        </button>
      </span>
    );
  }
  return (
    <span className={`proto-actions proto-actions-c ${h.hidden ? 'is-hidden' : ''}`}>
      <Btn label={h.hidden ? 'Show' : 'Hide'} onPress={h.onToggleHidden}>{h.hidden ? <EyeOffIcon size={12} /> : <EyeIcon size={12} />}</Btn>
    </span>
  );
}

export function LeadingGutter({ variant, h }: { variant: RowVariant; h: RowActionHandlers }) {
  if (variant !== 'C' || variant === 'C') return null;
  return (
    <span className={`proto-gutter ${h.hidden ? 'is-hidden' : ''}`}>
      <Btn label={h.hidden ? 'Show' : 'Hide'} onPress={h.onToggleHidden}>{h.hidden ? <EyeOffIcon size={12} /> : <EyeIcon size={12} />}</Btn>
      <span className="proto-gutter-more">
        <Btn label="Add child" onPress={h.onAddChild}><PlusIcon size={12} /></Btn>
        <Btn label="Duplicate" onPress={h.onDuplicate}><CopyIcon size={12} /></Btn>
        <Btn label="Delete" onPress={h.onDelete}><TrashIcon size={12} /></Btn>
        {h.isComponent ? <Btn label="Open component" onPress={h.onOpenComponent}><ExternalIcon size={12} /></Btn> : null}
      </span>
    </span>
  );
}

export function AddAfterPill({ depth, onAdd }: { depth: number; onAdd: () => void }) {
  return (
    <div className="proto-add-after" style={{ marginLeft: 6 + depth * 16 }}>
      <button type="button" className="proto-add-after-btn" aria-label="Add after" title="Add after" {...act(onAdd)}>
        <PlusIcon size={10} />
      </button>
    </div>
  );
}

export function RenameField({ id, initial, onCommit }: { id: string; initial: string; onCommit?: (text: string) => void }) {
  const done = (t: string) => {
    if (onCommit) {
      if (t.trim() !== initial.trim()) onCommit(t.trim());
      cancelRename();
    } else commitRename(id, t);
  };
  const [text, setText] = useState(initial);
  return (
    <input
      className="proto-rename"
      autoFocus
      value={text}
      placeholder="Label"
      onChange={(e) => setText(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') done(text);
        if (e.key === 'Escape') cancelRename();
      }}
      onBlur={() => done(text)}
    />
  );
}

export function PrototypeSwitcher() {
  const { variant, toast } = useRowPrototype();
  useDomListener(
    () => window,
    'keydown',
    (event) => {
      const e = event as KeyboardEvent;
      if (!e.altKey || isInTextField(e.target)) return;
      if (e.key === 'ArrowLeft') cycleVariant(-1);
      else if (e.key === 'ArrowRight') cycleVariant(1);
      else return;
      e.preventDefault();
    },
  );
  if (import.meta.env.PROD) return null;
  return (
    <>
      {toast ? <div className="proto-toast" role="status">{toast}</div> : null}
      <div className="proto-switcher" role="group" aria-label="Structure row prototype">
        <button type="button" aria-label="Previous variant" onClick={() => cycleVariant(-1)}>‹</button>
        <span>
          PROTOTYPE {variant} ({VARIANT_NAMES[variant]}) · ⌥←/⌥→
        </span>
        <button type="button" aria-label="Next variant" onClick={() => cycleVariant(1)}>›</button>
      </div>
    </>
  );
}
