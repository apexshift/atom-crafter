import React, { useMemo, useState } from 'react';
import CodeEditor from '../ui/CodeEditor.jsx';
import {
  ChevronDownIcon,
  LayoutIcon,
  MaximizeIcon,
  PanelCollapseIcon,
} from '../ui/Icons.jsx';
import { clampDockHeight } from '../bottomDockHeight.ts';
import {
  ALL_PANES,
  collapsePane,
  expandPane,
  initialAccordion,
  isOpen,
  isSolo,
  toggleMaximize,
} from '../codeDockAccordion.ts';
import { paneViews } from '../codeDockBinding.ts';

// Bottom code dock: Frontmatter / HTML / CSS / JavaScript accordion sharing
// the terminal's slot. Frontmatter is live CodeMirror via the binding seam;
// other panes show binding empty/value stubs until later tickets wire them.

const PANE_LABELS = {
  frontmatter: 'Frontmatter',
  html: 'HTML',
  css: 'CSS',
  js: 'JavaScript',
};

const FRONTMATTER_LANG = 'javascript';

export default function CodeDock({
  open,
  onClose,
  height,
  onHeightChange,
  model,
  selection,
  onApplyPane,
}) {
  const [accordion, setAccordion] = useState(initialAccordion);
  const [dragging, setDragging] = useState(false);

  const views = useMemo(
    () => (model ? paneViews(model, selection ?? { type: 'none' }, null) : null),
    [model, selection]
  );

  const onHandleDown = (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = height;
    setDragging(true);
    const onMove = (ev) =>
      onHeightChange(clampDockHeight(startHeight + (startY - ev.clientY), window.innerHeight));
    const onUp = (ev) => {
      onMove(ev);
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    // Kept mounted while hidden so editor docs / accordion state survive toggles.
    <div className={`code-dock ${open ? 'on' : ''}`} style={{ height: open ? height : 0 }}>
      <div
        className={`term-resize ${dragging ? 'on' : ''}`}
        onPointerDown={onHandleDown}
        title="Drag to resize"
      />

      <div className="code-dock-bar">
        <span className="code-dock-title">Code</span>
        <span className="spacer" />
        <button className="ghost" title="Hide code (⌘⇧J)" onClick={onClose}>
          <ChevronDownIcon size={13} />
        </button>
      </div>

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
              <div className="code-dock-pane-body">
                {!view ? (
                  <div className="code-dock-empty">Open a page to edit code.</div>
                ) : view.status === 'empty' ? (
                  <div className="code-dock-empty">{view.reason}</div>
                ) : pane === 'frontmatter' ? (
                  <CodeEditor
                    key="frontmatter"
                    language={FRONTMATTER_LANG}
                    value={view.value}
                    onChange={(value) => onApplyPane?.(pane, value)}
                  />
                ) : (
                  <pre className="code-dock-stub">{view.value}</pre>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
