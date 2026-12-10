// consumer: IDE shell File tree — navigate + CRUD (#593/#594).

import { useEffect, useMemo, useRef, useState } from 'react';
import FolderTree from '../../primitives/ui/FolderTree.tsx';
import type { FolderHeadProps } from '../../primitives/ui/FolderTree.tsx';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CollapseVerticalIcon,
  ExpandVerticalIcon,
  FolderIcon,
  FolderOpenIcon,
  PlusIcon,
} from '../../primitives/icons/index.ts';
import {
  buildIdeFolderNodes,
  isInProjectContent,
  isScopeRoot,
  scopeRels,
  SCOPED_ROOTS,
  type FolderOpenMode,
  type IdeTreeEntry,
} from './fileTreeModel.ts';
import { joinRel, sanitizeEntryName } from './fileTreeOps.ts';
import IdeNameDialog from './IdeNameDialog.tsx';
import Tooltip from '../../primitives/ui/Tooltip.tsx';
import { fileName } from './fileName.ts';

export type IdeFileTreeTarget =
  | { kind: 'root' }
  | { kind: 'folder'; rel: string }
  | { kind: 'file'; rel: string };

export type IdeFileTreeProps = {
  /** Project-relative paths already filtered by the listing source. */
  rels: string[] | null;
  activeRel: string | null;
  onOpenRel: (rel: string) => void;
  onCreateFile: (parentRel: string, name: string) => Promise<void>;
  onCreateFolder: (parentRel: string, name: string) => Promise<void>;
  onRename: (fromRel: string, newName: string) => Promise<void>;
  onDelete: (rel: string) => Promise<void>;
  /** Advanced: every project file, not just project content (src / public / docs). */
  showAllFiles: boolean;
  onShowAllFilesChange: (showAll: boolean) => void;
  error?: string | null;
};

type CtxMenu = {
  x: number;
  y: number;
  target: IdeFileTreeTarget;
};

type NamePrompt =
  | { mode: 'file'; parentRel: string }
  | { mode: 'folder'; parentRel: string }
  | { mode: 'rename'; fromRel: string };

function FolderHead({
  label,
  path: folderRel,
  open,
  toggleOpen,
  onContextMenu,
}: FolderHeadProps<IdeTreeEntry> & {
  onContextMenu: (e: React.MouseEvent, target: IdeFileTreeTarget) => void;
}) {
  return (
    <button
      type="button"
      className="folder-tree-toggle ide-file-tree-folder"
      onClick={toggleOpen}
      aria-expanded={open}
      onContextMenu={(e) => onContextMenu(e, { kind: 'folder', rel: folderRel })}
    >
      <span className="folder-tree-caret">
        {open ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
      </span>
      <span className="ide-file-tree-folder-icon" aria-hidden>
        {open ? <FolderOpenIcon size={16} /> : <FolderIcon size={16} />}
      </span>
      <span className="ide-file-tree-label">{label}</span>
    </button>
  );
}

export default function IdeFileTree({
  rels,
  activeRel,
  onOpenRel,
  onCreateFile,
  onCreateFolder,
  onRename,
  onDelete,
  showAllFiles,
  onShowAllFilesChange,
  error,
}: IdeFileTreeProps) {
  const [extraFolders, setExtraFolders] = useState<string[]>([]);
  // Expand / collapse all: FolderTree owns each folder's open state, seeded from
  // the nodes — so re-seed and remount (key) rather than reach into it.
  const [openMode, setOpenMode] = useState<FolderOpenMode>('default');
  const [treeKey, setTreeKey] = useState(0);
  const allOpen = openMode === 'all';
  const toggleAllLabel = allOpen ? 'Collapse all folders' : 'Expand all folders';
  const toggleAllOpen = () => {
    setOpenMode(allOpen ? 'none' : 'all');
    setTreeKey((k) => k + 1);
  };
  const nodes = useMemo(
    () =>
      rels
        ? buildIdeFolderNodes(
            scopeRels(rels, showAllFiles),
            showAllFiles ? extraFolders : extraFolders.filter(isInProjectContent),
            openMode,
          )
        : [],
    [rels, extraFolders, showAllFiles, openMode],
  );
  // Project content: the scope's own folders can't be renamed or deleted, and
  // there is no project root to create into — new files land in src/.
  const scoped = !showAllFiles;
  const canRenameOrDelete = (target: IdeFileTreeTarget) =>
    target.kind !== 'root' && !(scoped && target.kind === 'folder' && isScopeRoot(target.rel));
  const defaultParentRel = scoped ? (SCOPED_ROOTS[0] ?? '') : '';
  const newFileLabel = defaultParentRel ? `New file in ${defaultParentRel}/` : 'New file';
  const [ctx, setCtx] = useState<CtxMenu | null>(null);
  const [prompt, setPrompt] = useState<NamePrompt | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Drop optimistic folders once the listing (or a file under them) would show them.
    if (!rels) return;
    setExtraFolders((prev) =>
      prev.filter(
        (folder) =>
          !rels.some((r) => r === folder || r.startsWith(`${folder}/`)),
      ),
    );
  }, [rels]);

  const openContextMenu = (e: React.MouseEvent, target: IdeFileTreeTarget) => {
    e.preventDefault();
    e.stopPropagation();
    if (scoped && target.kind === 'root') return;
    setCtx({ x: e.clientX, y: e.clientY, target });
  };

  useEffect(() => {
    if (!ctx) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) {
        setCtx(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtx(null);
    };
    document.addEventListener('mousedown', onDown);
    // widget-local: Escape dismisses the open File tree context menu.
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ctx]);

  const parentRelFor = (target: IdeFileTreeTarget): string => {
    if (target.kind === 'root') return '';
    if (target.kind === 'folder') return target.rel;
    const parts = target.rel.split('/');
    parts.pop();
    return parts.join('/');
  };

  const runMenu = (action: 'file' | 'folder' | 'rename' | 'delete') => {
    if (!ctx) return;
    const { target } = ctx;
    setCtx(null);
    if (action === 'file') {
      setPrompt({ mode: 'file', parentRel: parentRelFor(target) });
      return;
    }
    if (action === 'folder') {
      setPrompt({ mode: 'folder', parentRel: parentRelFor(target) });
      return;
    }
    if (!canRenameOrDelete(target) || target.kind === 'root') return;
    if (action === 'rename') {
      setPrompt({ mode: 'rename', fromRel: target.rel });
      return;
    }
    if (action === 'delete') {
      void onDelete(target.rel);
    }
  };

  const submitPrompt = async (raw: string) => {
    if (!prompt) return;
    const current = prompt;
    setPrompt(null);
    if (current.mode === 'file') {
      await onCreateFile(current.parentRel, raw);
      return;
    }
    if (current.mode === 'folder') {
      const name = sanitizeEntryName(raw);
      if (name) {
        const folderRel = joinRel(current.parentRel, name);
        setExtraFolders((prev) =>
          prev.includes(folderRel) ? prev : [...prev, folderRel],
        );
      }
      await onCreateFolder(current.parentRel, raw);
      return;
    }
    await onRename(current.fromRel, raw);
  };

  return (
    <div className="ide-file-tree" role="navigation" aria-label="File tree">
      <div className="ide-file-tree-toolbar">
        <Tooltip content={newFileLabel} side="bottom">
          <button
            type="button"
            className="ide-file-tree-icon-btn"
            aria-label={newFileLabel}
            onClick={() => setPrompt({ mode: 'file', parentRel: defaultParentRel })}
          >
            <PlusIcon size={16} />
          </button>
        </Tooltip>
        <Tooltip content={toggleAllLabel} side="bottom">
          <button
            type="button"
            className="ide-file-tree-icon-btn"
            aria-label={toggleAllLabel}
            onClick={toggleAllOpen}
          >
            {allOpen ? <CollapseVerticalIcon size={16} /> : <ExpandVerticalIcon size={16} />}
          </button>
        </Tooltip>
        <Tooltip
          content={
            showAllFiles
              ? 'Showing every project file — config and tooling included'
              : `Showing ${SCOPED_ROOTS.join(', ')} — turn on to see every project file`
          }
          side="bottom"
        >
          <button
            type="button"
            className={`ide-file-tree-scope${showAllFiles ? ' on' : ''}`}
            aria-pressed={showAllFiles}
            onClick={() => onShowAllFilesChange(!showAllFiles)}
          >
            All files
          </button>
        </Tooltip>
      </div>
      <div
        className="ide-file-tree-scroll"
        onContextMenu={(e) => openContextMenu(e, { kind: 'root' })}
      >
        {error ? (
          <p className="ide-file-tree-empty">{error}</p>
        ) : rels == null ? (
          <p className="ide-file-tree-empty">Loading…</p>
        ) : nodes.length === 0 ? (
          <p className="ide-file-tree-empty">No files in this project.</p>
        ) : (
          <FolderTree
            key={treeKey}
            nodes={nodes}
            defaultOpen
            className="ide-file-tree-folders"
            renderFolderHead={(props) => (
              <FolderHead {...props} onContextMenu={openContextMenu} />
            )}
            renderLeaf={(data, label) => (
              <button
                type="button"
                className={`ide-file-tree-file${activeRel === data.rel ? ' on' : ''}`}
                title={data.rel}
                onClick={() => onOpenRel(data.rel)}
                onContextMenu={(e) => openContextMenu(e, { kind: 'file', rel: data.rel })}
              >
                <span className="ide-file-tree-label">{label}</span>
              </button>
            )}
          />
        )}
      </div>

      {ctx ? (
        <div
          ref={menuRef}
          className="ctx-menu"
          role="menu"
          aria-label="File tree actions"
          style={{ left: ctx.x, top: ctx.y }}
        >
          <button type="button" className="ctx-menu-item" role="menuitem" onClick={() => runMenu('file')}>
            New file
          </button>
          <button type="button" className="ctx-menu-item" role="menuitem" onClick={() => runMenu('folder')}>
            New folder
          </button>
          {canRenameOrDelete(ctx.target) ? (
            <>
              <button type="button" className="ctx-menu-item" role="menuitem" onClick={() => runMenu('rename')}>
                Rename
              </button>
              <button type="button" className="ctx-menu-item" role="menuitem" onClick={() => runMenu('delete')}>
                Delete
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {prompt ? (
        <IdeNameDialog
          title={
            prompt.mode === 'file'
              ? 'New file'
              : prompt.mode === 'folder'
                ? 'New folder'
                : `Rename ${fileName(prompt.fromRel)}`
          }
          initialValue={prompt.mode === 'rename' ? fileName(prompt.fromRel) : ''}
          confirmLabel={prompt.mode === 'rename' ? 'Rename' : 'Create'}
          onCancel={() => setPrompt(null)}
          onSubmit={(value) => void submitPrompt(value)}
        />
      ) : null}
    </div>
  );
}

/** Load project-relative paths for the File tree (gitignore-aware via git ls-files). */
export function useIdeFileListing(
  projectPath: string | null,
  listRels: (projectPath: string) => Promise<string[]>,
): { rels: string[] | null; error: string | null; reload: () => void } {
  const [rels, setRels] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!projectPath) {
      setRels([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setRels(null);
    setError(null);
    void listRels(projectPath)
      .then((next) => {
        if (!cancelled) setRels(next);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Couldn't load the File tree";
        setError(message);
        setRels([]);
      });
    return () => {
      cancelled = true;
    };
  }, [projectPath, listRels, tick]);

  return {
    rels,
    error,
    reload: () => setTick((n) => n + 1),
  };
}
