import React, { useRef, useState } from 'react';
import { useBeforePaint, useDomListener, useFocusOnMount } from '../../framework/index.ts';
import { isClassIdentifier } from '../../../shared/classRename.ts';
import { isElementClass } from '../../../shared/elementClass.ts';
import Tooltip from '../../primitives/ui/Tooltip.tsx';
import ChangeLayoutList from './ChangeLayoutList.tsx';
import ChangeTagList from './ChangeTagList.tsx';
import {
  groupedMenuItems,
  menuTitle,
  moveArrow,
  type ElementMenuAction,
  type ElementMenuItem,
} from './elementMenu.ts';
import type { LayoutMenuChoice } from './layoutMenu.ts';

export type ElementMenuPos = { x: number; y: number; nodeId: string };

export default function ElementMenu({
  pos,
  view,
  headerTag,
  headerLabel,
  items,
  layouts,
  currentLayout,
  onClose,
  onAction,
  onPickTag,
  onPickLayout,
  onMove,
}: {
  pos: ElementMenuPos;
  view: 'menu' | 'change-tag' | 'change-layout';
  headerTag: string;
  headerLabel: string;
  items: readonly ElementMenuItem[];
  layouts?: readonly LayoutMenuChoice[];
  currentLayout?: string;
  onClose: () => void;
  onAction: (action: ElementMenuAction) => void;
  onPickTag: (tag: string) => void;
  onPickLayout?: (name: string) => void;
  onMove: (className: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [naming, setNaming] = useState(false);

  useDomListener(() => document, 'mousedown', (e) => {
    if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) onClose();
  });
  // widget-local: Escape closes the element menu.
  useDomListener(() => document, 'keydown', (e) => {
    if (e instanceof KeyboardEvent && e.key === 'Escape') onClose();
  });
  useDomListener(() => window, 'scroll', (e) => {
    if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
    onClose();
  }, { capture: true });
  useDomListener(() => window, 'resize', onClose);

  useBeforePaint(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(pos.x, window.innerWidth - width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(pos.y, window.innerHeight - height - 8))}px`;
  }, [pos.x, pos.y, view, naming, items, headerTag, headerLabel]);

  const title = view === 'change-tag' && headerTag
    ? `Change ${headerTag} to…`
    : view === 'change-layout'
      ? 'Change layout'
      : menuTitle(headerTag, headerLabel);

  return (
    <div
      ref={ref}
      className="ctx-menu structure-menu"
      role="menu"
      aria-label={title}
      style={{ left: pos.x, top: pos.y }}
    >
      <div className="ctx-menu-head">
        {headerTag ? <span className="ctx-menu-tag">{headerTag}</span> : null}
        {headerTag && headerLabel ? <span className="ctx-menu-sep" aria-hidden="true">·</span> : null}
        {headerLabel ? <span className="ctx-menu-label">{headerLabel}</span> : null}
      </div>
      {view === 'change-tag' ? (
        <ChangeTagList tag={headerTag} onPick={onPickTag} />
      ) : view === 'change-layout' ? (
        <ChangeLayoutList
          layouts={layouts ?? []}
          current={currentLayout ?? ''}
          onPick={(name) => onPickLayout?.(name)}
        />
      ) : (
        groupedMenuItems(items).map((entry, index) => (
          <div key={entry.group} data-menu-group={entry.group}>
            {index > 0 ? <div className="ctx-divider" role="separator" /> : null}
            {entry.group === 'move' ? (
              <MoveRow items={entry.items} onAction={onAction} />
            ) : (
              entry.items.map((item) => (
                item.action === 'move-to-class' && naming ? (
                  <MoveClassField key={item.action} onSubmit={onMove} />
                ) : (
                  <MenuEntry key={item.action} item={item} onAction={onAction} onName={() => setNaming(true)} />
                )
              ))
            )}
          </div>
        ))
      )}
    </div>
  );
}

function MoveRow({
  items,
  onAction,
}: {
  items: readonly ElementMenuItem[];
  onAction: (action: ElementMenuAction) => void;
}) {
  return (
    <div className="ctx-menu-item ctx-menu-move" role="group" aria-label="Move">
      <span>Move</span>
      <span className="ctx-menu-move-btns">
        {items.map((item) => {
          const arrow = moveArrow(item.action) ?? item.label;
          const button = (
            <button
              key={item.action}
              type="button"
              role="menuitem"
              className={`ctx-menu-move-btn${item.disabled ? ' disabled' : ''}`}
              disabled={item.disabled}
              aria-disabled={item.disabled}
              aria-label={item.label}
              title={item.tooltip ?? item.shortcut}
              onClick={() => {
                if (item.disabled) return;
                onAction(item.action);
              }}
            >
              {arrow}
            </button>
          );
          if (!item.disabled || !item.tooltip) return button;
          return (
            <Tooltip key={item.action} content={item.tooltip} side="top">
              <span>{button}</span>
            </Tooltip>
          );
        })}
      </span>
    </div>
  );
}

function MenuEntry({
  item,
  onAction,
  onName,
}: {
  item: ElementMenuItem;
  onAction: (action: ElementMenuAction) => void;
  onName: () => void;
}) {
  const button = (
    <button
      type="button"
      role="menuitem"
      className={`ctx-menu-item${item.disabled ? ' disabled' : ''}`}
      disabled={item.disabled}
      aria-disabled={item.disabled}
      aria-haspopup={item.hasPopup ? 'menu' : undefined}
      title={item.tooltip}
      onClick={() => {
        if (item.disabled) return;
        if (item.action === 'move-to-class') {
          onName();
          return;
        }
        onAction(item.action);
      }}
    >
      <span>{item.label}</span>
      {item.shortcut ? <span className="ctx-shortcut" aria-hidden="true">{item.shortcut}</span> : null}
    </button>
  );
  if (!item.disabled || !item.tooltip) return button;
  return (
    <Tooltip content={item.tooltip} side="left">
      <span style={{ display: 'block' }}>{button}</span>
    </Tooltip>
  );
}

function MoveClassField({ onSubmit }: { onSubmit: (className: string) => void }) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusOnMount(inputRef);
  const next = draft.trim().replace(/^\./, '');
  const invalid = Boolean(next) && (!isClassIdentifier(next) || isElementClass(next));
  return (
    <div className="ctx-menu-item">
      <input
        ref={inputRef}
        className="u-input"
        aria-label="Class to move styles to"
        aria-invalid={invalid ? true : undefined}
        value={draft}
        spellCheck={false}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (!next || invalid) return;
            onSubmit(next);
          } else if (event.key === 'Escape') {
            event.stopPropagation();
          }
        }}
      />
    </div>
  );
}
