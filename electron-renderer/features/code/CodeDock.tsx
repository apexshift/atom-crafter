import './CodeDock.css';
import React, { useState, type PointerEvent as ReactPointerEvent } from 'react';
import CodeEditor from '../../primitives/ui/CodeEditor.jsx';
import {
  ChevronDownIcon,
  MaximizeIcon,
  RestoreDockIcon,
} from '../../primitives/icons/index.ts';
import { clampDockHeight } from '../../app/bottomDockHeight.ts';
import ShortcutTooltip from '../../primitives/shortcuts/ShortcutTooltip.tsx';
import { FloatingDelayGroup } from '../../primitives/ui/Tooltip.tsx';
import {
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../../primitives/ui/tooltipTimings.ts';
import { isEditableInDock } from './codeDockBinding.ts';
import { confirmDialog } from '../../primitives/ui/ConfirmDialog.jsx';
import { useDockBuffer } from './useDockBuffer.ts';
import type { EditTargetChrome } from './codeDockEditTarget.ts';

export interface CodeDockProps {
  open: boolean;
  fullscreen?: boolean | undefined;
  onToggleFullscreen?: (() => void) | undefined;
  onClose: () => void;
  height: number;
  onHeightChange: (height: number) => void;
  source?: string | undefined;
  /** The open page's path; switching page drops unapplied dock edits. */
  docKey?: string | undefined;
  format?: string | undefined;
  canvasSeq?: number | undefined;
  onApplySource?: ((source: string) => void) | undefined;
  editTarget?: EditTargetChrome | null | undefined;
  onImportClick?: ((path: string) => void) | undefined;
}

export default function CodeDock({
  open,
  fullscreen = false,
  onToggleFullscreen,
  onClose,
  height,
  onHeightChange,
  source,
  docKey = '',
  format,
  canvasSeq = 0,
  onApplySource,
  editTarget = null,
  onImportClick,
}: CodeDockProps) {
  const [dragging, setDragging] = useState(false);
  // Clean: the dock shows the page as it is now. Dirty: the user's edits,
  // kept across tree saves, with Apply warning if the page moved on (#758).
  const dock = useDockBuffer({ docKey, source: source ?? '', canvasSeq });
  const isDirty = dock.isDirty;

  const commit = async () => {
    // Nothing typed, nothing to apply. Writing the clean source back could
    // undo a canvas edit whose save is still pending.
    if (!isDirty) return;
    const current = dock.value;
    if (dock.hasConflict) {
      const ok = await confirmDialog({
        title: 'Apply source',
        body: 'The page changed since you started editing here. Apply anyway and overwrite it?',
        confirmLabel: 'Apply',
        danger: true,
      });
      if (!ok) return;
    }
    onApplySource?.(current);
    dock.clear();
  };

  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = height;
    setDragging(true);
    const onMove = (ev: PointerEvent) =>
      onHeightChange(clampDockHeight(startHeight + (startY - ev.clientY), window.innerHeight));
    const onUp = (ev: PointerEvent) => {
      onMove(ev);
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const editable = isEditableInDock(format);

  return (
    <div
      className={`code-dock ${open ? 'on' : ''} ${dragging ? 'dragging' : ''} ${open && fullscreen ? 'is-fullscreen' : ''}`}
      style={open && fullscreen ? undefined : { height: open ? height : 0 }}
    >
      {fullscreen ? null : (
        <div
          className={`term-resize ${dragging ? 'on' : ''}`}
          onPointerDown={onHandleDown}
          title="Drag to resize"
        />
      )}

      <div className="code-dock-bar">
        <span className="code-dock-title">{isDirty && !editTarget ? 'Code •' : 'Code'}</span>
        {editTarget ? (
          <div className="code-dock-file-chip" data-kind={editTarget.kind}>
            <span className="code-dock-file-chip-name">{editTarget.name}{isDirty ? ' •' : ''}</span>
            <span className="code-dock-file-chip-path">{editTarget.path}</span>
          </div>
        ) : null}
        <span className="spacer" />
        <FloatingDelayGroup
          delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
          timeoutMs={TOOLTIP_WARMUP_MS}
        >
          {isDirty ? (
            <button
              type="button"
              className="ghost code-dock-apply"
              onClick={commit}
            >
              Apply
            </button>
          ) : null}
          <ShortcutTooltip commandId="toggleCodeFullscreen" label={fullscreen ? 'Restore Dock' : 'Full Screen'} side="bottom">
            <button
              type="button"
              className="ghost"
              aria-label={fullscreen ? 'Restore Dock' : 'Full Screen'}
              onClick={() => onToggleFullscreen?.()}
            >
              {fullscreen ? <RestoreDockIcon size={13} /> : <MaximizeIcon size={13} />}
            </button>
          </ShortcutTooltip>
          <ShortcutTooltip commandId="toggleCodeDock" label="Hide Code" side="bottom">
            <button type="button" className="ghost" aria-label="Hide Code" onClick={onClose}>
              <ChevronDownIcon size={13} />
            </button>
          </ShortcutTooltip>
        </FloatingDelayGroup>
      </div>

      <div className="code-dock-panes">
        {!editable ? (
          <div className="code-dock-empty">Markdown files aren&apos;t supported in the code dock yet</div>
        ) : (
          <div className="code-dock-pane" style={{ flex: 1 }}>
            <div className="code-dock-pane-body">
              <CodeEditor
                language="astro"
                value={dock.value}
                onSave={commit}
                onChange={dock.edit}
                onImportClick={onImportClick}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
