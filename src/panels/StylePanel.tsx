import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import EmbedEditor from '../style-panel/EmbedEditor.tsx';
import { useStyleStore, type HostData } from '../style-panel/useStyleStore';
import type { HostNode, SpacingHover, UndoCommand } from '../style-panel/lib/host.ts';
import type { Breakpoint } from '../breakpoints/breakpointEditing.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import '../style-panel/utilities.css';
import '../style-panel/embed-editor.css';
import './StylePanel.css';
import { clickNote } from '../ui/sound.js';
import { SoundHere } from '../ui/soundScope.jsx';
import usePopupOpen from '../ui/usePopupOpen.js';
import { styleRepo } from '../repos/styleRepo';
import { ipc } from '../ipc/ipc';
import { useSelectionStore, selectSelectedClasses } from '../selection/useSelectionStore';
import type { ActiveBreakpoint } from '../canvas/activeBreakpoint';

// Host for the Styles Panel: pushes app state into useStyleStore / host.ts, and
// lets lib/embed-sources.ts resolve selection + Style surface sources (project
// stylesheets and page `<style>` blocks). Authors pick the write target via the
// panel's "Add styles in:" control.

type StyleHostFile = HostData['files'][number];

/** Stable empties so `|| []` does not invent a new identity every render. */
const EMPTY_NODES: HostNode[] = [];
const EMPTY_CLASSES: string[] = [];
const EMPTY_FILES: StyleHostFile[] = [];

function toHostFiles(files: Array<{ path: string; rel?: string; name?: string; size?: number }> | undefined): StyleHostFile[] {
  if (!files?.length) return EMPTY_FILES;
  return files.map((f) => ({
    rel: f.rel ?? '',
    name: f.name ?? '',
    path: f.path,
    size: f.size ?? 0,
  }));
}

export interface StylePanelProps {
  'data-tour'?: string;
  project: { path: string } | null;
  model?: { nodes?: HostNode[] } | null;
  node?: { id: string } | null;
  selectedCount?: number;
  selectionHidden?: boolean;
  onSetHidden?: (hidden: boolean) => void;
  activeBreakpoint: ActiveBreakpoint;
  breakpoints?: Breakpoint[] | null;
  pathOf?: ((nodeId: string) => string | null) | null;
  onWriteStyleNode?: ((nodeId: string, css: string, immediate?: boolean) => boolean | void) | null;
  onSelectNode?: ((nodeId: string) => void) | null;
  onRecordUndo?: ((cmd: UndoCommand) => void) | null;
  onAddClass?: ((className: string) => void) | null;
  onSpacingHover?: ((hover: SpacingHover | null) => void) | null;
  renderedClasses?: string[];
  projectClasses?: string[];
  historyTick?: number;
  openFilePath?: string | null;
  hasStyleSurface?: boolean;
  onCreateStylesheet?: () => void;
  onCreateStyleBlock?: () => void;
}

export default function StylePanel({
  'data-tour': dataTour,
  project,
  model,
  node,
  selectedCount = 0,
  selectionHidden = false,
  onSetHidden,
  activeBreakpoint,
  breakpoints,
  pathOf,
  onWriteStyleNode,
  onSelectNode,
  onRecordUndo,
  onAddClass,
  onSpacingHover,
  renderedClasses,
  projectClasses,
  historyTick,
  openFilePath,
  hasStyleSurface,
  onCreateStylesheet,
  onCreateStyleBlock,
}: StylePanelProps) {
  const storeRenderedClasses = useSelectionStore(selectSelectedClasses);
  const liveRenderedClasses = renderedClasses ?? storeRenderedClasses;
  const [files, setFiles] = useState<StyleHostFile[]>([]);
  const [astroFiles, setAstroFiles] = useState<StyleHostFile[]>([]);
  const [fileTick, setFileTick] = useState(0);

  useEffect(() => ipc.css.onChanged(() => setFileTick((n) => n + 1)), []);

  useEffect(() => {
    let live = true;
    if (!project?.path) return undefined;
    styleRepo.listFiles(project.path).then((r) => {
      if (!live) return;
      setFiles(r.ok ? toHostFiles(r.value?.files) : []);
    });
    return () => {
      live = false;
    };
  }, [project?.path, fileTick]);

  // Components carrying a <style is:global> block. Re-scanned when the open
  // file changes, on project open, and when styles change. fileTick is the
  // css:changed signal the variables panel already listens for.
  useEffect(() => {
    let live = true;
    if (!project?.path) return undefined;
    styleRepo.listAstroFiles(project.path).then((r) => {
      if (!live) return;
      setAstroFiles(r.ok ? toHostFiles(r.value?.files) : []);
    });
    return () => {
      live = false;
    };
  }, [project?.path, openFilePath, fileTick]);

  // Layout effect, not render: a render-phase setHostData notifies store
  // subscribers (PreviewPane's differingBreakpoints hook) while StylePanel is
  // still rendering (#764). useLayoutEffect still runs before paint; Zustand
  // then wakes EmbedEditor before the browser draws, so the first paint is not
  // the empty "No element selected" bridge the old comment feared from
  // useEffect ordering. Callback identities stay on setHostCallbacks (no notify).
  useLayoutEffect(() => {
    useStyleStore.getState().setHostData({
      projectPath: project?.path || null,
      nodes: model?.nodes?.length ? model.nodes : EMPTY_NODES,
      selectedId: node?.id || null,
      activeBreakpoint,
      // Single host bind for panel/model breakpoint math (#791).
      breakpoints: breakpoints?.length ? breakpoints : DEFAULT_BREAKPOINTS,
      files,
      astroFiles,
      openFilePath: openFilePath || null,
      renderedClasses: liveRenderedClasses?.length ? liveRenderedClasses : EMPTY_CLASSES,
      projectClasses: projectClasses?.length ? projectClasses : EMPTY_CLASSES,
      historyTick: historyTick || 0,
    });
    useStyleStore.getState().setHostCallbacks({
      pathOf: pathOf || null,
      writeStyleNode: onWriteStyleNode || null,
      selectNode: onSelectNode || null,
      recordUndo: onRecordUndo || null,
      addClass: onAddClass || null,
      onSpacingHover: onSpacingHover || null,
    });
  }, [
    project?.path,
    model?.nodes,
    node?.id,
    activeBreakpoint,
    breakpoints,
    files,
    astroFiles,
    openFilePath,
    liveRenderedClasses,
    projectClasses,
    historyTick,
    pathOf,
    onWriteStyleNode,
    onSelectNode,
    onRecordUndo,
    onAddClass,
    onSpacingHover,
  ]);

  // The panel's popups (clip path, transitions, background, grid) are portaled
  // to <body> and were written for predecessor, where the panel filled the window —
  // so their backdrop spans the viewport and the sheets size to it. Publish
  // this panel's box so they can be bound to it instead; see styles.css.
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return undefined;
    const publish = () => {
      const r = el.getBoundingClientRect();
      const root = document.documentElement.style;
      root.setProperty('--style-panel-left', `${r.left}px`);
      root.setProperty('--style-panel-top', `${r.top}px`);
      root.setProperty('--style-panel-width', `${r.width}px`);
      root.setProperty('--style-panel-height', `${r.height}px`);
    };
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    window.addEventListener('resize', publish);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', publish);
    };
  }, []);

  // A popup is placed against its anchor when it opens and stays where it was
  // put; scrolling the panel underneath it moves the field away and leaves the
  // popup behind, pointing at nothing. So while one is open the panel holds
  // still. `scrollbar-gutter: stable` on the scroller means the bar going away
  // costs no layout.
  const popupOpen = usePopupOpen(hostRef);

  if (!project) return null;

  return (
    // Every button in the panel, in one place rather than in each of them. A
    // popover portals to <body>, but React sends its events up the tree that
    // rendered it, so the colour picker and the modals are covered here too —
    // and nothing outside this panel is, since they hang off other trees.
    // Silent unless the setting is on.
    <div className="panel__body__view" style={{ padding: 0 }}>
      <SoundHere>
        <div
          className={`style-panel-host ${popupOpen ? 'is-locked' : ''}`}
          data-tour={dataTour}
          ref={hostRef}
          onClick={(event: React.MouseEvent<HTMLDivElement>) => {
            const button = event.target instanceof Element ? event.target.closest('button') : null;
            if (button && !button.disabled) clickNote();
          }}
        >
          {selectedCount > 1 ? (
            <div className="props-empty">
              <div>Multi-select mode</div>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const name = String(new FormData(event.currentTarget).get('class') || '').trim();
                  if (!name || !onAddClass) return;
                  onAddClass(name);
                  event.currentTarget.reset();
                }}
              >
                <input name="class" aria-label="Class name" />
                <button type="submit">Add class</button>
              </form>
              <button type="button" onClick={() => onSetHidden?.(!selectionHidden)}>
                {selectionHidden ? 'Show' : 'Hide'}
              </button>
            </div>
          ) : hasStyleSurface === false ? (
            <EmbedEditor
              hasStyleSurface={false}
              onCreateStylesheet={onCreateStylesheet}
              onCreateStyleBlock={onCreateStyleBlock}
            />
          ) : !node ? (
            <div className="props-empty">Select an element to style it.</div>
          ) : (
            <EmbedEditor />
          )}
        </div>
      </SoundHere>
    </div>
  );
}
