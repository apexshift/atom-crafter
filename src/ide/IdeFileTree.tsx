// consumer: IDE shell File tree — whole-project navigate, single-click open (#593).

import { useEffect, useMemo, useState } from 'react';
import FolderTree from '../ui/FolderTree.tsx';
import type { FolderHeadProps } from '../ui/FolderTree.tsx';
import { ChevronDownIcon, ChevronRightIcon, FolderIcon, FolderOpenIcon } from '../icons/index.ts';
import { buildIdeFolderNodes, type IdeTreeEntry } from './fileTreeModel.ts';

export type IdeFileTreeProps = {
  /** Project-relative paths already filtered by the listing source. */
  rels: string[] | null;
  activeRel: string | null;
  onOpenRel: (rel: string) => void;
  error?: string | null;
};

function FolderHead({
  label,
  open,
  toggleOpen,
}: FolderHeadProps<IdeTreeEntry>) {
  return (
    <button
      type="button"
      className="folder-tree-toggle ide-file-tree-folder"
      onClick={toggleOpen}
      aria-expanded={open}
    >
      <span className="folder-tree-caret">
        {open ? <ChevronDownIcon size={11} /> : <ChevronRightIcon size={11} />}
      </span>
      <span className="ide-file-tree-folder-icon" aria-hidden>
        {open ? <FolderOpenIcon size={13} /> : <FolderIcon size={13} />}
      </span>
      <span className="ide-file-tree-label">{label}</span>
    </button>
  );
}

export default function IdeFileTree({
  rels,
  activeRel,
  onOpenRel,
  error,
}: IdeFileTreeProps) {
  const nodes = useMemo(
    () => (rels ? buildIdeFolderNodes(rels) : []),
    [rels],
  );

  return (
    <div className="ide-file-tree" role="navigation" aria-label="File tree">
      <div className="ide-file-tree-scroll">
        {error ? (
          <p className="ide-file-tree-empty">{error}</p>
        ) : rels == null ? (
          <p className="ide-file-tree-empty">Loading…</p>
        ) : nodes.length === 0 ? (
          <p className="ide-file-tree-empty">No files in this project.</p>
        ) : (
          <FolderTree
            nodes={nodes}
            defaultOpen
            className="ide-file-tree-folders"
            renderFolderHead={(props) => <FolderHead {...props} />}
            renderLeaf={(data, label) => (
              <button
                type="button"
                className={`ide-file-tree-file${activeRel === data.rel ? ' on' : ''}`}
                title={data.rel}
                onClick={() => onOpenRel(data.rel)}
              >
                <span className="ide-file-tree-label">{label}</span>
              </button>
            )}
          />
        )}
      </div>
    </div>
  );
}

/** Load project-relative paths for the File tree (gitignore-aware via git ls-files). */
export function useIdeFileListing(
  projectPath: string | null,
  listRels: (projectPath: string) => Promise<string[]>,
): { rels: string[] | null; error: string | null } {
  const [rels, setRels] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  }, [projectPath, listRels]);

  return { rels, error };
}
