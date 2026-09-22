import React, { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import CodeEditor from '../ui/CodeEditor.jsx';
import {
  ChevronDownIcon,
  LayoutIcon,
  MaximizeIcon,
  PanelCollapseIcon,
  RestoreDockIcon,
} from '../icons/index.ts';
import { clampDockHeight } from '../bottomDockHeight.ts';
import ShortcutTooltip from '../shortcuts/ShortcutTooltip.tsx';
import { FloatingDelayGroup } from '../shortcuts/Tooltip.tsx';
import {
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../shortcuts/tooltipTimings.ts';
import {
  ALL_PANES,
  collapsePane,
  expandPane,
  isOpen,
  isSolo,
  localAccordionStore,
  nudgePane,
  readAccordion,
  toggleMaximize,
  writeAccordion,
  type AccordionState,
  type DockPaneId,
} from '../code-dock/codeDockAccordion.ts';
import {
  paneViews,
  resolveRawTarget,
  routeSelectionToPane,
  type ApplyResult,
  type DockSelection,
  type PaneView,
  type TemplateCodec,
} from '../code-dock/codeDockBinding.ts';
import type { PageModel } from '../page/pageModel';
import type { EditTargetChrome } from '../code-dock/codeDockEditTarget.ts';

// Bottom code dock: Frontmatter / HTML / CSS / JavaScript accordion sharing
// the terminal's slot. All four panes are live CodeMirror via the binding.

const PANE_LABELS: Record<DockPaneId, string> = {
  frontmatter: 'Frontmatter',
  html: 'HTML',
  css: 'CSS',
  js: 'JavaScript',
};

const PANE_LANG: Record<DockPaneId, string> = {
  frontmatter: 'javascript',
  html: 'html',
  css: 'css',
  js: 'javascript',
};

const accordionStore = localAccordionStore();

export interface CodeDockNudge {
  pane: DockPaneId;
  seq: number;
}

export interface CodeDockProps {
  open: boolean;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onClose: () => void;
  height: number;
  onHeightChange: (height: number) => void;
  model: PageModel | null | undefined;
  selection: DockSelection | null | undefined;
  /** Selection-driven focus from Enter / Edit code: `{ pane, seq }`. */
  nudge?: CodeDockNudge | null;
  /** Drill-in / layout chrome: `{ name, path }` or null for pages. */
  editTarget?: EditTargetChrome | null;
  codec?: TemplateCodec | null;
  onApplyPane?: (pane: DockPaneId, next: string) => ApplyResult | void;
}

export default function CodeDock({
  open,
  fullscreen = false,
  onToggleFullscreen,
  onClose,
  height,
  onHeightChange,
  model,
  selection,
  /** Selection-driven focus from Enter / Edit code: `{ pane, seq }`. */
  nudge = null,
  /** Drill-in / layout chrome: `{ name, path }` or null for pages. */
  editTarget = null,
  codec = null,
  onApplyPane,
}: CodeDockProps) {
  const [accordion, setAccordion] = useState<AccordionState>(() => readAccordion(accordionStore));
  const [dragging, setDragging] = useState(false);
  // HTML mid-edit can refuse (bail / multi-root / empty). Keep the draft in
  // the editor and show the reason inline instead of resetting to last-good.
  const [htmlDraft, setHtmlDraft] = useState<string | null>(null);
  const [htmlError, setHtmlError] = useState<string | null>(null);
  const wasOpenRef = useRef(open);

  const views = useMemo(
    () => (model ? paneViews(model, selection ?? { type: 'none' }, codec) : null),
    [model, selection, codec]
  );

  // Persist open set across dock toggles / remounts (#105).
  useEffect(() => {
    writeAccordion(accordionStore, accordion);
  }, [accordion]);

  // Context nudge on Enter / Edit code routing (#104 / #105).
  useEffect(() => {
    if (!nudge?.pane) return;
    setAccordion((s) => nudgePane(s, nudge.pane));
  }, [nudge?.pane, nudge?.seq]);

  // Opening the dock also nudges the pane for the current selection (#105).
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    const pane = routeSelectionToPane(selection ?? { type: 'none' });
    if (pane) setAccordion((s) => nudgePane(s, pane));
  }, [open, selection]);

  // Stable editor identity: HTML follows the selected element; CSS/JS follow
  // the resolved raw target (selection or sole file block) so drill-in markup
  // selection does not remount those editors on every navigator click.
  const htmlEditorKey =
    selection?.type === 'node' && selection.node?.id ? selection.node.id : 'html';
  const cssTarget = model ? resolveRawTarget(model, selection ?? { type: 'none' }, 'style') : null;
  const jsTarget = model ? resolveRawTarget(model, selection ?? { type: 'none' }, 'script') : null;

  // Hold HTML draft for the current selection so a refuse (or a re-serialize
  // after a clean write) does not yank the caret back to last-good markup.
  useEffect(() => {
    setHtmlDraft(null);
    setHtmlError(null);
  }, [htmlEditorKey]);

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

  const renderPaneBody = (pane: DockPaneId, view: PaneView | undefined) => {
    if (!view) {
      return <div className="code-dock-empty">Open a page to edit code.</div>;
    }
    if (view.status === 'empty') {
      return <div className="code-dock-empty">{view.reason}</div>;
    }

    const isHtml = pane === 'html';
    const value = isHtml && htmlDraft != null ? htmlDraft : view.value;

    const editorKey =
      pane === 'frontmatter'
        ? 'frontmatter'
        : pane === 'css'
          ? `css:${cssTarget?.id ?? 'none'}`
          : pane === 'js'
            ? `js:${jsTarget?.id ?? 'none'}`
            : `html:${htmlEditorKey}`;

    return (
      <>
        <CodeEditor
          key={editorKey}
          language={PANE_LANG[pane]}
          value={value}
          onChange={(next: string) => {
            if (isHtml) setHtmlDraft(next);
            const result = onApplyPane?.(pane, next);
            if (isHtml) {
              if (result && result.ok === false) {
                setHtmlError(result.reason);
              } else {
                // Follow the model after a clean write so undo / external
                // edits stay coherent with navigator and settings.
                setHtmlError(null);
                setHtmlDraft(null);
              }
            }
          }}
        />
        {isHtml && htmlError ? (
          <div className="code-dock-inline-error" role="alert">
            {htmlError}
          </div>
        ) : null}
      </>
    );
  };

  return (
    // Kept mounted while hidden so editor docs / accordion state survive toggles.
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
        <span className="code-dock-title">Code</span>
        <span className="spacer" />
        <FloatingDelayGroup
          delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
          timeoutMs={TOOLTIP_WARMUP_MS}
        >
          <ShortcutTooltip commandId="toggleCodeFullscreen" label={fullscreen ? 'Restore Dock' : 'Full Screen'} placement="bottom">
            <button
              type="button"
              className="ghost"
              aria-label={fullscreen ? 'Restore Dock' : 'Full Screen'}
              onClick={() => onToggleFullscreen?.()}
            >
              {fullscreen ? <RestoreDockIcon size={13} /> : <MaximizeIcon size={13} />}
            </button>
          </ShortcutTooltip>
          <ShortcutTooltip commandId="toggleCodeDock" label="Hide Code" placement="bottom">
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
        {ALL_PANES.map((pane) => {
          const expanded = isOpen(accordion, pane);
          const view = views?.[pane];
          const solo = isSolo(accordion) && accordion.open[0] === pane;

          if (!expanded) {
            return (
              <button
                key={pane}
                type="button"
                className="code-dock-rail"
                title={`Expand ${PANE_LABELS[pane]}`}
                onClick={() => setAccordion((s) => expandPane(s, pane))}
              >
                <span className="code-dock-rail-label">{PANE_LABELS[pane]}</span>
              </button>
            );
          }

          return (
            <div key={pane} className="code-dock-pane">
              <div className="code-dock-pane-head">
                <span className="code-dock-pane-label">{PANE_LABELS[pane]}</span>
                <span className="spacer" />
                <button
                  type="button"
                  className="ghost"
                  title={solo ? 'Expand all panes' : 'Maximize pane'}
                  onClick={() => setAccordion((s) => toggleMaximize(s, pane))}
                >
                  {solo ? <LayoutIcon size={12} /> : <MaximizeIcon size={12} />}
                </button>
                <button
                  type="button"
                  className="ghost"
                  title="Collapse to rail"
                  onClick={() => setAccordion((s) => collapsePane(s, pane))}
                >
                  <PanelCollapseIcon size={12} />
                </button>
              </div>
              <div className="code-dock-pane-body">{renderPaneBody(pane, view)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
