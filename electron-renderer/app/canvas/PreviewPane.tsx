import { HASH, MSG } from '../../../shared/canvasProtocol.ts';;
import './PreviewPane.css';
import React from 'react';
import { debounce, useBeforePaint, useCanvasMessage, useDelay, useDomListener, useExternalSync, useLoad, useObserver } from '../../framework';
import CanvasView from './CanvasView.jsx';
import { setCanvasFrame, receiveCanvasReply, noteCanvasReady, queryDocumentProperty, tellCanvasHide } from './canvasQuery.js';
import { forgetComputedColors } from '../../features/style-panel/lib/computed-color';
import { forgetComputedStyles } from '../../features/style-panel/lib/computed-style';
import { inlineEditLabel } from './checkEditable.js';
import { hoverIsSelection, onePerPlace, sameCopy, type OutlineBox } from './outlineBoxes.js';
import { useSelectionStore, selectHoverNodeId } from '../../client/selection/useSelectionStore';
import { useCanvasStore, selectCanvasHiddenIds, selectShowSiteHidden } from '../../client/canvas/useCanvasStore';
import { spacingBands, type ElementSpacing, type SpacingKind } from './spacingBands.js';
import { setModifiers } from '../../features/style-panel/lib/modifiers.ts';
import { useStyleStore } from '../../features/style-panel/useStyleStore';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore';
import { ipc } from '../../platform/ipc';
import {
  DEFAULT_COLUMN_GUIDES,
  columnGuideCount,
  columnGuidesFromUnknown,
  isColumnGuidesSettings,
  type ColumnGuidesSettings,
} from '../../../shared/columnGuides.ts';
import { matchEvent } from '../shortcuts/matcher';
import { AppModeContext } from '../shortcuts/appModeContext';
import ShortcutTooltip from '../../primitives/shortcuts/ShortcutTooltip.tsx';
import Tooltip, { FloatingDelayGroup } from '../../primitives/ui/Tooltip.tsx';
import {
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../../primitives/ui/tooltipTimings.ts';
import { BY_ID } from '../../../shared/shortcuts/registry.ts';
import { breakpointIconComponentFor } from '../../primitives/icons/breakpointIconCatalog.ts';
import BreakpointManagerPopover from '../../features/style-panel/BreakpointManagerPopover.tsx';
import ColumnGuidesModal from '../../features/style-panel/ColumnGuidesModal.tsx';
import {
  ALL_VIEW_MODE,
  CUSTOM_VIEW_MODE,
  editingBreakpointFor,
  isAllView,
  isCustomView,
  type ActiveBreakpoint,
} from './activeBreakpoint.ts';
import { askGeneration, acceptsGenerationReport, generationQuestionKey } from './generationReport.ts';
import {
  pausedBreakpointTooltip,
  viewingEditingChrome,
} from './viewingEditing.ts';
import {
  CanvasIcon,
  GearIcon,
  GuidesIcon,
  ChevronRightIcon,
  ElementComponentIcon,
  astroAssetIcon,
  LayoutIcon,
  RepeatIcon,
  BranchIcon,
  CornerIcon,
  TextIcon,
  CommentIcon,
  CodeIcon,
  CustomIcon,
  LockedIcon,
  CursorPointerIcon,
  ShowIcon,
  elementIcon,
} from '../../primitives/icons/index.ts';
import type { Breakpoint, ProjectBreakpointId } from '../../../shared/breakpoints.js';
import { UndoRedoGroup } from '../UndoRedoGroup.tsx';
import type { HistoryControls } from '../../../engine/page/history.ts';

type OverlayInfo = {
  label?: string;
  kind?: string;
  tag?: string | null;
  astroAsset?: boolean;
  dynamicTag?: boolean;
  nodeKind?: string;
  isLayout?: boolean;
  bound?: boolean;
  clientDirective?: string | null;
};

type Crumb = {
  id: string;
  label?: string;
  ellipsis?: undefined;
  hidden?: undefined;
};

type CrumbEllipsis = {
  ellipsis: true;
  hidden: Crumb[];
  id?: undefined;
  label?: undefined;
};

type ShownCrumb = Crumb | CrumbEllipsis;

type BreakpointButton = {
  key: ActiveBreakpoint;
  commandId: string | null;
  Icon: React.ComponentType<{ size?: number }>;
  width: number | null;
  label: string;
};

type SpacingHover = {
  kind: SpacingKind;
  sides?: readonly string[] | null;
  labels?: Record<string, string>;
};

type DevDiag = {
  kind?: string;
  nodeVersion?: string;
  astroVersion?: string;
  requires?: string;
  nodePath?: string;
  [key: string]: unknown;
};

type SelectPathInfo = {
  outside?: boolean;
  shiftKey?: boolean;
  [key: string]: unknown;
};

interface PreviewPaneProps {
  spacingHover?: SpacingHover | null;
  devUrl?: string | null;
  devStatus?: string;
  /** Offline log text; tests may pass an empty array placeholder. */
  devLog?: string | readonly unknown[] | null;
  devDiag?: DevDiag | null;
  pathScope?: string;
  route?: string | null;
  refreshKey?: number;
  crumbs?: Crumb[] | null;
  onCrumb?: (id: string) => void;
  onRefresh?: () => void;
  onRestart?: () => void;
  selPath?: string | null;
  selPaths?: readonly string[] | null;
  navHoverPath?: string | null;
  pathOfNode?: (id: string | null | undefined) => string | null;
  overlayInfo?: ((path: string) => OverlayInfo | null) | null;
  onSelectPath?: (path: string | null, info?: SelectPathInfo) => void;
  onOpenPath?: (path: string, occ?: number | null) => void;
  onCheckEditable?: (path: string) => { editable: boolean; reason?: string };
  onTextEditCommit?: (path: string, innerHTML: string) => void;
  onTextEditStart?: (path: string) => void;
  onTextEditCancel?: (path: string) => void;
  onSelectedClasses?: (classes: string[]) => void;
  onRenderedPaths?: (paths: unknown) => void;
  onNodeStates?: (states: unknown) => void;
  onNodeClasses?: (classes: unknown) => void;
  onNodeTags?: (tags: unknown) => void;
  focusPath?: string | null;
  focusOcc?: number | null;
  focusWhole?: boolean;
  activeBreakpoint: ActiveBreakpoint;
  onActiveBreakpointChange: (id: ActiveBreakpoint) => void;
  breakpoints: Breakpoint[];
  onBreakpointsChange?: (next: Breakpoint[]) => void;
  onBreakpointSetBase?: (id: ProjectBreakpointId) => void;
  onBreakpointPause?: (id: ProjectBreakpointId, paused: boolean) => void;
  onBreakpointDelete?: (id: ProjectBreakpointId) => void;
  /** Open project. Changing it reloads column guides settings. */
  projectPath?: string | null;
  /** Undo / Redo / Undo history at the left of the toolbar (#858). */
  history?: HistoryControls;
}

const EMPTY_HISTORY: HistoryControls = {
  steps: { past: [], future: [] },
  undo: async () => {},
  redo: async () => {},
  goTo: async () => {},
};

// The overlay label wears the same icon the Structure row does, so a node
// looks the same wherever you meet it.
function outlineIcon(info: OverlayInfo): React.ReactNode {
  const size = 11;
  if (info.isLayout) return <LayoutIcon size={size} />;
  if (info.nodeKind === 'component') {
    // Same order the Structure uses: a dynamic tag (`const Tag = tag`) is an
    // element with no file behind it, then astro:assets, then real components.
    if (info.dynamicTag) return <CustomIcon size={size} />;
    return info.astroAsset
      ? astroAssetIcon(info.label ?? '', size)
      : <ElementComponentIcon size={size} />;
  }
  switch (info.nodeKind) {
    case 'map':
      return <RepeatIcon size={size} />;
    case 'cond':
      return <BranchIcon size={size} />;
    case 'branch':
      return <CornerIcon size={size} />;
    case 'text':
      return <TextIcon size={size} />;
    case 'comment':
      return <CommentIcon size={size} />;
    case 'expr':
    case 'raw':
      return <CodeIcon size={size} />;
    default:
      return info.tag ? elementIcon(info.tag, size) : <CustomIcon size={size} />;
  }
}

// The registry command for each of the project's *default* breakpoints
// (#210) — the four ship with keyboard shortcuts, wired once at the
// registry rather than per-project. A breakpoint outside this set (added
// through the breakpoint manager popover, #211) gets no command id, so its
// button falls back to a plain tooltip and has no accelerator — a shortcut
// slot would have to be claimed from a fixed registry a project-defined
// breakpoint can't reserve.
const BREAKPOINT_META: Record<string, { commandId: string }> = {
  desktop: { commandId: 'showDesktopBreakpoint' },
  tablet: { commandId: 'showTabletBreakpoint' },
  'mobile-landscape': { commandId: 'showMobileLandscapeBreakpoint' },
  'mobile-portrait': { commandId: 'showMobilePortraitBreakpoint' },
};

const ALL_BREAKPOINTS_BUTTON: BreakpointButton = {
  key: ALL_VIEW_MODE,
  commandId: 'showAllBreakpoints',
  Icon: CanvasIcon,
  width: null,
  label: 'All',
};

// One button per project breakpoint (width: null = fills the canvas), plus
// the "All" view mode — a canvas view, not a breakpoint, so it isn't in the
// `breakpoints` list itself. `width` is both what clicking the button sets
// the canvas to AND the breakpoint's own `(max-width: …)`, so a button and
// the style panel's equivalently-named entry always agree. The icon comes
// from the breakpoint's own `icon` field (#211), resolved through the
// catalog so an id the project no longer has still draws something.
function breakpointButtonsFor(breakpoints: Breakpoint[]): BreakpointButton[] {
  const buttons: BreakpointButton[] = breakpoints.map((bp) => ({
    key: bp.id,
    commandId: BREAKPOINT_META[bp.id]?.commandId ?? null,
    Icon: breakpointIconComponentFor(bp),
    width: bp.maxWidth,
    label: bp.label,
  }));
  buttons.push(ALL_BREAKPOINTS_BUTTON);
  return buttons;
}

// Which of the project's breakpoints a canvas of this width is in — the
// narrowest pinned breakpoint the width still fits under, the same rule a
// `(max-width: …)` query uses, falling back to the one with no max (fills).
// Exported so the rule can be checked on its own — the measurement that
// feeds it comes from a ResizeObserver, which only fires while the window is
// actually rendering.
export function breakpointForWidth(px: number, breakpoints: Breakpoint[]): string | null {
  if (!Number.isFinite(px) || px <= 0) return null;
  const pinned = breakpoints
    .filter((bp): bp is Breakpoint & { maxWidth: number } => bp.maxWidth != null)
    .sort((a, b) => a.maxWidth - b.maxWidth);
  const hit = pinned.find((bp) => px <= bp.maxWidth);
  if (hit) return hit.id;
  const fills = breakpoints.find((bp) => bp.maxWidth == null);
  return fills ? fills.id : (breakpoints[breakpoints.length - 1]?.id ?? null);
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

function asRecord(value: unknown): Record<string, unknown> {
  if (value == null) return {};
  if (typeof value !== 'object') return {};
  if (Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asOutlineBoxMap(value: unknown): Record<string, OutlineBox[]> {
  if (value == null) return {};
  if (typeof value !== 'object') return {};
  if (Array.isArray(value)) return {};
  return value as Record<string, OutlineBox[]>;
}

function asSpacingMap(value: unknown): Record<string, ElementSpacing[]> {
  if (value == null) return {};
  if (typeof value !== 'object') return {};
  if (Array.isArray(value)) return {};
  return value as Record<string, ElementSpacing[]>;
}

function isSpacingKind(value: unknown): value is SpacingKind {
  return value === 'padding' || value === 'margin' || value === 'gap';
}

// The narrowest the preview frame may be typed or dragged to. Hard-coded for
// now; a project setting will replace it later.
export const MIN_PREVIEW_WIDTH = 320;
// Typed widths apply after the keystrokes pause, so the frame doesn't bounce
// through "1", "14", "144" on the way to 1440. Enter / blur apply at once.
export const WIDTH_TYPING_DEBOUNCE_MS = 350;

// Scale that makes an emulated frame of target size fit its container — the
// same min-of-ratios CanvasView.fit() uses, but capped at 1: it only ever
// shrinks a frame, never magnifies one. A blank height (null) is auto, so
// only the width ratio counts. An unmeasured/zero container is no evidence
// of anything, so it leaves the frame at 100%.
export function computeFitZoom(
  targetWidth: number,
  targetHeight: number | null | undefined,
  containerWidth: number,
  containerHeight: number
): number {
  if (!(targetWidth > 0) || !(containerWidth > 0)) return 1;
  let s = containerWidth / targetWidth;
  if (targetHeight != null && targetHeight > 0 && containerHeight > 0) {
    s = Math.min(s, containerHeight / targetHeight);
  }
  return Math.min(s, 1);
}

export default function PreviewPane({
  spacingHover,
  devUrl,
  devStatus,
  devLog,
  devDiag,
  pathScope,
  route,
  refreshKey,
  crumbs,
  onCrumb,
  onRefresh,
  onRestart,
  selPath,
  selPaths,
  navHoverPath,
  pathOfNode,
  overlayInfo,
  onSelectPath,
  onOpenPath,
  onCheckEditable,
  onTextEditCommit,
  onTextEditStart,
  onTextEditCancel,
  onSelectedClasses,
  onRenderedPaths,
  onNodeStates,
  onNodeClasses,
  onNodeTags,
  focusPath,
  focusOcc,
  focusWhole,
  activeBreakpoint,
  onActiveBreakpointChange,
  breakpoints,
  onBreakpointsChange,
  onBreakpointSetBase,
  onBreakpointPause,
  onBreakpointDelete,
  projectPath,
  history = EMPTY_HISTORY,
}: PreviewPaneProps) {
  const interaction = useWorkspaceStore((s) => s.interaction);
  const setInteraction = useWorkspaceStore((s) => s.setInteraction);
  const canvasHiddenIds = useCanvasStore(selectCanvasHiddenIds);
  const showSiteHidden = useCanvasStore(selectShowSiteHidden);
  const toggleShowSiteHidden = useCanvasStore((s) => s.toggleShowSiteHidden);
  const interactionRef = React.useRef(interaction);
  interactionRef.current = interaction;
  const guidesLoad = useLoad(async () => {
    if (!projectPath) return null;
    const r = await ipc.columnGuides.read();
    return r.ok ? columnGuidesFromUnknown(r.value) : null;
  }, [projectPath]);
  const loadedGuides = guidesLoad.status === 'ready' ? guidesLoad.value : null;
  const [editedGuides, setEditedGuides] = React.useState<{ base: ColumnGuidesSettings; settings: ColumnGuidesSettings } | null>(null);
  const guides = editedGuides && editedGuides.base === loadedGuides ? editedGuides.settings : (loadedGuides ?? DEFAULT_COLUMN_GUIDES);
  const guidesRef = React.useRef(guides);
  guidesRef.current = guides;
  const [siteColumns, setSiteColumns] = React.useState<string | null>(null);
  const siteColumnsRef = React.useRef(siteColumns);
  siteColumnsRef.current = siteColumns;
  const siteColumnsGen = React.useRef(0);
  const [guidesOpen, setGuidesOpen] = React.useState(false);
  const [guidesProject, setGuidesProject] = React.useState(projectPath);
  if (guidesProject !== projectPath) {
    setGuidesProject(projectPath);
    setGuidesOpen(false);
    setSiteColumns(null);
  }
  const askSiteColumns = React.useCallback(() => {
    if (!guidesRef.current.followSiteColumns) return;
    const gen = ++siteColumnsGen.current;
    void queryDocumentProperty('--site-columns').then((value) => {
      if (gen !== siteColumnsGen.current || !guidesRef.current.followSiteColumns) return;
      if (typeof value !== 'string') return;
      setSiteColumns(value);
    });
  }, []);
  // A stylesheet swap does not reload the frame. The preview remeasures and
  // sends rects; that is the signal the computed count may have moved.
  const askSiteColumnsSoon = React.useMemo(() => debounce(askSiteColumns, 120), [askSiteColumns]);
  useExternalSync(() => askSiteColumnsSoon.cancel, [askSiteColumnsSoon]);
  const commitGuides = (next: ColumnGuidesSettings) => {
    if (!loadedGuides || !isColumnGuidesSettings(next)) return;
    guidesRef.current = next;
    setEditedGuides({ base: loadedGuides, settings: next });
    void ipc.columnGuides.write(next);
  };
  const changeGuides = (patch: Partial<ColumnGuidesSettings>, live = false) => {
    const next = { ...guidesRef.current, ...patch };
    if (!loadedGuides || !isColumnGuidesSettings(next)) return;
    guidesRef.current = next;
    setEditedGuides({ base: loadedGuides, settings: next });
    if (!live) void ipc.columnGuides.write(next);
  };
  const onGuidesClick = () => {
    if (!loadedGuides) return;
    if (guidesOpen) {
      setGuidesOpen(false);
      return;
    }
    const current = guidesRef.current;
    if (!current.visible) commitGuides({ ...current, visible: true });
    setGuidesOpen(true);
  };
  const activeBreakpointRef = React.useRef(activeBreakpoint);
  activeBreakpointRef.current = activeBreakpoint;
  // The breakpoint lives in App so a re-mount of this pane can't silently
  // kick the user out of a view (which would reload every preview iframe).
  const BREAKPOINT_BUTTONS = React.useMemo(() => breakpointButtonsFor(breakpoints), [breakpoints]);
  // Written by EmbedEditor, which skips the write when the ids are unchanged,
  // so the array identity is stable and this only re-renders on a real change.
  const differingBreakpoints = useStyleStore((s) => s.differingBreakpoints);
  const [customW, setCustomW] = React.useState<number | null>(null); // drag/typed override
  const [customH, setCustomH] = React.useState<number | null>(null); // null = fill height
  const [resizing, setResizing] = React.useState(false);
  // The W/H toolbar fields mirror customW/customH — typing writes to the
  // same state the .rz-handle drag already writes to, so dragging and
  // typing stay in sync no matter which one moved last. Kept as separate
  // string state (rather than deriving from customW on every render) so an
  // in-progress keystroke that doesn't parse to a valid positive integer
  // isn't stomped back to the last committed value.
  const [wText, setWText] = React.useState('');
  const [hText, setHText] = React.useState('');
  const [hTextFor, setHTextFor] = React.useState(customH);
  if (hTextFor !== customH) {
    setHTextFor(customH);
    setHText(customH != null ? String(customH) : '');
  }
  // Blank clears back to auto/fill on that axis. Anything else must be a
  // positive integer to commit — a non-numeric, zero, or negative value is
  // left uncommitted (the field keeps showing what was typed, but nothing
  // resizes) so a mid-edit value like "" or "-" doesn't flash the frame.
  const [pendingWidth, setPendingWidth] = React.useState<string | null>(null);
  const cancelPendingWidth = () => setPendingWidth(null);
  const applyTypedWidth = (raw: string) => {
    cancelPendingWidth();
    const trimmed = raw.trim();
    if (trimmed === '') {
      setCustomW(null);
      return;
    }
    if (!/^[0-9]+$/.test(trimmed)) return;
    const typed = Number(trimmed);
    if (typed <= 0) return;
    const n = Math.max(typed, MIN_PREVIEW_WIDTH);
    setWText(String(n)); // show the clamped value even when the width didn't change
    setCustomW(n);
    if (widthLocked) setLockedFillWidth(n); // retyping while locked moves the lock
    onActiveBreakpointChange(CUSTOM_VIEW_MODE); // matches the e/w drag handles, which also claim the custom view
  };
  useDelay(() => {
    if (pendingWidth !== null) applyTypedWidth(pendingWidth);
  }, WIDTH_TYPING_DEBOUNCE_MS, [pendingWidth]);
  const commitCustomW = (raw: string) => {
    setWText(raw);
    cancelPendingWidth();
    if (raw.trim() === '') {
      applyTypedWidth(raw); // clearing is not a mid-edit state worth waiting on
      return;
    }
    setPendingWidth(raw);
  };
  const commitCustomH = (raw: string) => {
    setHText(raw);
    const trimmed = raw.trim();
    if (trimmed === '') {
      setCustomH(null);
      return;
    }
    if (!/^[0-9]+$/.test(trimmed)) return;
    const n = Number(trimmed);
    if (n <= 0) return;
    setCustomH(n);
  };
  // Typing "-" in the W, H, or % field is a hard reset (no minus is ever a
  // valid value): W drops its typed width and any lock and goes back to the
  // fill breakpoint, H goes back to auto, and % — derived from the two —
  // resets both, which puts the zoom back at 100%.
  const fillId = breakpoints.find((bp) => bp.maxWidth == null)?.id;
  const resetW = () => {
    cancelPendingWidth();
    setCustomW(null);
    setWidthLocked(false);
    setLockedFillWidth(null);
    if (isCustomView(activeBreakpoint) && fillId) onActiveBreakpointChange(fillId);
  };
  const resetH = () => setCustomH(null);
  const resetOnMinus = (reset: () => void) => (e: React.KeyboardEvent) => {
    if (e.key !== '-') return;
    e.preventDefault();
    reset();
  };
  const url = devUrl && route ? devUrl + route : null;
  const activeButtonWidth = BREAKPOINT_BUTTONS.find((d) => d.key === activeBreakpoint)?.width;

  // Deep trees produce long ancestor chains; showing every crumb shrinks them
  // all to unreadable stubs. Keep the page plus the last few levels and fold
  // the middle into a "…" that expands (and re-folds on the next selection).
  const CRUMB_HEAD = 1;
  const CRUMB_TAIL = 3;
  const crumbKey = (crumbs || []).map((c) => c.id).join('/');
  const [crumbsExpandedFor, setCrumbsExpandedFor] = React.useState<string | null>(null);
  const crumbsExpanded = crumbsExpandedFor === crumbKey;
  const shownCrumbs = React.useMemo((): ShownCrumb[] => {
    const all = crumbs || [];
    if (crumbsExpanded || all.length <= CRUMB_HEAD + CRUMB_TAIL + 1) return all;
    return [
      ...all.slice(0, CRUMB_HEAD),
      { ellipsis: true as const, hidden: all.slice(CRUMB_HEAD, all.length - CRUMB_TAIL) },
      ...all.slice(all.length - CRUMB_TAIL),
    ];
  }, [crumbs, crumbsExpanded]);

  // Node outlines: the preview iframe reports rects for tracked node paths
  // (and the node hovered on the page); outlines render as an absolute
  // overlay in the frame, never inside the page itself.
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const sendGuides = React.useCallback(() => {
    const current = guidesRef.current;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: MSG.columnGuides,
        settings: { ...current, columns: columnGuideCount(current, siteColumnsRef.current) },
      },
      '*',
    );
  }, []);
  useExternalSync(() => { sendGuides(); }, [guides, siteColumns, sendGuides]);
  const canvasHide = React.useMemo(
    () => ({
      hiddenPaths: [...canvasHiddenIds].flatMap((id) => {
        const path = pathOfNode?.(id);
        return path ? [path] : [];
      }),
      showSiteHidden,
    }),
    [canvasHiddenIds, showSiteHidden, pathOfNode],
  );
  useExternalSync(() => {
    tellCanvasHide(canvasHide);
  }, [canvasHide]);
  const paintedGuides = React.useMemo(
    () => ({ ...guides, columns: columnGuideCount(guides, siteColumns) }),
    [guides, siteColumns],
  );
  const [rects, setRects] = React.useState<Record<string, OutlineBox[]>>({});
  // The selected element's own padding/margin in px, as the page measures it —
  // what the spacing box's hover is drawn from.
  const [spacing, setSpacing] = React.useState<Record<string, ElementSpacing[]>>({});
  const [canvasHover, setCanvasHover] = React.useState<string | null>(null);
  // The node being inline-edited on the canvas — its overlay label says so
  // and the toolbar shows the edit-mode banner. The ref mirrors it for the
  // message listener, which must see a page switch before a late commit.
  const editingDoc = [devUrl, route, pathScope, refreshKey].join(String.fromCharCode(10));
  const editingDocRef = React.useRef(editingDoc);
  editingDocRef.current = editingDoc;
  const [editing, setEditing] = React.useState<{ path: string; doc: string } | null>(null);
  const editingRef = React.useRef(editing);
  const editingPath = editing?.doc === editingDoc ? editing.path : null;
  const currentEditingPath = () =>
    editingRef.current?.doc === editingDocRef.current ? editingRef.current.path : null;
  const setEditingPath = (p: string | null) => {
    const next = p === null ? null : { path: p, doc: editingDocRef.current };
    editingRef.current = next;
    setEditing(next);
  };

  // Set by a click on the page, so the scroll-into-view below can skip it.
  // `undefined` means no click is pending; a click stores its path, which is
  // NULL when it landed on markup the open file doesn't address (layout chrome)
  // — that still selects something, just not the path that was clicked, so the
  // skip can't be a path comparison.
  const clickedPathRef = React.useRef<string | null | undefined>(undefined);
  // Which instance of a repeated node is outlined. A canvas click picks the one
  // under the pointer; every other route to a selection — the structure, the
  // arrow keys, an edit — means the NODE, and null says so: the node is
  // wherever it is on the page, so all of it is outlined. It used to fall back
  // to the first copy, which read as the page ignoring the rest of them: a
  // marquee renders its strip twice, and selecting an icon in the structure
  // outlined the copy in the first panel whichever one you were looking at.
  const [lastClickPath, setLastClickPath] = React.useState<string | null | undefined>(undefined);
  const [selOcc, setSelOcc] = React.useState<number | null>(null);
  const [hoverOcc, setHoverOcc] = React.useState(0);
  // Read by the message handler, which is bound once — refs keep it looking at
  // the current selection instead of the one it closed over.
  const selPathRef = React.useRef(selPath);
  selPathRef.current = selPath;
  const selOccRef = React.useRef(selOcc);
  selOccRef.current = selOcc;
  const onSelectedClassesRef = React.useRef(onSelectedClasses);
  onSelectedClassesRef.current = onSelectedClasses;
  const onRenderedPathsRef = React.useRef(onRenderedPaths);
  onRenderedPathsRef.current = onRenderedPaths;
  const onNodeStatesRef = React.useRef(onNodeStates);
  onNodeStatesRef.current = onNodeStates;
  const onNodeClassesRef = React.useRef(onNodeClasses);
  onNodeClassesRef.current = onNodeClasses;
  const onNodeTagsRef = React.useRef(onNodeTags);
  onNodeTagsRef.current = onNodeTags;
  // Last reported class string, so repeated rect sends stay quiet.
  //
  // `null` rather than '' for "nothing reported yet". An element with no
  // classes at all reports the empty string, and against an empty-string
  // starting value that report would look like a repeat and be swallowed — so
  // selecting an unclassed element would say nothing, and the panel would go
  // on showing the last element's classes with no idea they were stale.
  // Selection changed, so the next report must go through even when the new
  // element happens to carry exactly the same classes: the app uses it to
  // learn WHICH element the classes it is holding describe, not only what
  // they are.
  const selClassesRef = React.useRef<{ sel: string; classes: string } | null>(null);
  // Canvas clicks set the instance directly (below) — including when they
  // land on another instance of the node that's already selected, where
  // selPath never changes. Any other route to a new selection means "the
  // node", so it goes back to meaning every copy of it. The click marker is
  // consumed here so coming back to the same node later means the node again.
  //
  // Except a step WITHIN what is already selected: ↑ from the second link in a
  // list means its parent, and the parent of the second one — the copy being
  // looked at (see sameCopy). Falling back to the first instance there jumped
  // the outline to the top of the list on every press.
  const [cameFrom, setCameFrom] = React.useState(selPath);
  const followSelection = (previous: typeof selPath) => {
    setCameFrom(selPath);
    setLastClickPath(undefined);
    if (lastClickPath === selPath) return;
    if (sameCopy(previous, selPath)) return;
    setSelOcc(null);
  };
  if (cameFrom !== selPath) followSelection(cameFrom);

  const baseFrameRef = React.useRef<Window | null>(null);
  // The question last asked of the base-width frame. A report from that frame
  // before this ask used an empty scope and is not the generation report.
  const askedQuestionRef = React.useRef<string | null>(null);
  useCanvasMessage(
    (e) => {
      const design = iframeRef.current?.contentWindow ?? null;
      const d = e.data;
      if (d?.type === MSG.nodeStates) {
        // All reads the base-width frame. Every other window, including the
        // design iframe All unmounted and the other view-only frames, is not
        // this report. Pointer input stays on the design iframe below.
        if (!acceptsGenerationReport(activeBreakpointRef.current, e.source, design, baseFrameRef.current)) return;
        if (isAllView(activeBreakpointRef.current) && d.question !== askedQuestionRef.current) return;
        onNodeStatesRef.current?.({
          hidden: d.hidden || [],
          inert: d.inert || [],
          before: d.before || [],
          after: d.after || [],
        });
        return;
      }
      if (!design || e.source !== design) return;
      if (d?.type === MSG.rects) {
        if (guidesRef.current.followSiteColumns) askSiteColumnsSoon();
        setRects(asOutlineBoxMap(d.rects));
        setSpacing(asSpacingMap(d.spacing));
        // The rendered classes of the selected instance, for the style panel:
        // an expression-valued class attribute has no text in the model, so
        // this is the only place the applied classes are knowable. Rects
        // re-send on scroll/resize, so only report an actual change.
        if (d.classes) {
          const pathKey = selPathRef.current;
          const classMap = asRecord(d.classes);
          const runsRaw = pathKey != null ? classMap[pathKey] : undefined;
          const runs = Array.isArray(runsRaw) ? runsRaw : [];
          const picked = runs[selOccRef.current ?? 0] ?? runs[0];
          const list = Array.isArray(picked) ? picked.map(String) : [];
          const key = list.join(' ');
          const sel = JSON.stringify([selPathRef.current, selOccRef.current]);
          if (sel !== selClassesRef.current?.sel || key !== selClassesRef.current.classes) {
            selClassesRef.current = { sel, classes: key };
            onSelectedClassesRef.current?.(list);
          }
        }
      } else if (d?.type === MSG.nodeClasses) {
        // What each node's classes resolved to — the structure labels rows
        // with them when the source only has an expression.
        onNodeClassesRef.current?.(d.classes || {});
        onNodeTagsRef.current?.(d.tags || {});
      } else if (d?.type === MSG.renderedNodes) {
        // Which nodes actually reached the page — the structure marks the rest.
        onRenderedPathsRef.current?.(d.paths || []);
      } else if (d?.type === MSG.modifiers) {
        // Keys pressed while the canvas has focus never reach the app's own
        // listeners — the frame forwards them so the panels can still read
        // what is being held.
        setModifiers(!!d.shiftKey, !!d.altKey);
      } else if (interactionRef.current && (
        d?.type === MSG.hoverNode ||
        d?.type === MSG.clickNode ||
        d?.type === MSG.openNode ||
        d?.type === MSG.checkEditable ||
        d?.type === MSG.textEditStart
      )) {
        // Interaction: the page is receiving the pointer. A late selection,
        // hover, drill-in, or edit start does not change the canvas.
      } else if (d?.type === MSG.hoverNode) {
        setCanvasHover(d.path || null);
        setHoverOcc(d.occurrence || 0);
      } else if (d?.type === MSG.clickNode && onSelectPath) {
        clickedPathRef.current = d.path || null;
        // Which instance was clicked: a node inside a loop renders once per
        // item and only that one should light up. Set now, not from the
        // effect above, so clicking a different instance of the already
        // selected node still moves the outline.
        setLastClickPath(d.path || null);
        setSelOcc(d.occurrence || 0);
        // `outside` distinguishes a click the canvas could place somewhere this
        // file doesn't own from one it couldn't place at all — see canvasClick.
        onSelectPath(d.path || null, { outside: !!d.outside, shiftKey: !!d.shiftKey, metaKey: !!(d.metaKey || d.ctrlKey) });
      } else if (d?.type === MSG.canvasReady) {
        // The page has walked its markers — anything asked too early can be
        // asked again now (see canvasQuery.js). It has also just re-rendered,
        // so what a variable resolves to may have moved with it.
        noteCanvasReady();
        forgetComputedColors();
        forgetComputedStyles();
        sendGuides();
        askSiteColumns();
      } else if (d?.type === MSG.queryResult) {
        // An answer from the page about what it really renders — see
        // canvasQuery.js. Routed here because this is the component that
        // knows which frame the message came from.
        receiveCanvasReply(d);
      } else if (d?.type === MSG.openNode && onOpenPath) {
        // A null path means the double-click landed on markup the open file
        // doesn't address — the layout's own chrome. App decides what that opens.
        // The occurrence says which instance was opened: a component rendered
        // inside a loop is many boxes on the page, and only the one that was
        // double-clicked should be the one being edited.
        onOpenPath(d.path || null, d.occurrence || 0);
      } else if (d?.type === MSG.checkEditable && typeof d.path === 'string') {
        const result = onCheckEditable ? onCheckEditable(d.path) : { editable: false };
        iframeRef.current?.contentWindow?.postMessage(
          { type: MSG.checkEditableResult, path: d.path, editable: result.editable, reason: result.reason },
          '*',
        );
      } else if (d?.type === MSG.textEditCommit && typeof d.path === 'string') {
        // A commit for anything but the edit in progress belongs to a page
        // that's gone — its path could name a different node here. Drop it.
        const current = currentEditingPath();
        setEditingPath(null);
        if (current !== d.path) return;
        onTextEditCommit?.(d.path, typeof d.innerHTML === 'string' ? d.innerHTML : '');
      } else if (d?.type === MSG.textEditStart && typeof d.path === 'string') {
        setEditingPath(d.path);
        onTextEditStart?.(d.path);
      } else if (d?.type === MSG.textEditCancel && typeof d.path === 'string') {
        setEditingPath(null);
        onTextEditCancel?.(d.path);
      }
    },
  );

  const hoverNodeId = useSelectionStore(selectHoverNodeId);
  const navHoverResolved =
    navHoverPath !== undefined ? navHoverPath : (pathOfNode?.(hoverNodeId) ?? null);
  const hoverPath = navHoverResolved || canvasHover;
  // A structure hover means "the node", so every instance lights up; a canvas
  // hover means the one under the pointer.
  const hoverOccUsed = navHoverResolved ? null : hoverOcc;
  // Newline-joined: a namespaced path (src/…/Card.astro|0.1) contains a pipe,
  // so that can no longer separate the tracked paths.
  const trackedSelPaths = selPaths && selPaths.length > 0 ? selPaths : selPath ? [selPath] : [];
  const trackKey = [...new Set([...trackedSelPaths, hoverPath, focusPath].filter(Boolean))].join(String.fromCharCode(10));
  // The frame the style panel asks about the rendered DOM. Re-registered on
  // every load: a reloaded document is a different window to talk to.
  const registerFrame = React.useCallback(() => {
    setCanvasFrame(iframeRef.current?.contentWindow || null);
  }, []);
  useExternalSync(() => {
    registerFrame();
    return () => setCanvasFrame(null);
  }, [registerFrame, url, refreshKey]);
  useExternalSync(() => { askSiteColumns(); }, [askSiteColumns, guides.followSiteColumns, projectPath, url, refreshKey]);

  // The instance being edited. Everything the page reports back — boxes,
  // hits, classes — is confined to it, so a component in a loop lights up
  // once instead of once per item. While All is showing the design iframe is
  // unmounted, and the same question goes to the base-width frame instead.
  const generationQuestion = React.useCallback(() => ({
    paths: trackKey ? trackKey.split(String.fromCharCode(10)) : [],
    scope: pathScope || '',
    focus: focusPath || '',
    focusOcc: focusOcc || 0,
  }), [trackKey, pathScope, focusPath, focusOcc]);
  const sendTrack = React.useCallback(() => {
    const question = generationQuestion();
    const asked = askGeneration(
      activeBreakpoint,
      iframeRef.current?.contentWindow ?? null,
      baseFrameRef.current,
      question,
    );
    if (asked && asked === baseFrameRef.current) askedQuestionRef.current = generationQuestionKey(question);
  }, [activeBreakpoint, generationQuestion]);
  useExternalSync(sendTrack, [sendTrack, url, refreshKey]);
  const onGenerationFrame = React.useCallback((win: Window | null) => {
    baseFrameRef.current = win;
    if (win) sendTrack();
  }, [sendTrack]);

  const sendInteraction = React.useCallback(() => {
    const w = iframeRef.current?.contentWindow;
    if (!w) return;
    w.postMessage({ type: MSG.interaction, on: interaction }, '*');
  }, [interaction]);
  useExternalSync(sendInteraction, [sendInteraction, url, refreshKey]);

  // A link followed while Interaction is on stays inside the frame. Turning it
  // off mounts the frame again at the open page, so the visited URL is gone.
  const [openPageKey, setOpenPageKey] = React.useState(0);
  const [interactionWas, setInteractionWas] = React.useState(interaction);
  if (interactionWas !== interaction) {
    setInteractionWas(interaction);
    if (!interaction) setOpenPageKey((n) => n + 1);
  }
  // All keeps its own selection, hover, and pan. Entering it turns Interaction
  // off; leaving does not turn it back on. A project breakpoint or a custom
  // width leaves the flag as it is.
  useExternalSync(() => {
    if (isAllView(activeBreakpoint)) setInteraction(false);
  }, [activeBreakpoint, setInteraction]);
  const routeWas = React.useRef(route);
  useExternalSync(() => {
    if (routeWas.current === route) return;
    routeWas.current = route;
    if (interactionRef.current) setInteraction(false);
  }, [route]);

  // Selecting in the structure (or via a breadcrumb) smooth-scrolls the page
  // to the node. A selection that came from clicking the page is skipped —
  // it's already on screen, and moving it would yank it out from under the
  // pointer. Not sent on reload: the frame has no regions mapped yet.
  const prevFocusRef = React.useRef(focusPath);
  useExternalSync(() => {
    const w = iframeRef.current?.contentWindow;
    const focusChanged = prevFocusRef.current !== focusPath;
    prevFocusRef.current = focusPath;
    if (!w || !selPath) return;
    // Any selection that came from a click on the page: whatever it resolved to
    // is already on screen under the pointer. Notably the layout, whose box is
    // the whole page — scrolling to it always jumps to the top.
    if (clickedPathRef.current !== undefined) {
      clickedPathRef.current = undefined;
      return;
    }
    // Drilling into a component (or backing out) opens a different file and
    // selects within it, which looks like a fresh selection — but the canvas
    // still shows the same page and the instance is already under the pointer.
    // Scrolling here would jump to whichever instance the new path resolves to.
    if (focusChanged) return;
    // Repeated nodes: aim at the instance in play, not the first on the page.
    w.postMessage({ type: MSG.scrollTo, path: selPath, occ: selOccRef.current }, '*');
  }, [selPath, focusPath]);

  // A reload wipes iframe state — clear stale boxes until fresh rects arrive.
  const frameDoc = `${url}-${refreshKey}-${openPageKey}`;
  const [rectsFor, setRectsFor] = React.useState(frameDoc);
  if (rectsFor !== frameDoc) {
    setRectsFor(frameDoc);
    setRects({});
    setCanvasHover(null);
  }

  // Track the canvas width so "Fill" can be expressed in px too — CSS can
  // only animate the frame width between two lengths, not px ↔ 100%.
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const [wrapWidth, setWrapWidth] = React.useState<number | null>(null);
  const [wrapHeight, setWrapHeight] = React.useState<number | null>(null);
  // Width lock (#218): transient, renderer-only. Locking snapshots the pane
  // width the frame is filling, and the layout width keeps using that
  // snapshot instead of the live measurement until unlocked. A typed width or
  // breakpoint click still wins (they set `width`); the % zoom keeps reading the
  // live pane so it still recomputes.
  const [widthLocked, setWidthLocked] = React.useState(false);
  const [lockedFillWidth, setLockedFillWidth] = React.useState<number | null>(null);
  const toggleWidthLock = () => {
    if (!widthLocked && wrapWidth == null) return; // nothing measured to hold yet
    setWidthLocked((on) => !on);
    setLockedFillWidth(customW ?? wrapWidth);
  };
  // While locked, the fill (largest) breakpoint is held at the locked width —
  // typed (1920) or the pane width at lock time — however many other
  // breakpoints were visited since. Smaller breakpoints keep their own widths,
  // and an explicit typed/dragged width still wins.
  const onFillBreakpoint = activeBreakpoint === breakpoints.find((bp) => bp.maxWidth == null)?.id;
  const lockedApplied = widthLocked && lockedFillWidth != null && onFillBreakpoint ? lockedFillWidth : null;
  const width = customW ?? lockedApplied ?? activeButtonWidth;
  // The field always shows the width the preview is actually laid out at —
  // typed, locked, a breakpoint's, or (filling) the pane's — so it never
  // reads blank while a frame of some width is on screen.
  const shownFieldWidth = Math.round(width ?? wrapWidth ?? 0);
  const [wTextFor, setWTextFor] = React.useState<number | null>(null);
  if (wTextFor !== shownFieldWidth) {
    setWTextFor(shownFieldWidth);
    setWText(shownFieldWidth > 0 ? String(shownFieldWidth) : '');
  }
  // The W field (and its unlock control) is hidden in canvas view, so the lock
  // must not outlive it there.
  if (widthLocked && isAllView(activeBreakpoint)) setWidthLocked(false);
  const layoutWrapWidth = wrapWidth;
  const measureWrap = () => {
    const el = wrapRef.current;
    if (!el) return;
    setWrapWidth(el.clientWidth);
    setWrapHeight(el.clientHeight);
  };
  useBeforePaint(measureWrap, []);
  useObserver('resize', () => wrapRef.current, measureWrap);

  // Over-wide frames scale down to fit the whole pane — the frame is the full
  // height of it (no margins), so a wider-than-pane width shows at a smaller
  // scale rather than being inset.
  const fitScale = width
    ? computeFitZoom(width, customH, wrapWidth ?? 0, wrapHeight ?? 0)
    : 1;


  const appMode = React.useContext(AppModeContext);
  const appModeRef = React.useRef(appMode);
  appModeRef.current = appMode;

  // Which breakpoint the canvas is actually sitting in. Picking Tablet or
  // Phone pins a width, so those agree with themselves; Desktop fills the
  // pane and a drag sets its own width, and in both cases the window is what
  // decides — resize it narrow enough and the page is being shown at phone
  // width whatever button was last clicked. Highlight what's true, not what
  // was asked for. Canvas is every breakpoint at once, so it stays put.
  // What the page inside actually gets: a pinned width, but never more than
  // the pane can give it — squeeze the window with Tablet selected and the
  // frame is narrower than 768, so the page is laying out as a phone.
  const shownWidth = Math.min(width ?? Infinity, layoutWrapWidth ?? Infinity);
  const highlightedBreakpoint = React.useMemo(() => {
    if (isAllView(activeBreakpoint)) return activeBreakpoint;
    return breakpointForWidth(shownWidth, breakpoints) || activeBreakpoint;
  }, [activeBreakpoint, shownWidth, breakpoints]);

  // The breakpoint with no max-width — the one that fills the canvas, same as
  // the All view fills it. Whichever breakpoint is base by default,
  // but not assumed to be named 'desktop': any breakpoint can be base.
  const fillsBreakpointId = React.useMemo(() => breakpoints.find((bp) => bp.maxWidth == null)?.id, [breakpoints]);
  const baseBreakpointId = React.useMemo(
    () => breakpoints.find((bp) => bp.base)?.id ?? fillsBreakpointId ?? breakpoints[0]?.id,
    [breakpoints, fillsBreakpointId],
  );
  const editingBreakpointId = React.useMemo(() => {
    if (!baseBreakpointId) return null;
    return editingBreakpointFor(activeBreakpoint, baseBreakpointId);
  }, [activeBreakpoint, baseBreakpointId]);
  const viewEditChrome = React.useMemo(() => {
    if (!editingBreakpointId) return null;
    return viewingEditingChrome({
      active: activeBreakpoint,
      highlighted: highlightedBreakpoint as ActiveBreakpoint,
      editingId: editingBreakpointId,
      labelFor: (id) => breakpoints.find((bp) => bp.id === id)?.label
        ?? (id === ALL_VIEW_MODE ? 'All' : id),
    });
  }, [activeBreakpoint, highlightedBreakpoint, editingBreakpointId, breakpoints]);

  // Any breakpoint change drops the drag-resize override — a click, a 1–5
  // keypress, or App resetting the pane to the base breakpoint when a project opens.
  // The custom view is the drag itself, so it must not clear what the drag just set.
  const [sizeFor, setSizeFor] = React.useState({ active: activeBreakpoint, fills: fillsBreakpointId });
  if (sizeFor.active !== activeBreakpoint || sizeFor.fills !== fillsBreakpointId) {
    setSizeFor({ active: activeBreakpoint, fills: fillsBreakpointId });
    if (!isCustomView(activeBreakpoint)) setCustomW(null);
    if (activeBreakpoint === fillsBreakpointId || isAllView(activeBreakpoint)) setCustomH(null); // fills, so reset the height too
  }

  // The breakpoint manager popover (#211) — opened from its own trigger
  // button in the breakpoint-button row, independent of whether Framework is on.
  const [managerOpen, setManagerOpen] = React.useState(false);
  const manageBtnRef = React.useRef<HTMLButtonElement>(null);

  // Sliding highlight behind the highlighted breakpoint button.
  const btnRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = React.useState<{ left: number; width: number } | null>(null);
  useBeforePaint(() => {
    const el = btnRefs.current[highlightedBreakpoint];
    if (!el) {
      setIndicator(null); // drag-resized "custom" state — no active tab
      return;
    }
    setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
    // Follows the width too, not just the click — resizing the window moves
    // the highlight to whichever breakpoint the canvas now falls in.
  }, [highlightedBreakpoint]);

  const onKey = (e: KeyboardEvent) => {
    const cmd = matchEvent(e, appModeRef.current);
    if (!cmd) return;
    const hit = BREAKPOINT_BUTTONS.find((d) => d.commandId === cmd);
    if (hit) onActiveBreakpointChange(hit.key);
  };
  // global-shortcut: the canvas breakpoint commands, showDesktopBreakpoint through showAllBreakpoints.
  useDomListener(() => window, 'keydown', (e) => {
    if (e instanceof KeyboardEvent) onKey(e);
  });

  // global-shortcut: toggleInteraction.
  useDomListener(() => window, 'keydown', (e) => {
    if (!(e instanceof KeyboardEvent)) return;
    if (matchEvent(e, appModeRef.current) !== 'toggleInteraction') return;
    if (currentEditingPath() || isAllView(activeBreakpointRef.current)) return;
    e.preventDefault();
    const { interaction, setInteraction } = useWorkspaceStore.getState();
    setInteraction(!interaction);
  });

  // Drag-resize from the edge handles. The frame is horizontally centered,
  // so a side handle changes the width by twice the pointer movement.
  const startResize = (edge: 'w' | 'e' | 's') => (e: React.PointerEvent) => {
    e.preventDefault();
    const frame = frameRef.current;
    const wrap = wrapRef.current;
    if (!frame || !wrap) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = frame.offsetWidth;
    const startH = frame.offsetHeight;
    setResizing(true);
    document.body.style.cursor = edge === 's' ? 'row-resize' : 'col-resize';
    const onMove = (ev: PointerEvent) => {
      if (edge === 's') {
        const h = Math.round(startH + (ev.clientY - startY) / fitScale);
        setCustomH(clamp(h, 160, Math.max(160, wrap.clientHeight)));
      } else {
        const dx = (ev.clientX - startX) / fitScale;
        const w = Math.round(startW + (edge === 'e' ? 2 : -2) * dx);
        setCustomW(clamp(w, MIN_PREVIEW_WIDTH, Math.max(MIN_PREVIEW_WIDTH, wrap.clientWidth - 24)));
        onActiveBreakpointChange(CUSTOM_VIEW_MODE);
      }
    };
    const onUp = () => {
      setResizing(false);
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <>
      <div className={`preview-toolbar${editingPath !== null ? ' editing' : ''}`}>
        <div className="preview-toolbar-lead">
          <div className="titlebar-actions">
            <FloatingDelayGroup
              delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
              timeoutMs={TOOLTIP_WARMUP_MS}
            >
              <UndoRedoGroup
                steps={history.steps}
                onUndo={() => void history.undo()}
                onRedo={() => void history.redo()}
                onGoTo={(index) => void history.goTo(index)}
              />
            </FloatingDelayGroup>
          </div>
          <div className="titlebar-divider" role="separator" />
          <div className="preview-toolbar-crumbs">
            {editingPath !== null && (() => {
              // Names the node the way its canvas label does — same icon, same
              // "h1: editing" — so the banner and the edit ring read as one thing.
              // It covers the breadcrumbs only, so undo stays visible and clickable.
              const info = overlayInfo ? overlayInfo(editingPath) : null;
              return (
                <div className="edit-mode-banner" role="status">
                  {info?.label ? (
                    <>
                      {outlineIcon(info)}
                      {inlineEditLabel(info.label, editingPath, editingPath)}
                    </>
                  ) : (
                    'Editing'
                  )}
                  {' — Enter to save · Esc to cancel'}
                </div>
              );
            })()}
            <div className="crumbs">
          {shownCrumbs.map((c, i) => {
            const last = i === shownCrumbs.length - 1;
            if (c.ellipsis) {
              return (
                <React.Fragment key="ellipsis">
                  <span className="crumb-sep">
                    <ChevronRightIcon size={9} />
                  </span>
                  <span
                    className="crumb crumb-more"
                    title={`Show ${c.hidden.length} more: ${c.hidden
                      .map((h) => h.label)
                      .join(' › ')}`}
                    onClick={() => setCrumbsExpandedFor(crumbKey)}
                  >
                    …
                  </span>
                </React.Fragment>
              );
            }
            return (
              <React.Fragment key={`${c.id}-${i}`}>
                {i > 0 && (
                  <span className="crumb-sep">
                    <ChevronRightIcon size={9} />
                  </span>
                )}
                <span
                  className={`crumb ${last ? 'last' : ''}`}
                  title={c.label}
                  onClick={() => onCrumb && onCrumb(c.id)}
                >
                  {c.label}
                </span>
              </React.Fragment>
            );
          })}
            </div>
          </div>
        </div>
        {/* Preview-specific segmented track (not <SegmentedControl>): needs the
            All divider, manage gear, paused/differing chrome, and shortcut tips.
            Visual dials come from --segmented-control-* in PreviewPane.css. */}
        <div className="breakpoint-btns">
          {indicator && <span className="breakpoint-indicator" style={indicator} />}
          <FloatingDelayGroup
            delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
            timeoutMs={TOOLTIP_WARMUP_MS}
          >
            {BREAKPOINT_BUTTONS.map(({ key, commandId, Icon, label }) => {
              const hasCommand = commandId && BY_ID[commandId];
              const projectBp = breakpoints.find((bp) => bp.id === key);
              const paused = Boolean(projectBp?.paused);
              const tipLabel = paused ? pausedBreakpointTooltip(label) : label;
              const btn = (
                <button
                  ref={(el) => {
                    btnRefs.current[key] = el;
                  }}
                  className={`${highlightedBreakpoint === key ? 'on' : ''}${paused ? ' is-paused' : ''}`.trim()}
                  aria-label={paused ? tipLabel : (hasCommand && commandId ? BY_ID[commandId].label : label)}
                  onClick={() => onActiveBreakpointChange(key)}
                >
                  <Icon size={13} />
                  {differingBreakpoints.includes(key) ? (
                    <span className="section-block-dot is-responsive" role="img" aria-hidden="true" />
                  ) : null}
                </button>
              );
              // A project-defined breakpoint (#211) has no registry command
              // (see BREAKPOINT_META above), so it gets a plain label
              // tooltip instead of ShortcutTooltip, which throws on an
              // unknown id. Paused tiers always use an explicit tooltip so
              // unpause stays a manager action (#796).
              const tip = hasCommand && !paused ? (
                <ShortcutTooltip key={key} commandId={commandId} side="bottom">
                  {btn}
                </ShortcutTooltip>
              ) : (
                <Tooltip
                  key={key}
                  side="bottom"
                  content={
                    <div className="s-tooltip-body">
                      <div className="s-tooltip-row">
                        <span className="s-tooltip-label">{tipLabel}</span>
                      </div>
                    </div>
                  }
                >
                  {btn}
                </Tooltip>
              );
              // The All Breakpoints button is a different kind of action from
              // the per-breakpoint width buttons, so it sits behind a divider.
              return key === ALL_BREAKPOINTS_BUTTON.key ? (
                <React.Fragment key={key}>
                  <span className="breakpoint-divider" role="separator" aria-orientation="vertical" />
                  {tip}
                </React.Fragment>
              ) : tip;
            })}
          </FloatingDelayGroup>
          <button
            ref={manageBtnRef}
            className="breakpoint-manage-btn"
            aria-label="Manage breakpoints"
            title="Manage breakpoints"
            onClick={() => setManagerOpen((open) => !open)}
          >
            <GearIcon size={13} />
          </button>
          {managerOpen && manageBtnRef.current && (
            <BreakpointManagerPopover
              anchorEl={manageBtnRef.current}
              breakpoints={breakpoints}
              onChange={onBreakpointsChange}
              onSetBase={onBreakpointSetBase}
              onPause={onBreakpointPause}
              onDelete={onBreakpointDelete}
              onClose={() => setManagerOpen(false)}
            />
          )}
          {viewEditChrome ? (
            <span className="bp-view-edit" title={viewEditChrome.text} data-kind={viewEditChrome.kind}>
              {viewEditChrome.text}
            </span>
          ) : null}
        </div>
        <div className="preview-toolbar-end">
          {/* One inset shell (#859). Each button still lights, opens, and
              disables on its own; the size fields stay a separate group. */}
          <div className="guides-interaction">
            <button
              type="button"
              className={`guides-toggle${guides.visible ? ' is-on' : ''}`}
              aria-label="Guides"
              aria-pressed={guides.visible}
              aria-haspopup="dialog"
              aria-expanded={guidesOpen}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={onGuidesClick}
            >
              <GuidesIcon size={13} />
            </button>
            <span className="guides-interaction-divider" role="separator" aria-orientation="vertical" />
            <ShortcutTooltip commandId="toggleInteraction" side="bottom">
              <button
                type="button"
                className={`interaction-toggle${interaction ? ' is-on' : ''}`}
                aria-label="Interaction"
                aria-pressed={interaction}
                disabled={isAllView(activeBreakpoint)}
                onMouseDown={(e) => {
                  if (currentEditingPath()) e.preventDefault();
                }}
                onClick={() => {
                  if (currentEditingPath()) return;
                  setInteraction(!interaction);
                }}
              >
                <CursorPointerIcon size={13} />
              </button>
            </ShortcutTooltip>
          </div>
          <button
            type="button"
            className={`show-hidden-toggle${showSiteHidden ? ' is-on' : ''}`}
            aria-label="Show hidden"
            aria-pressed={showSiteHidden}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => toggleShowSiteHidden()}
          >
            <ShowIcon size={13} />
          </button>
          {guidesOpen && (
            <ColumnGuidesModal
              settings={guides}
              siteColumns={siteColumns}
              onVisible={(visible) => commitGuides({ ...guidesRef.current, visible })}
              onChange={changeGuides}
              onClose={() => setGuidesOpen(false)}
            />
          )}
          {!isAllView(activeBreakpoint) && (
          <div className="wh-fields">
            <div className="wh-field" title="Frame width — blank fills the pane">
              <button
                type="button"
                className={`wh-lock ${widthLocked ? 'is-locked' : ''}`}
                aria-label={widthLocked ? 'Unlock width' : 'Lock width'}
                aria-pressed={widthLocked}
                onClick={toggleWidthLock}
              >
                {widthLocked ? <LockedIcon size={11} /> : 'W'}
              </button>
              <input
                type="text"
                inputMode="numeric"
                aria-label="Width"
                className={widthLocked ? 'is-locked' : undefined}
                placeholder="Auto"
                value={wText}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applyTypedWidth(e.currentTarget.value);
                  else resetOnMinus(resetW)(e);
                }}
                onBlur={(e) => {
                  if (pendingWidth !== null) applyTypedWidth(e.currentTarget.value);
                }}
                onChange={(e) => commitCustomW(e.target.value)}
              />
            </div>
            <label className="wh-field" title="Frame height — blank fills the pane">
              <span>H</span>
              <input
                type="text"
                inputMode="numeric"
                aria-label="Height"
                placeholder="Auto"
                value={hText}
                onKeyDown={resetOnMinus(resetH)}
                onChange={(e) => commitCustomH(e.target.value)}
              />
            </label>
            <label className="wh-field" title="Applied zoom — shrinks to fit when the frame is wider than the pane">
              <span>%</span>
              <input
                type="text"
                aria-label="Zoom"
                readOnly
                onKeyDown={resetOnMinus(() => { resetW(); resetH(); })}
                value={Math.round(fitScale * 100)}
              />
            </label>
          </div>
          )}
        </div>
      </div>

      <div className="preview-frame-wrap" ref={wrapRef}>
        {url && isAllView(activeBreakpoint) ? (
          <CanvasView
            url={url}
            refreshKey={refreshKey ?? 0}
            breakpoints={breakpoints}
            guides={paintedGuides}
            canvasHide={canvasHide}
            generationFrameId={baseBreakpointId ?? null}
            onGenerationFrame={onGenerationFrame}
          />
        ) : url ? (
          <div
            ref={frameRef}
            className={`frame-sized ${width ? '' : 'full'} ${resizing ? 'resizing' : ''}`}
            style={{
              width: width ?? layoutWrapWidth ?? '100%',
              maxWidth: width ? 'none' : '100%',
              ...(customH != null
                ? { height: customH, bottom: 'auto' }
                : fitScale < 1
                  ? { height: (wrapHeight ?? 0) / fitScale, bottom: 'auto' }
                  : {}),
              ...(fitScale < 1
                ? { transform: `translateX(-50%) scale(${fitScale})`, transformOrigin: 'top center' }
                : {}),
            }}
          >
            <div className="frame-clip">
              <iframe
                key={frameDoc}
                ref={iframeRef}
                src={`${url}#${HASH.design}`}
                title="Site preview"
                onLoad={() => {
                  registerFrame();
                  sendTrack();
                  sendInteraction();
                  sendGuides();
                  askSiteColumns();
                }}
              />
              {/* Editing a component: the page stays in context and everything
                  around the instance dims, so the piece being worked on is
                  the only lit part of the canvas. A layout has no "around" —
                  it wraps the whole page — so it lights all of it by drawing
                  nothing. */}
              {focusPath &&
                !focusWhole &&
                onePerPlace(rects[focusPath]).map((r, i) => (
                  <div
                    key={`focus-${i}`}
                    className="node-focus"
                    style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
                  />
                ))}
              {/* What the style panel's spacing box is pointing at: the strip of
                  the page that side is holding open, in the colour of the box it
                  belongs to. Under the outlines, over the page. */}
              {spacingHover &&
                selPath &&
                isSpacingKind(spacingHover.kind) &&
                spacingBands(
                  (rects[selPath] || [])[selOcc ?? 0] || (rects[selPath] || [])[0],
                  (spacing[selPath] || [])[selOcc ?? 0] || (spacing[selPath] || [])[0],
                  spacingHover.kind,
                  spacingHover.sides
                ).map((b, i) => (
                  <div
                    // Padding and margin have one band per side; gap has one
                    // per space between children, so several share a side and
                    // the side alone is not a key.
                    key={`sp-${b.side}-${i}`}
                    className={`spacing-band is-${spacingHover.kind}`}
                    style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
                  >
                    <span className="spacing-band-label">
                      {spacingHover.labels?.[b.side] || `${Math.round(b.side === 'left' || b.side === 'right' ? b.w : b.h)}px`}
                    </span>
                  </div>
                ))}
              {!interaction && (() => {
                type OutlineTarget = { path: string; type: 'hover' | 'sel'; occ: number | null };
                const targets: OutlineTarget[] = [];
                // No second outline on the thing already outlined as selected —
                // the same node AND the same copy of it (see hoverIsSelection).
                const selectedPaths = selPaths && selPaths.length > 0 ? selPaths : selPath ? [selPath] : [];
                const hoverOnOther = selectedPaths.some((path) =>
                  path !== selPath && hoverIsSelection({ path: hoverPath, occ: hoverOccUsed }, { path, occ: null }),
                );
                if (hoverPath && !hoverIsSelection({ path: hoverPath, occ: hoverOccUsed }, { path: selPath, occ: selOcc }) && !hoverOnOther) {
                  targets.push({ path: hoverPath, type: 'hover', occ: hoverOccUsed });
                }
                for (const path of selectedPaths) {
                  targets.push({ path, type: 'sel', occ: path === selPath ? selOcc : null });
                }
                return targets;
              })()
                .flatMap((o) => {
                  // A loop child renders once per item — one box per
                  // instance, each labelled, so an instance further down the
                  // page still says what it is.
                  const all = rects[o.path];
                  const info = overlayInfo ? overlayInfo(o.path) : null;
                  if (!all || !info) return [];
                  // One box, not one per loop item, unless the hover came from
                  // the structure (which points at the node, not an instance) —
                  // and then one per place, since the same place reported twice
                  // would paint the fill twice (see onePerPlace).
                  const list =
                    o.occ == null ? onePerPlace(all) : all[o.occ] ? [all[o.occ]] : all.slice(0, 1);
                  return list.map((r: OutlineBox, i: number) => (
                    <div
                      key={`${o.type}-${o.path}-${i}`}
                      className={`node-outline ${o.type} ${info.kind}${info.bound ? ' bound' : ''}${o.path === editingPath ? ' editing' : ''}`}
                      style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
                    >
                      <span className={`node-outline-tag ${r.y < 20 ? 'inside' : ''}`}>
                        {outlineIcon(info)}
                        {inlineEditLabel(info.label, o.path, editingPath)}
                        {info.clientDirective && (
                          <span className="outline-island-badge">{info.clientDirective}</span>
                        )}
                      </span>
                    </div>
                  ));
                })}
            </div>
            <div className="rz-handle rz-w" onPointerDown={startResize('w')} />
            <div className="rz-handle rz-e" onPointerDown={startResize('e')} />
            <div className="rz-handle rz-s" onPointerDown={startResize('s')} />
            {resizing && (
              <div className="rz-readout">
                {Math.round(width ?? layoutWrapWidth ?? 0)} × {customH ?? frameRef.current?.offsetHeight ?? ''}
              </div>
            )}
          </div>
        ) : (
          <div className="preview-placeholder">
            {devStatus === 'starting' ? (
              <>
                <div className="spinner" />
                <div>Starting Astro dev server…</div>
              </>
            ) : devStatus === 'on' ? (
              // The server is up; there is simply no page to show. Saying
              // "offline" here — with a button that restarts a healthy server —
              // sent at least one person debugging Astro for an hour (issue #7).
              <div className="offline-title">Nothing selected to preview. Pick a page on the left.</div>
            ) : (
              <DevOffline devLog={devLog} devDiag={devDiag} onRestart={onRestart} />
            )}
          </div>
        )}
      </div>
    </>
  );
}

// The offline state. A raw Astro log is only useful to someone who already
// knows what went wrong, so lead with the diagnosis (see dev:diagnose) and
// keep the log a click away for the cases it doesn't cover.
const NODE_URL = 'https://nodejs.org/en/download';

function DevOffline({
  devLog,
  devDiag,
  onRestart,
}: {
  devLog?: string | readonly unknown[] | null;
  devDiag?: DevDiag | null;
  onRestart?: () => void;
}) {
  const logText = typeof devLog === 'string' ? devLog : Array.isArray(devLog) ? devLog.join('\n') : '';
  const [showLog, setShowLog] = React.useState(false);
  const kind = devDiag?.kind;
  const known = kind === 'no-node' || kind === 'node-too-old' || kind === 'no-deps';

  let title = 'Preview is offline.';
  let detail: string | null = null;
  let action: { label: string; url: string } | null = null;

  if (kind === 'no-node') {
    title = "Node.js isn't installed — or isn't where this app can see it.";
    detail =
      'Astro needs Node.js to run. AtomCrafter looks on the system path, your login ' +
      "shell's path, and the usual Homebrew, nvm, fnm, volta, asdf and mise " +
      'locations, and found nothing. Install Node, then start the server again.';
    action = { label: 'Get Node.js', url: NODE_URL };
  } else if (kind === 'node-too-old' && devDiag) {
    title = `Node ${devDiag.nodeVersion} is too old for this project.`;
    detail = `astro ${devDiag.astroVersion} needs Node ${devDiag.requires}. Install a newer Node — if you use a version manager, the one it picks in this project's folder is the one AtomCrafter will use.`;
    action = { label: 'Get Node.js', url: NODE_URL };
  } else if (kind === 'no-deps') {
    title = "This project's dependencies aren't installed.";
    detail =
      'Astro was not found in node_modules. Starting the server installs them ' +
      'automatically — if that keeps failing, the log below has the reason.';
  }

  return (
    <>
      <div className={known ? 'offline-title' : undefined}>{title}</div>
      {detail && <p className="offline-detail">{detail}</p>}
      <div className="offline-actions">
        <button onClick={onRestart}>Start dev server</button>
        {action && (
          <button
            className="ghost"
            onClick={() => {
              void ipc.shell.openExternal(action.url).then((r) => {
                if (!r.ok) console.error(r.error.message);
              });
            }}
          >
            {action.label}
          </button>
        )}
      </div>
      {/* Always available: the diagnosis names the common failures, not the
          project's own build errors, which is what the log is for. */}
      {devDiag?.nodePath && (
        <div className="offline-meta">
          Using Node {devDiag.nodeVersion || '?'} — {devDiag.nodePath}
        </div>
      )}
      {logText && (
        <>
          <button className="ghost offline-log-toggle" onClick={() => setShowLog((v) => !v)}>
            {showLog ? 'Hide log' : 'Show log'}
          </button>
          {showLog && <pre className="offline-log">{logText}</pre>}
        </>
      )}
    </>
  );
}
