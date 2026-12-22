import React, { useRef, useState, type DependencyList } from 'react';
import { useBeforePaint, useDomListener, useExternalSync, useLoad, useObserver, useSubscription } from '../../framework';
import EmbedEditor from './EmbedEditor.tsx';
import { useStyleStore, type HostData } from './useStyleStore';
import type { UndoExtender } from '../../../engine/page/history.ts';
import type { HostNode, SpacingHover, UndoCommand } from './lib/host.ts';
import type { Breakpoint } from './breakpoints/breakpointEditing.ts';
import { DEFAULT_BREAKPOINTS } from '../../../shared/breakpoints.ts';
import './utilities.css';
import './embed-editor.css';
import './StylePanel.css';
import { clickNote } from '../../primitives/ui/sound.js';
import { SoundHere } from '../../primitives/ui/soundScope.jsx';
import usePopupOpen from '../../primitives/ui/usePopupOpen.js';
import { styleRepo } from '../../platform/styleRepo';
import { ipc } from '../../platform/ipc';
import { useSelectionStore, selectSelectedClasses } from '../../client/selection/useSelectionStore';
import type { ActiveBreakpoint } from '../../app/styleCanvasHost.ts';
import { AddClassField } from './AddClassField.tsx';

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

function useListedFiles(
  list: (projectPath: string) => ReturnType<typeof styleRepo.listFiles>,
  projectPath: string | undefined,
  deps: DependencyList,
): StyleHostFile[] {
  const listed = useLoad(async () => {
    if (!projectPath) return null;
    const r = await list(projectPath);
    return r.ok ? toHostFiles(r.value?.files) : EMPTY_FILES;
  }, [projectPath, ...deps]);
  const [files, setFiles] = useState(EMPTY_FILES);
  if (listed.status === 'ready' && listed.value && listed.value !== files) setFiles(listed.value);
  return files;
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
  onAddClass?: ((className: string, undo?: { nodeId?: string; label?: string; extendUndo?: UndoExtender }) => void) | null;
  onAddOwnClasses?: ((
    edits: readonly { nodeId: string; className: string }[],
    undo?: { label?: string; extendUndo?: UndoExtender },
  ) => void) | null;
  onRenameClass?: ((from: string, to: string) => Promise<boolean>) | null;
  onMoveToClass?: ((nodeId: string, className: string) => Promise<void>) | null;
  onSpacingHover?: ((hover: SpacingHover | null) => void) | null;
  renderedClasses?: string[];
  projectClasses?: string[];
  markupClasses?: string[];
  historyTick?: number;
  openFilePath?: string | null;
  hasStyleSurface?: boolean;
  onCreateStylesheet?: () => void;
  onCreateStyleBlock?: () => void;
  onEnsureElementImport?: () => void;
  classRefused?: { name: string; nodeId: string } | null;
  onOpenComponent?: ((name: string, nodeId: string) => void) | null;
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
  onAddOwnClasses,
  onRenameClass,
  onMoveToClass,
  onSpacingHover,
  renderedClasses,
  projectClasses,
  markupClasses,
  historyTick,
  openFilePath,
  hasStyleSurface,
  onCreateStylesheet,
  onCreateStyleBlock,
  onEnsureElementImport,
  classRefused,
  onOpenComponent,
}: StylePanelProps) {
  const storeRenderedClasses = useSelectionStore(selectSelectedClasses);
  const liveRenderedClasses = renderedClasses ?? storeRenderedClasses;
  const [fileTick, setFileTick] = useState(0);

  useSubscription(() => ipc.css.onChanged(() => setFileTick((n) => n + 1)), []);

  const files = useListedFiles(styleRepo.listFiles, project?.path, [fileTick]);

  // Components carrying a <style is:global> block. Re-scanned when the open
  // file changes, on project open, and when styles change. fileTick is the
  // css:changed signal the variables panel already listens for.
  const astroFiles = useListedFiles(styleRepo.listAstroFiles, project?.path, [openFilePath, fileTick]);

  // Layout effect, not render: a render-phase setHostData notifies store
  // subscribers (PreviewPane's differingBreakpoints hook) while StylePanel is
  // still rendering (#764). useLayoutEffect still runs before paint; Zustand
  // then wakes EmbedEditor before the browser draws, so the first paint is not
  // the empty "No element selected" bridge the old comment feared from
  // useEffect ordering. Callback identities stay on setHostCallbacks (no notify).
  useBeforePaint(() => {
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
      markupClasses: markupClasses?.length ? markupClasses : EMPTY_CLASSES,
      historyTick: historyTick || 0,
    });
    useStyleStore.getState().setHostCallbacks({
      pathOf: pathOf || null,
      writeStyleNode: onWriteStyleNode || null,
      selectNode: onSelectNode || null,
      recordUndo: onRecordUndo || null,
      addClass: onAddClass || null,
      addOwnClasses: onAddOwnClasses || null,
      renameClass: onRenameClass || null,
      moveToClass: onMoveToClass || null,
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
    markupClasses,
    historyTick,
    pathOf,
    onWriteStyleNode,
    onSelectNode,
    onRecordUndo,
    onAddClass,
    onAddOwnClasses,
    onRenameClass,
    onMoveToClass,
    onSpacingHover,
  ]);

  // The panel's popups (clip path, transitions, background, grid) are portaled
  // to <body> and were written for predecessor, where the panel filled the window —
  // so their backdrop spans the viewport and the sheets size to it. Publish
  // this panel's box so they can be bound to it instead; see styles.css.
  const hostRef = useRef<HTMLDivElement>(null);
  const publishPanelBox = () => {
    const el = hostRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const root = document.documentElement.style;
    root.setProperty('--style-panel-left', `${r.left}px`);
    root.setProperty('--style-panel-top', `${r.top}px`);
    root.setProperty('--style-panel-width', `${r.width}px`);
    root.setProperty('--style-panel-height', `${r.height}px`);
  };
  useExternalSync(publishPanelBox, []);
  useObserver('resize', () => hostRef.current, publishPanelBox);
  useDomListener(() => window, 'resize', publishPanelBox);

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
              <div>{selectedCount} elements</div>
              <AddClassField names={markupClasses ?? EMPTY_CLASSES} onAdd={onAddClass ? (name) => { onAddClass(name) } : null} />
              <button type="button" onClick={() => onSetHidden?.(!selectionHidden)}>
                {selectionHidden ? 'Show' : 'Hide'}
              </button>
            </div>
          ) : null}
          {classRefused ? (
            <div className="props-empty">
              <div role="status">This component doesn't accept a class.</div>
              <button type="button" onClick={() => onOpenComponent?.(classRefused.name, classRefused.nodeId)}>
                Open component
              </button>
            </div>
          ) : hasStyleSurface === false ? (
            <EmbedEditor
              hasStyleSurface={false}
              onCreateStylesheet={onCreateStylesheet}
              onCreateStyleBlock={onCreateStyleBlock}
              {...(onEnsureElementImport ? { onEnsureElementImport } : {})}
            />
          ) : !node ? (
            <div className="props-empty">Select an element to style it.</div>
          ) : (
            <EmbedEditor {...(onEnsureElementImport ? { onEnsureElementImport } : {})} />
          )}
        </div>
      </SoundHere>
    </div>
  );
}
