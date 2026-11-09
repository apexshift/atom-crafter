import React, { useEffect, useRef, useState } from 'react';
import EmbedEditor from '../style-panel/EmbedEditor.tsx';
import { useStyleStore, type HostData } from '../style-panel/useStyleStore';
import type { HostNode, SpacingHover, UndoCommand } from '../style-panel/lib/host.ts';
import { setBreakpoints } from '../style-panel/lib/native-styles.ts';
import type { Breakpoint } from '../breakpoints/breakpointEditing.ts';
import '../style-panel/utilities.css';
import '../style-panel/embed-editor.css';
import './StylePanel.css';
import { clickNote } from '../ui/sound.js';
import { SoundHere } from '../ui/soundScope.jsx';
import usePopupOpen from '../ui/usePopupOpen.js';
import { styleRepo } from '../repos/styleRepo';
import { useSelectionStore, selectSelectedClasses } from '../selection/useSelectionStore';
import type { ActiveBreakpoint } from '../canvas/activeBreakpoint';

// Host for the style panel.
//
// The panel itself is moden's, unchanged. This supplies the app state it reads
// through lib/host.ts, and lib/webflow.ts answers its questions from that: the
// selected node instead of a Designer element, and the project's stylesheets
// plus the page's <style> blocks instead of Webflow embeds.
//
// Choosing which of those to author into is the panel's own "Add custom styles
// in:" control — the same one it has always had, now listing project sources.

type StyleHostFile = HostData['files'][number];

function toHostFiles(files: Array<{ path: string; rel?: string; name?: string; size?: number }> | undefined): StyleHostFile[] {
  if (!files) return [];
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
}

export default function StylePanel({
  'data-tour': dataTour,
  project,
  model,
  node,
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
}: StylePanelProps) {
  const storeRenderedClasses = useSelectionStore(selectSelectedClasses);
  const liveRenderedClasses = renderedClasses ?? storeRenderedClasses;
  const [files, setFiles] = useState<StyleHostFile[]>([]);
  const [astroFiles, setAstroFiles] = useState<StyleHostFile[]>([]);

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
  }, [project?.path]);

  // Components carrying a <style is:global> block. Re-scanned when the open
  // file changes as well as on project open: adding such a block to a component
  // shouldn't need a restart before its rules show up.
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
  }, [project?.path, openFilePath]);

  // Set during render, not in an effect: React runs a child's effects before
  // its parent's, so EmbedEditor would read an empty bridge on mount and
  // settle on "No element selected". Data patches only notify on real changes;
  // callback identities go through setHostCallbacks and are not data.
  useStyleStore.getState().setHostData({
    projectPath: project?.path || null,
    nodes: model?.nodes || [],
    selectedId: node?.id || null,
    activeBreakpoint,
    files,
    astroFiles,
    openFilePath: openFilePath || null,
    renderedClasses: liveRenderedClasses || [],
    projectClasses: projectClasses || [],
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
  // Same render-not-effect reasoning as above: EmbedEditor's cascade math reads
  // the store synchronously on mount, before its own effects run.
  if (breakpoints) setBreakpoints(breakpoints);

  // The panel's popups (clip path, transitions, background, grid) are portaled
  // to <body> and were written for moden, where the panel filled the window —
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
          {!node ? (
            <div className="props-empty">Select an element to style it.</div>
          ) : (
            <EmbedEditor />
          )}
        </div>
      </SoundHere>
    </div>
  );
}
