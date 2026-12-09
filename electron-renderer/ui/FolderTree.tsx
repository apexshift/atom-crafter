// consumer: shared expand/collapse primitive used by FileBrowser and catalogue rail
import React, { useState, type DragEvent } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '../icons/index.ts';
import './FolderTree.css';

export type FolderTreeNode<T> =
  | { kind: 'folder'; label: string; path: string; children: FolderTreeNode<T>[]; defaultOpen?: boolean }
  | { kind: 'leaf'; label: string; data: T };

export interface FolderHeadProps<T> {
  label: string;
  /** Folder path within the tree (posix-ish), when the node provides one. */
  path: string;
  open: boolean;
  toggleOpen: () => void;
  isEmpty: boolean;
  leaves: T[];
}

export interface FolderTreeProps<T> {
  nodes: FolderTreeNode<T>[];
  renderLeaf: (data: T, label: string) => React.ReactNode;
  renderFolderHead?: (props: FolderHeadProps<T>) => React.ReactNode;
  isVisible?: (data: T) => boolean;
  // When provided, a folder is considered empty (dimmed) if none of its
  // descendant leaves satisfy this predicate. Allows consumers to distinguish
  // "has content" leaves from decorative/disabled ones.
  isLeafEnabled?: (data: T) => boolean;
  defaultOpen?: boolean;
  className?: string;
  /** Keep a folder that has no matching files, such as an empty folder whose name matches the search. */
  showFolder?: (path: string, label: string) => boolean;
  onFolderDragOver?: (event: DragEvent, path: string) => void;
  onFolderDrop?: (event: DragEvent, path: string) => void;
  dropPath?: string | null;
}

export function collectLeaves<T>(nodes: FolderTreeNode<T>[]): T[] {
  const out: T[] = [];
  for (const node of nodes) {
    if (node.kind === 'leaf') out.push(node.data);
    else out.push(...collectLeaves(node.children));
  }
  return out;
}

function DefaultFolderHead<T>({ label, open, toggleOpen, isEmpty }: FolderHeadProps<T>): React.ReactNode {
  return (
    <button
      type="button"
      className="folder-tree-toggle"
      onClick={toggleOpen}
      aria-expanded={open}
    >
      <span className="folder-tree-caret">
        {open ? <ChevronDownIcon size={11} /> : <ChevronRightIcon size={11} />}
      </span>
      {label}
    </button>
  );
}

// Defined at module level so its identity is stable across renders — prevents
// useState inside FolderItem from resetting when the parent re-renders.
function FolderItem<T>({
  node,
  renderLeaf,
  renderFolderHead,
  isVisible,
  isLeafEnabled,
  defaultOpen,
  showFolder,
  onFolderDragOver,
  onFolderDrop,
  dropPath,
}: {
  node: FolderTreeNode<T> & { kind: 'folder' };
  renderLeaf: (data: T, label: string) => React.ReactNode;
  renderFolderHead: (props: FolderHeadProps<T>) => React.ReactNode;
  isVisible?: (data: T) => boolean;
  isLeafEnabled?: (data: T) => boolean;
  defaultOpen: boolean;
  showFolder?: (path: string, label: string) => boolean;
  onFolderDragOver?: (event: DragEvent, path: string) => void;
  onFolderDrop?: (event: DragEvent, path: string) => void;
  dropPath?: string | null;
}): React.ReactNode {
  const leaves = collectLeaves(node.children);
  const visibleLeaves = isVisible ? leaves.filter(isVisible) : leaves;
  // A folder is considered empty (dimmed) when no descendant leaf is "enabled".
  // Falls back to structural emptiness when isLeafEnabled is not provided.
  const isEmpty = isLeafEnabled ? !leaves.some(isLeafEnabled) : leaves.length === 0;
  // useState must come before any conditional return to satisfy Rules of Hooks.
  const [open, setOpen] = useState(node.defaultOpen ?? defaultOpen);

  const named = showFolder?.(node.path, node.label) ?? false;
  if (isVisible && visibleLeaves.length === 0 && !named) return null;
  const effectiveOpen = (isVisible !== undefined && (visibleLeaves.length > 0 || named)) || open;

  return (
    <li
      className={`folder-tree-folder${isEmpty ? ' folder-tree-folder--empty' : ''}${dropPath === node.path ? ' is-drop' : ''}`}
      onDragOver={onFolderDragOver ? (event) => { event.stopPropagation(); onFolderDragOver(event, node.path); } : undefined}
      onDrop={onFolderDrop ? (event) => { event.preventDefault(); event.stopPropagation(); onFolderDrop(event, node.path); } : undefined}
    >
      {renderFolderHead({
        label: node.label,
        path: node.path,
        open: effectiveOpen,
        toggleOpen: () => setOpen((o) => !o),
        isEmpty,
        leaves,
      })}
      {effectiveOpen && (
        <ul>
          {node.children.map((child) => {
            if (child.kind === 'folder') {
              return (
                <FolderItem
                  key={`folder:${child.path}`}
                  node={child}
                  renderLeaf={renderLeaf}
                  renderFolderHead={renderFolderHead}
                  isVisible={isVisible}
                  isLeafEnabled={isLeafEnabled}
                  defaultOpen={defaultOpen}
                  showFolder={showFolder}
                  onFolderDragOver={onFolderDragOver}
                  onFolderDrop={onFolderDrop}
                  dropPath={dropPath}
                />
              );
            }
            if (isVisible && !isVisible(child.data)) return null;
            return (
              <li key={`leaf:${child.label}`} className="folder-tree-leaf">
                {renderLeaf(child.data, child.label)}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

export default function FolderTree<T>({
  nodes,
  renderLeaf,
  renderFolderHead,
  isVisible,
  isLeafEnabled,
  defaultOpen = true,
  className,
  showFolder,
  onFolderDragOver,
  onFolderDrop,
  dropPath,
}: FolderTreeProps<T>): React.ReactNode {
  // eslint-disable-next-line local/no-unvalidated-assertion
  const resolvedHead = renderFolderHead ?? (DefaultFolderHead<T> as (props: FolderHeadProps<T>) => React.ReactNode);
  return (
    <ul className={`folder-tree${className ? ` ${className}` : ''}`}>
      {nodes.map((node) => {
        if (node.kind === 'folder') {
          return (
            <FolderItem
              key={`folder:${node.path}`}
              node={node}
              renderLeaf={renderLeaf}
              renderFolderHead={resolvedHead}
              isVisible={isVisible}
              isLeafEnabled={isLeafEnabled}
              defaultOpen={defaultOpen}
              showFolder={showFolder}
              onFolderDragOver={onFolderDragOver}
              onFolderDrop={onFolderDrop}
              dropPath={dropPath}
            />
          );
        }
        if (isVisible && !isVisible(node.data)) return null;
        return (
          <li key={`leaf:${node.label}`} className="folder-tree-leaf">
            {renderLeaf(node.data, node.label)}
          </li>
        );
      })}
    </ul>
  );
}
