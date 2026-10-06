import React, { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import CodeEditor from '../ui/CodeEditor.jsx';
import {
  ChevronDownIcon,
  MaximizeIcon,
  RestoreDockIcon,
} from '../icons/index.ts';
import { clampDockHeight } from '../bottomDockHeight.ts';
import ShortcutTooltip from '../shortcuts/ShortcutTooltip.tsx';
import { FloatingDelayGroup } from '../ui/Tooltip.tsx';
import {
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../shortcuts/tooltipTimings.ts';
import { isEditableInDock } from '../code-dock/codeDockBinding.ts';
import { confirmDialog } from '../ui/ConfirmDialog.jsx';
import type { EditTargetChrome } from '../code-dock/codeDockEditTarget.ts';

export interface CodeDockProps {
  open: boolean;
  fullscreen?: boolean | undefined;
  onToggleFullscreen?: (() => void) | undefined;
  onClose: () => void;
  height: number;
  onHeightChange: (height: number) => void;
  source?: string | undefined;
  format?: string | undefined;
  canvasSeq?: number | undefined;
  onApplySource?: ((source: string) => void) | undefined;
  editTarget?: EditTargetChrome | null | undefined;
}

export default function CodeDock({
  open,
  fullscreen = false,
  onToggleFullscreen,
  onClose,
  height,
  onHeightChange,
  source,
  format,
  canvasSeq = 0,
  onApplySource,
  editTarget = null,
}: CodeDockProps) {
  const [buffer, setBuffer] = useState<string | null>(null);
  const [loadedAtSeq, setLoadedAtSeq] = useState(canvasSeq);
  const [dragging, setDragging] = useState(false);

  const isDirty = buffer !== null;
  const isDirtyRef = useRef(false);
  isDirtyRef.current = isDirty;
  const canvasSeqRef = useRef(canvasSeq);
  canvasSeqRef.current = canvasSeq;

  // When source changes (page switch or post-Apply), reset the local buffer.
  useEffect(() => {
    setBuffer(null);
    setLoadedAtSeq(canvasSeqRef.current);
  }, [source]);

  const displayValue = buffer ?? source ?? '';

  const commit = useCallback(async () => {
    const current = buffer ?? source ?? '';
    if (canvasSeq > loadedAtSeq) {
      const ok = await confirmDialog({
        title: 'Apply source',
        body: 'Your canvas changes will be overwritten — apply anyway?',
        confirmLabel: 'Apply',
        danger: true,
      });
      if (!ok) return;
    }
    onApplySource?.(current);
    setBuffer(null);
    setLoadedAtSeq(canvasSeqRef.current);
  }, [buffer, source, canvasSeq, loadedAtSeq, onApplySource]);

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
        <span className="code-dock-title">{isDirty ? 'Code •' : 'Code'}</span>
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

      {editTarget ? (
        <div className="code-dock-edit-target" title={editTarget.path}>
          <span className="code-dock-edit-target-name">{editTarget.name}</span>
          <span className="code-dock-edit-target-path">{editTarget.path}</span>
        </div>
      ) : null}

      <div className="code-dock-panes">
        {!editable ? (
          <div className="code-dock-empty">Markdown files aren&apos;t supported in the code dock yet</div>
        ) : (
          <div className="code-dock-pane" style={{ flex: 1 }}>
            <div className="code-dock-pane-body">
              {/* codemirror-lang-astro evaluated: +~60 kB and a lezer
                  grammar build step; html covers tag/attr highlighting
                  adequately so the fallback is used here. */}
              <CodeEditor
                language="html"
                value={displayValue}
                onSave={commit}
                onChange={(next) => setBuffer(next)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
