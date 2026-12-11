import { DND, ROUTE } from '../../../shared/canvasProtocol.ts';
import React, { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { PaletteComponent } from '../../client/page/usePageStore.ts';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import { CloseIcon, ChevronDownIcon, ChevronRightIcon, ComponentPlusIcon, ElementComponentIcon, FileIcon, FolderIcon, FolderOpenIcon, FolderPlusIcon, LayoutIcon, SearchIcon, TrashIcon } from '../../primitives/icons/index.ts';
import { rankInsertItems } from '../../primitives/insertRank.js';
import FolderTree, { type FolderTreeNode } from '../../primitives/ui/FolderTree.tsx';
import { setDrag, clearDrag } from '../../client/drag/dragState.js';
import useDismiss from '../../primitives/ui/useDismiss.js';
import Tooltip, { FloatingDelayGroup } from '../../primitives/ui/Tooltip.tsx';
import ShortcutTooltip from '../../primitives/shortcuts/ShortcutTooltip.tsx';
import {
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../../primitives/ui/tooltipTimings.ts';

export type { PaletteComponent };

// The hover preview's width (see .comp-preview) and its distance from the row.
const PREVIEW_WIDTH = 360;
// The design is drawn at a 1440x810 (16:9) desktop viewport and scaled down
// to the card, so it shows the layout as it was meant to be seen.
const PREVIEW_VIEWPORT = { width: 1440, height: 810 };
const PREVIEW_GAP = 10;

// PascalCase → spaced display name (ButtonArrow → Button Arrow).
const prettyName = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

function folderPaths(folders: string[], components: PaletteComponent[]): string[] {
  const set = new Set(folders.filter(Boolean));
  for (const comp of components) {
    const home = comp.folder || '';
    if (!home) continue;
    const parts = home.split('/');
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join('/'));
  }
  return [...set];
}

function childFolders(parent: string, paths: string[]): string[] {
  return paths
    .filter((folder) => {
      if (folder === parent) return false;
      if (!parent) return !folder.includes('/');
      return folder.startsWith(`${parent}/`) && !folder.slice(parent.length + 1).includes('/');
    })
    .sort((a, b) => a.localeCompare(b));
}

function componentTree(folders: string[], components: PaletteComponent[], parent = ''): FolderTreeNode<PaletteComponent>[] {
  const paths = parent === '' ? folderPaths(folders, components) : folders;
  const nested = childFolders(parent, parent === '' ? paths : folders).map((folder) => ({
    kind: 'folder' as const,
    label: folder.split('/').pop() || folder,
    path: folder,
    children: componentTree(paths, components, folder),
  }));
  const files = components
    .filter((comp) => (comp.folder || '') === parent)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((comp) => ({ kind: 'leaf' as const, label: comp.path, data: comp }));
  return [...nested, ...files];
}

/** `src/components` is the root of the tree. It starts open. Folders inside it start closed. */
function componentRoot(folders: string[], components: PaletteComponent[]): FolderTreeNode<PaletteComponent>[] {
  return [{
    kind: 'folder',
    label: 'components',
    path: '',
    defaultOpen: true,
    children: componentTree(folders, components),
  }];
}

/** Where a component is used outside the open file. */
export interface ComponentUsageFile {
  rel: string;
  path: string;
  kind: string;
  count: number;
}

export interface ComponentUsageResult {
  files?: ComponentUsageFile[];
  total?: number;
  error?: string | null;
}

/** An instance of a component in the currently open file. */
export interface PageInstance {
  id: string;
}

/** Selection the convert button would act on, or why it cannot. */
export interface CreateFromSelection {
  name?: string;
  label?: string;
  props?: string[];
  reason?: string;
}

export interface CreateComponentOptions {
  withProps: boolean;
  folder?: string;
}

export interface PalettePanelProps {
  components: PaletteComponent[];
  devUrl?: string | null;
  onInsert: (name: string) => void;
  onDragBegin?: () => void;
  onCreateComponent: (name: string, options: CreateComponentOptions) => void;
  // A new component from nothing, opened for editing once it exists.
  onCreateBlankComponent: (name: string, options?: { folder?: string }) => void;
  folders?: string[];
  onCreateFolder?: (name: string) => void;
  onMoveComponent?: (comp: PaletteComponent, folder: string) => Promise<boolean> | boolean | void;
  // Removes a component's file, after asking.
  onDeleteComponent?: (comp: PaletteComponent) => void;
  onDeleteFolder?: (folder: string) => Promise<void> | void;
  // Where a component is used: `onUsage(comp)` answers with the files holding
  // instances, `onOpenUsage` opens one, and `pageInstances` lists the ones in
  // the file that's already open.
  onUsage?: (comp: PaletteComponent) => Promise<ComponentUsageResult | null | undefined> | ComponentUsageResult | null | undefined;
  onOpenUsage?: (entry: ComponentUsageFile) => void;
  pageInstances?: (name: string) => PageInstance[];
  onSelectInstance?: (id: string) => void;
  // What making a component would take: the selected element's suggested name,
  // or why there's nothing to make one from.
  createFrom?: CreateFromSelection | null;
  // Bumped by ⌘⇧A — the same press that brings this panel up asks for the name.
  createRequest?: number;
  toComponentName: (input: unknown) => string;
  componentNameError: (input: unknown, taken?: string[]) => string | null;
}

interface UsagePopupState {
  name: string;
  anchor: { left: number; top: number; bottom: number };
  files: ComponentUsageFile[] | null;
  error?: string | null;
}

interface PreviewState {
  name: string;
  left: number;
  top: number;
}

export default function PalettePanel({
  components,
  devUrl,
  onInsert,
  onDragBegin,
  onCreateComponent,
  // A new component from nothing, opened for editing once it exists.
  onCreateBlankComponent,
  folders = [],
  onCreateFolder,
  onMoveComponent,
  // Removes a component's file, after asking.
  onDeleteComponent,
  onDeleteFolder,
  // Where a component is used: `onUsage(comp)` answers with the files holding
  // instances, `onOpenUsage` opens one, and `pageInstances` lists the ones in
  // the file that's already open.
  onUsage,
  onOpenUsage,
  pageInstances,
  onSelectInstance,
  // What making a component would take: the selected element's suggested name,
  // or why there's nothing to make one from.
  createFrom,
  // Bumped by ⌘⇧A — the same press that brings this panel up asks for the name.
  createRequest = 0,
  toComponentName,
  componentNameError,
}: PalettePanelProps) {
  const [query, setQuery] = useState('');
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const componentDrag = useRef(false);
  const [creating, setCreating] = useState(false);
  const [creatingBlank, setCreatingBlank] = useState(false);
  const [newFolder, setNewFolder] = useState(false);

  // The open instances popup: which component, where to draw it, and what the
  // scan came back with (null while it is still running).
  const [usage, setUsage] = useState<UsagePopupState | null>(null); // {name, left, top, files|null}
  const usageRef = useRef<HTMLDivElement>(null);
  useDismiss(usageRef, !!usage, () => setUsage(null));
  const openUsage = async (comp: PaletteComponent, anchor: Element) => {
    cancelPreview();
    const rect = anchor.getBoundingClientRect();
    // The row it belongs to, not a position — where the popup goes depends on
    // how tall it turns out to be, which only it can measure.
    setUsage({
      name: comp.name,
      anchor: { left: rect.left, top: rect.top, bottom: rect.bottom },
      files: null,
    });
    const found = await onUsage?.(comp);
    setUsage((u) =>
      u && u.name === comp.name ? { ...u, files: found?.files || [], error: found?.error || null } : u
    );
  };

  const canCreate = !!createFrom?.name;
  const tipBody = (text: string) => (
    <div className="s-tooltip-body">
      <div className="s-tooltip-row">
        <span className="s-tooltip-label">{text}</span>
      </div>
    </div>
  );
  const convertButton = (
    <button
      className="ghost"
      aria-label="Convert to component"
      disabled={!canCreate}
      onClick={() => setCreating(true)}
    >
      <ElementComponentIcon size={14} />
    </button>
  );
  // The shortcut arrives as a bumped number rather than a flag, so pressing it
  // again after cancelling opens the dialog again.
  const firstRequest = useRef(createRequest);
  useEffect(() => {
    if (createRequest === firstRequest.current) return;
    firstRequest.current = createRequest;
    if (canCreate) setCreating(true);
  }, [createRequest]);
  const [preview, setPreview] = useState<PreviewState | null>(null); // {name, left, top}
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
  }, []);

  // The same rule the insert palette searches by (src/insertRank.js): words,
  // each landing on a name or on a folder, so `form input` is the Input in the
  // Form folder. The tree uses that answer for which rows stay visible.
  const list = rankInsertItems(components, query);
  const searching = query.trim() !== '';
  const tree = React.useMemo(
    () => componentRoot(folders, components),
    [folders, components],
  );

  const schedulePreview = (comp: PaletteComponent) => (e: MouseEvent<HTMLDivElement>) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    const rect = e.currentTarget.getBoundingClientRect();
    // Beside the row, on whichever side has room: the panel can sit on either
    // edge of the window, and a preview that opens off-screen shows nothing.
    const fitsRight = rect.right + PREVIEW_GAP + PREVIEW_WIDTH + PREVIEW_GAP <= window.innerWidth;
    const left = fitsRight
      ? rect.right + PREVIEW_GAP
      : Math.max(PREVIEW_GAP, rect.left - PREVIEW_GAP - PREVIEW_WIDTH);
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - 260));
    hoverTimer.current = setTimeout(() => setPreview({ name: comp.name, left, top }), 450);
  };

  const cancelPreview = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    setPreview(null);
  };

  const allowFolderDrop = (event: React.DragEvent, folder: string) => {
    if (!event.dataTransfer.types.includes('atom/component-path')) return;
    event.preventDefault();
    setDropFolder((current) => (current === folder ? current : folder));
  };

  const dropOnFolder = (event: React.DragEvent, folder: string) => {
    if (!event.dataTransfer.types.includes('atom/component-path')) return;
    event.preventDefault();
    setDropFolder(null);
    const dragged = event.dataTransfer.getData('atom/component-path');
    const comp = components.find((item) => item.path === dragged);
    if (!comp || (comp.folder || '') === folder) return;
    void onMoveComponent?.(comp, folder);
  };

  const folderDelete = (folder: string) => (
    <button
      type="button"
      className="ghost palette-folder-delete"
      aria-label={`Delete ${folder} folder`}
      onClick={(e) => {
        e.stopPropagation();
        void onDeleteFolder?.(folder);
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <TrashIcon size={13} />
    </button>
  );

  usePanelViewHead(
    <h2>Components</h2>,
    <FloatingDelayGroup
      delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
      timeoutMs={TOOLTIP_WARMUP_MS}
    >
      <Tooltip content={tipBody('New folder')} side="bottom">
        <span className="tip-anchor">
          <button
            className="ghost"
            aria-label="New folder"
            onClick={() => setNewFolder(true)}
          >
            <FolderPlusIcon size={14} />
          </button>
        </span>
      </Tooltip>
      <Tooltip content={tipBody('New component')} side="bottom">
        <span className="tip-anchor">
          <button
            className="ghost"
            aria-label="New component"
            onClick={() => setCreatingBlank(true)}
          >
            <ComponentPlusIcon size={14} />
          </button>
        </span>
      </Tooltip>
      {canCreate ? (
        <ShortcutTooltip commandId="makeComponent" side="bottom">
          <span className="tip-anchor">{convertButton}</span>
        </ShortcutTooltip>
      ) : (
        <Tooltip
          content={tipBody(createFrom?.reason || 'Convert to component')}
          side="bottom"
        >
          <span className="tip-anchor">{convertButton}</span>
        </Tooltip>
      )}
    </FloatingDelayGroup>,
  );

  return (
    <>
      <div  className={`panel__body__search`}>
        <div className="palette-search">
          <SearchIcon size={14} />
          <input
            value={query}
            placeholder="Search components"
            aria-label="Search components"
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div
        className={`panel__body__view file-browser palette-tree${dropFolder === '' ? ' is-drop' : ''}`}
        onMouseLeave={cancelPreview}
        onDragOver={(event) => allowFolderDrop(event, '')}
        onDrop={(event) => dropOnFolder(event, '')}
        onDragLeave={(e) => {
          if (!componentDrag.current) return;
          const next = e.relatedTarget;
          if (!(next instanceof Node) || e.currentTarget.contains(next)) return;
          setDropFolder(null);
          onDragBegin?.();
        }}
      >
        {newFolder && (
          <div className="asset-folder">
            <input
              autoFocus
              placeholder="Folder name"
              aria-label="New folder name"
              onBlur={(e) => {
                setNewFolder(false);
                const name = e.target.value.trim().replace(/^\/+|\/+$/g, '');
                if (name) onCreateFolder?.(name);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  e.currentTarget.value = '';
                  e.currentTarget.blur();
                }
              }}
            />
          </div>
        )}
        <FolderTree
          nodes={tree}
          defaultOpen={false}
          dropPath={dropFolder}
          isVisible={searching ? (comp) => list.some((item) => item.path === comp.path) : undefined}
          showFolder={searching ? (path, label) => `${path} ${label}`.toLowerCase().includes(query.trim().toLowerCase()) : undefined}
          onFolderDragOver={allowFolderDrop}
          onFolderDrop={dropOnFolder}
          renderLeaf={(comp) => (
            <div
              className="palette-item"
              draggable
              title="Drag into a folder, into Structure, or double-click to add to the page"
              onMouseEnter={schedulePreview(comp)}
              onMouseLeave={cancelPreview}
              onDragStart={(e) => {
                cancelPreview();
                componentDrag.current = true;
                e.dataTransfer.setData(DND.component, comp.name);
                e.dataTransfer.setData('atom/component-path', comp.path);
                e.dataTransfer.effectAllowed = 'copyMove';
                setDrag({ kind: 'component' });
              }}
              onDragEnd={() => {
                componentDrag.current = false;
                setDropFolder(null);
                clearDrag();
              }}
              onDoubleClick={() => onInsert(comp.name)}
            >
              <span className="icon"><ElementComponentIcon size={14} /></span>
              <span className="label">
                {prettyName(comp.name)}
                {comp.instances != null && (
                  <div className="sub">
                    <button
                      type="button"
                      className="palette-instances"
                      disabled={!comp.instances}
                      onClick={(e) => { e.stopPropagation(); openUsage(comp, e.currentTarget); }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                      onDragStart={(e) => e.preventDefault()}
                    >
                      {comp.instances} instance{comp.instances === 1 ? '' : 's'}
                    </button>
                  </div>
                )}
              </span>
              {onDeleteComponent && (
                <button
                  type="button"
                  className="ghost palette-delete"
                  aria-label={`Delete ${comp.name}`}
                  title={`Delete ${comp.name}`}
                  onClick={(e) => { e.stopPropagation(); onDeleteComponent(comp); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onDragStart={(e) => e.preventDefault()}
                >
                  <TrashIcon size={13} />
                </button>
              )}
            </div>
          )}
          renderFolderHead={({ label, path, open, toggleOpen, leaves }) => (
            <div className="fb-folder">
              <button type="button" className="fb-folder-head ghost" onClick={toggleOpen} aria-expanded={open}>
                <span className="fb-caret">
                  {open ? <ChevronDownIcon size={11} /> : <ChevronRightIcon size={11} />}
                </span>
                <span className="fb-folder-icon">
                  {open ? <FolderOpenIcon size={12} /> : <FolderIcon size={12} />}
                </span>
                <span className="fb-name">{label}</span>
                <span className="fb-count">{leaves.length}</span>
              </button>
              {path ? folderDelete(path) : null}
            </div>
          )}
        />
        {searching && list.length === 0 && !folders.some((folder) => folder.toLowerCase().includes(query.trim().toLowerCase())) && !'components'.includes(query.trim().toLowerCase()) && (
          <div className="props-empty">
            {components.length === 0 ? (
              <>
                No components found in <code>src/components</code>.
              </>
            ) : (
              <>No components match “{query.trim()}”.</>
            )}
          </div>
        )}
      </div>

      {creating && (
        <CreateComponentModal
          suggested={createFrom?.name || ''}
          taken={components.map((c) => c.name)}
          folders={folders}
          from={createFrom?.label || 'the selection'}
          onClose={() => setCreating(false)}
          props={createFrom?.props || []}
          toComponentName={toComponentName}
          componentNameError={componentNameError}
          onCreate={(name, options) => {
            setCreating(false);
            onCreateComponent(name, options);
          }}
        />
      )}

      {creatingBlank && (
        <CreateComponentModal
          blank
          suggested=""
          taken={components.map((c) => c.name)}
          folders={folders}
          onClose={() => setCreatingBlank(false)}
          toComponentName={toComponentName}
          componentNameError={componentNameError}
          onCreate={(name, options) => {
            setCreatingBlank(false);
            onCreateBlankComponent(name, options.folder ? { folder: options.folder } : undefined);
          }}
        />
      )}

      {usage && (
        <InstancesPopup
          ref={usageRef}
          name={usage.name}
          anchor={usage.anchor}
          files={usage.files}
          error={usage.error}
          here={pageInstances ? pageInstances(usage.name) : []}
          onClose={() => setUsage(null)}
          onOpen={(entry) => { setUsage(null); onOpenUsage?.(entry); }}
          onSelect={(id) => { setUsage(null); onSelectInstance?.(id); }}
        />
      )}

      {preview && devUrl && (
        <div className="comp-preview" style={{ left: preview.left, top: preview.top }}>
          <div className="comp-preview-title">{prettyName(preview.name)}</div>
          <div className="comp-preview-frame">
            <iframe
              src={`${devUrl}${ROUTE.preview}?c=${encodeURIComponent(preview.name)}`}
              title={`${preview.name} preview`}
              style={{
                width: PREVIEW_VIEWPORT.width,
                height: PREVIEW_VIEWPORT.height,
                transform: `scale(${PREVIEW_WIDTH / PREVIEW_VIEWPORT.width})`,
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

interface CreateComponentModalProps {
  suggested: string;
  taken: string[];
  folders?: string[];
  from?: string;
  props?: string[];
  blank?: boolean;
  onClose: () => void;
  onCreate: (name: string, options: CreateComponentOptions) => void;
  toComponentName: (input: unknown) => string;
  componentNameError: (input: unknown, taken?: string[]) => string | null;
}

// Naming the component being made. What's typed is not what's saved — a name
// is a filename, an import and a tag all at once — so the field shows the name
// it will actually be given as you type, and won't create one that collides
// with a component already in the project.
function CreateComponentModal({ suggested, taken, folders = [], from, props = [], blank = false, onClose, onCreate, toComponentName, componentNameError }: CreateComponentModalProps) {
  const [text, setText] = useState(suggested);
  const [folder, setFolder] = useState('');
  const [withProps, setWithProps] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const name = toComponentName(text);
  const error = componentNameError(text, taken);
  // Only once there's something to say about: an empty field on the way to a
  // name isn't a mistake yet.
  const shown = text.trim() ? error : null;
  const dest = folder.trim().replace(/^\/+|\/+$/g, '');
  const hintPath = dest
    ? `src/components/${dest}/${name || 'Name'}.astro`
    : `src/components/${name || 'Name'}.astro`;
  const submit = () => { if (!error) onCreate(name, { withProps, ...(dest ? { folder: dest } : {}) }); };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e: MouseEvent<HTMLDivElement>) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={blank ? "New component" : "Convert to component"}>
        <div className="modal-header">{blank ? "New component" : "Convert to component"}</div>
        <div className="modal-body">
          <div>
            <label>Name</label>
            <input
              ref={inputRef}
              value={text}
              spellCheck={false}
              placeholder="Card"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit();
                else if (e.key === 'Escape') onClose();
              }}
            />
            {shown ? (
              <div className="error-text">{shown}</div>
            ) : (
              <div className="hint-text">
                {blank ? (
                  <>A new component with a div, a style block and a script block, saved as{' '}</>
                ) : (
                  <>{from} becomes <code>&lt;{name || 'Name'} /&gt;</code>, saved as{' '}</>
                )}
                <code>{hintPath}</code>
              </div>
            )}
          </div>
          <div>
            <label htmlFor="component-folder">Folder</label>
            <input
              id="component-folder"
              aria-label="Folder"
              value={folder}
              list="component-folders"
              spellCheck={false}
              placeholder="src/components"
              onChange={(e) => setFolder(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit();
                else if (e.key === 'Escape') onClose();
              }}
            />
            <datalist id="component-folders">
              {folders.map((entry) => <option key={entry} value={entry} />)}
            </datalist>
          </div>
          {/* What the markup reads from the page it's leaving. Moved as-is it
              would name values that aren't there any more; taken as props, the
              component keeps working and the instance passes them straight
              back in under the same names. */}
          {props.length > 0 && (
            <label className="check-row">
              <input
                type="checkbox"
                checked={withProps}
                onChange={(e) => setWithProps(e.target.checked)}
              />
              <span>
                Take {props.length === 1 ? 'this page value' : `these ${props.length} page values`} as
                props: {props.map((p) => <code key={p}>{p}</code>).reduce<ReactNode[]>((all, one, i) => (i ? [...all, ', ', one] : [one]), [])}
              </span>
            </label>
          )}
        </div>
        <div className="modal-footer">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!!error} onClick={submit}>
            Create
          </button>
        </div>
      </div>
    </div>
  );
}

interface InstancesPopupProps {
  name: string;
  anchor: { left: number; top: number; bottom: number };
  files: ComponentUsageFile[] | null;
  error?: string | null;
  here: PageInstance[];
  onClose: () => void;
  onOpen: (entry: ComponentUsageFile) => void;
  onSelect: (id: string) => void;
}

// Which pages and components hold instances of one component, and a way into
// each of them. The instances on the file already open come first and are
// individually selectable — those are the ones a click can actually take you
// to. Everything else is a file to open, with how many it holds.
const InstancesPopup = React.forwardRef<HTMLDivElement, InstancesPopupProps>(function InstancesPopup(
  { name, anchor, files, error, here, onClose, onOpen, onSelect },
  ref
) {
  const elsewhere = files || [];
  // Placed against the row that opened it, measured rather than guessed: the
  // palette is a tall scrolling list, and a popup for a row near the bottom
  // used to be pushed up the screen by a fixed amount until it had nothing to
  // do with the thing that was clicked. Below the row when it fits, above it
  // when it doesn't, and only then clamped to the window.
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el || !anchor) return;
    const margin = 8;
    const h = el.offsetHeight;
    const w = el.offsetWidth;
    // A window that reports no size can't be fitted into: keep the popup on its
    // row rather than clamping it to a corner of a viewport that isn't there.
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const below = anchor.bottom + 6;
    const top =
      !vh || below + h <= vh - margin
        ? below
        : Math.max(margin, Math.min(anchor.top - 6 - h, vh - margin - h));
    const left = vw ? Math.max(margin, Math.min(anchor.left, vw - margin - w)) : anchor.left;
    setPlace((p) => (p && p.top === top && p.left === left ? p : { top, left }));
    // Re-measured when the list lands: what fits below changes with it.
  }, [anchor, files, here.length, error]);

  return (
    <div
      className="instances-popup"
      style={{ left: place ? place.left : anchor.left, top: place ? place.top : anchor.bottom + 6 }}
      ref={(node) => {
        boxRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      }}
    >
      <div className="instances-head">
        <span>{prettyName(name)} instances</span>
        <button className="ghost" aria-label="Close" onClick={onClose}>
          <CloseIcon size={12} />
        </button>
      </div>

      {here.length > 0 && (
        <div className="instances-group">
          <div className="instances-label">On this page</div>
          {here.map((inst, i) => (
            <button
              key={inst.id}
              type="button"
              className="instances-row"
              onClick={() => onSelect(inst.id)}
            >
              <span className="icon"><ElementComponentIcon size={13} /></span>
              <span className="instances-name">{prettyName(name)}{here.length > 1 ? ` ${i + 1}` : ''}</span>
            </button>
          ))}
        </div>
      )}

      <div className="instances-group">
        <div className="instances-label">
          {here.length > 0 ? 'Other files with instances' : 'Used in'}
        </div>
        {error ? (
          // Not the same sentence as "nowhere": one of them is a fact about the
          // project and the other is a fact about this app failing to look.
          <div className="instances-empty is-error">Couldn’t read the project — {error}</div>
        ) : files === null ? (
          <div className="instances-empty">Looking…</div>
        ) : elsewhere.length === 0 ? (
          <div className="instances-empty">
            {here.length > 0 ? 'Nowhere else.' : 'Not used anywhere yet.'}
          </div>
        ) : (
          elsewhere.map((f) => (
            <button
              key={f.rel}
              type="button"
              className={`instances-row ${f.kind === 'page' ? 'is-page' : ''}`}
              title={f.rel}
              onClick={() => onOpen(f)}
            >
              <span className="icon">
                {f.kind === 'page' ? <FileIcon size={13} /> : f.kind === 'layout' ? <LayoutIcon size={13} /> : <ElementComponentIcon size={13} />}
              </span>
              <span className="instances-name">{fileLabel(f)}</span>
              <span className="instances-count">{f.count}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
});

// `src/pages/blog/post.astro` reads as "blog/post"; a component or layout is
// known by its name, spaced the way the list above spells it.
function fileLabel(f: ComponentUsageFile): string {
  const base = f.rel.replace(/^src\//, '').replace(/\.astro$/, '');
  if (f.kind === 'page') return base.replace(/^pages\//, '');
  return prettyName(base.split('/').pop() ?? '');
}
