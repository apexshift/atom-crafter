import React, { useMemo, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { ChevronDownIcon, ChevronRightIcon, FolderIcon, FolderOpenIcon } from '../icons/index.ts';
import { useFocusOnMount } from '../../framework/index.ts';
import FileStatus from './FileStatus.jsx';
import FolderTree from './FolderTree.tsx';
import type { FolderTreeNode, FolderHeadProps } from './FolderTree.tsx';

// Every file in the project, as a tree you can search and tick.
//
// Two things needed the same thing and each had half of it: the commit picker
// listed only files that had changed, flat and with no way to find anything;
// the History panel could say what a version touched but never what the
// project actually contains. So this is one component doing both — the whole
// project, with what has happened to each file marked on it.
//
// It stays useful at both sizes. A project with eight files should not make
// you expand anything; one with eight hundred should be searchable and should
// not draw eight hundred rows. Hence: folders start open when the project is
// small, search flattens the tree to matches only, and ticking a folder ticks
// what is inside it.

export interface FileBrowserFile {
  path: string;
  name?: string;
  status?: string | null;
}

export interface FileBrowserProps {
  files: FileBrowserFile[] | null | undefined;
  selectable?: boolean;
  selected?: string[] | null;
  onSelect?: (paths: string[]) => void;
  onOpen?: (file: FileBrowserFile) => void;
  emptyMessage?: string;
  autoFocusSearch?: boolean;
}

type TreeFile = FileBrowserFile & { name: string };

type TreeNode = {
  dirs: Map<string, TreeNode>;
  files: TreeFile[];
};

// --- Searching --------------------------------------------------------------
//
// Subsequence matching, the way editors do it: "spi" finds "src/pages/index".
// Plain substring matching would not, and typing the separators is exactly the
// work this is meant to save.
export function fuzzyScore(query: string, path: string): number {
  const q = query.toLowerCase();
  const p = path.toLowerCase();
  if (!q) return 0;
  let qi = 0;
  let score = 0;
  let streak = 0;
  let firstHit = -1;
  for (let i = 0; i < p.length && qi < q.length; i++) {
    if (p[i] !== q[qi]) {
      streak = 0;
      continue;
    }
    if (firstHit === -1) firstHit = i;
    // Runs of consecutive matches are worth more than the same letters
    // scattered, so "index" beats "i…n…d…e…x" spread across a long path.
    streak++;
    score += 1 + streak;
    // A match right after a separator is the start of a name, which is nearly
    // always what was meant.
    if (i === 0 || '/-_.'.includes(p[i - 1] ?? '')) score += 4;
    qi++;
  }
  if (qi < q.length) return -1; // not all of the query is in there
  // Shorter paths, and matches nearer the front, first.
  return score - firstHit * 0.05 - p.length * 0.02;
}

/** The best matches for a query, most likely first. */
export function search(files: FileBrowserFile[], query: string, limit = 60): FileBrowserFile[] {
  if (!query.trim()) return [];
  return files
    .map((f) => ({ file: f, score: fuzzyScore(query.trim(), f.path) }))
    .filter((r) => r.score >= 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.file);
}

// --- The tree ---------------------------------------------------------------

/** Files grouped into nested folders, folders before files, both by name. */
export function buildTree(files: FileBrowserFile[]): TreeNode {
  const root: TreeNode = { dirs: new Map(), files: [] };
  for (const f of files) {
    const parts = f.path.split('/');
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (part === undefined) continue;
      let child = node.dirs.get(part);
      if (!child) {
        child = { dirs: new Map(), files: [] };
        node.dirs.set(part, child);
      }
      node = child;
    }
    const leaf = parts[parts.length - 1] ?? f.path;
    node.files.push({ ...f, name: leaf });
  }
  const sortNode = (node: TreeNode) => {
    node.files.sort((a, b) => a.name.localeCompare(b.name));
    node.dirs = new Map([...node.dirs.entries()].sort(([a], [b]) => a.localeCompare(b)));
    for (const child of node.dirs.values()) sortNode(child);
  };
  sortNode(root);
  return root;
}

function toFolderTreeNodes(node: TreeNode, prefix: string): FolderTreeNode<FileBrowserFile>[] {
  const folders: FolderTreeNode<FileBrowserFile>[] = [...node.dirs.entries()].map(([name, child]) => ({
    kind: 'folder',
    label: name,
    path: `${prefix}${name}`,
    children: toFolderTreeNodes(child, `${prefix}${name}/`),
  }));
  const leaves: FolderTreeNode<FileBrowserFile>[] = node.files.map((f) => ({
    kind: 'leaf',
    label: f.name,
    data: f,
  }));
  return [...folders, ...leaves];
}

export default function FileBrowser({
  files,
  // Ticking is optional: the History panel shows this as a list to look at,
  // the commit box as a list to choose from, and it is the same component.
  selectable = false,
  selected,
  onSelect,
  onOpen,
  emptyMessage = 'No files.',
  autoFocusSearch = false,
}: FileBrowserProps): ReactElement {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useFocusOnMount(inputRef);

  const tree = useMemo(() => buildTree(files || []), [files]);
  const treeNodes = useMemo(() => toFolderTreeNodes(tree, ''), [tree]);
  const matches = useMemo(() => search(files || [], query), [files, query]);
  const searching = query.trim().length > 0;

  const changeQuery = (next: string) => {
    setQuery(next);
    setActive(0);
  };

  const isOn = (p: string) => !!selected?.includes(p);
  const toggleSelect = (paths: string[], on: boolean) => {
    if (!onSelect) return;
    const set = new Set(selected || []);
    for (const p of paths) {
      if (on) set.delete(p);
      else set.add(p);
    }
    onSelect([...set]);
  };

  // Typing is the fastest way in, so the field takes the arrow keys and Enter
  // without anyone having to leave it.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!searching || !matches.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((n) => Math.min(n + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((n) => Math.max(n - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const f = matches[active];
      if (!f) return;
      if (selectable) toggleSelect([f.path], isOn(f.path));
      else onOpen?.(f);
    }
  };

  const Row = ({ file, index }: { file: FileBrowserFile; index: number }): ReactElement => (
    <div
      className={`fb-row ${index === active && searching ? 'active' : ''} ${
        isOn(file.path) ? 'on' : ''
      }`}
      onClick={() => (selectable ? toggleSelect([file.path], isOn(file.path)) : onOpen?.(file))}
      title={file.path}
    >
      {selectable && (
        <input
          type="checkbox"
          checked={isOn(file.path)}
          onChange={() => toggleSelect([file.path], isOn(file.path))}
          onClick={(e) => e.stopPropagation()}
        />
      )}
      <span className="fb-name">{file.name || file.path.split('/').pop()}</span>
      {/* Where it is, but only while searching — in the tree the indentation
          already says it, and repeating it would be noise on every row. */}
      {searching && <span className="fb-dir">{file.path.split('/').slice(0, -1).join('/')}</span>}
      <FileStatus status={file.status} />
    </div>
  );

  const renderFolderHead = ({ label, open, toggleOpen, leaves }: FolderHeadProps<FileBrowserFile>): ReactNode => {
    const paths = leaves.map((f) => f.path);
    const allOn = paths.length > 0 && paths.every(isOn);
    return (
      <div className="fb-folder">
        {selectable && (
          <input
            type="checkbox"
            checked={allOn}
            // Some but not all: the box says "not everything here", which is
            // a different fact from either ticked or empty.
            ref={(el) => {
              if (el) el.indeterminate = !allOn && paths.some(isOn);
            }}
            onChange={() => toggleSelect(paths, allOn)}
            onClick={(e) => e.stopPropagation()}
          />
        )}
        <button className="fb-folder-head ghost" onClick={toggleOpen}>
          <span className="fb-caret">
            {open ? <ChevronDownIcon size={11} /> : <ChevronRightIcon size={11} />}
          </span>
          <span className="fb-folder-icon">
            {open ? <FolderOpenIcon size={12} /> : <FolderIcon size={12} />}
          </span>
          <span className="fb-name">{label}</span>
          <span className="fb-count">{leaves.length}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="file-browser">
      <div className="fb-search">
        <input
          ref={autoFocusSearch ? inputRef : undefined}
          value={query}
          placeholder="Search files…"
          onChange={(e) => changeQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {query && (
          <button className="ghost" onClick={() => changeQuery('')} title="Clear">
            ×
          </button>
        )}
      </div>

      <div className="fb-list">
        {!files?.length && <div className="fb-empty">{emptyMessage}</div>}

        {searching ? (
          <>
            {!matches.length && <div className="fb-empty">Nothing matches "{query}".</div>}
            {matches.map((f, i) => (
              <Row key={f.path} file={f} index={i} />
            ))}
          </>
        ) : (
          files?.length && files.length > 0 && (
            <FolderTree
              nodes={treeNodes}
              renderLeaf={(file) => <Row file={file} index={-1} />}
              renderFolderHead={renderFolderHead}
            />
          )
        )}
      </div>

      {selectable && (
        <div className="fb-foot">
          <button
            className="ghost"
            onClick={() => onSelect?.(selected?.length === files?.length ? [] : (files || []).map((f) => f.path))}
          >
            {selected?.length === files?.length ? 'Clear all' : 'Select all'}
          </button>
          <span className="fb-selected">
            {selected?.length || 0} of {files?.length || 0}
          </span>
        </div>
      )}
    </div>
  );
}
