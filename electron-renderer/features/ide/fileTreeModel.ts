// consumer: IDE File tree listing filter + folder nodes (#593).
// Pure helpers — fake listings in tests; IPC listing stays in the shell.

import type { FolderTreeNode } from '../../primitives/ui/FolderTree.tsx';

export type IdeTreeEntry = {
  /** Project-relative posix path. */
  rel: string;
};

const HIDDEN_SEGMENTS = new Set(['node_modules', '.git']);

/** True when a relative path should stay out of the IDE File tree. */
export function shouldHideRelPath(rel: string): boolean {
  const parts = rel.split(/[/\\]/).filter(Boolean);
  return parts.some((p) => HIDDEN_SEGMENTS.has(p));
}

/** Drop hidden paths; preserve input order otherwise. */
export function filterProjectRels(rels: readonly string[]): string[] {
  return rels.filter((rel) => !shouldHideRelPath(rel));
}

/**
 * Project content — the top-level folders the File tree shows by default, so
 * config and tooling at the root stay out of reach unless "All files" is on.
 */
export const SCOPED_ROOTS: readonly string[] = ['src', 'public', 'docs'];

/** True for one of the scope's top-level folders (guarded from rename / delete). */
export function isScopeRoot(rel: string): boolean {
  return SCOPED_ROOTS.includes(rel);
}

/** True for a scope root or anything under one. */
export function isInProjectContent(rel: string): boolean {
  return SCOPED_ROOTS.some((root) => rel === root || rel.startsWith(`${root}/`));
}

/** Project content only, unless `showAll`; preserves input order. */
export function scopeRels(rels: readonly string[], showAll: boolean): string[] {
  return showAll ? [...rels] : rels.filter(isInProjectContent);
}

/** How folders start: top level open (default), every folder open, or all closed. */
export type FolderOpenMode = 'default' | 'all' | 'none';

type MutableNode = {
  dirs: Map<string, MutableNode>;
  files: string[];
};

function emptyNode(): MutableNode {
  return { dirs: new Map(), files: [] };
}

/**
 * Nested FolderTree nodes from project-relative file paths.
 * `folderRels` adds empty directories (e.g. just-created folders) that have no files yet.
 * `openMode` seeds each folder's open state (FolderTree keeps it from there).
 * Folders before files; both sorted by name.
 */
export function buildIdeFolderNodes(
  rels: readonly string[],
  folderRels: readonly string[] = [],
  openMode: FolderOpenMode = 'default',
): FolderTreeNode<IdeTreeEntry>[] {
  const root = emptyNode();

  const ensureDir = (dirRel: string) => {
    const parts = filterProjectRels([dirRel])[0]?.split('/').filter(Boolean) ?? [];
    let node = root;
    for (const part of parts) {
      let child = node.dirs.get(part);
      if (!child) {
        child = emptyNode();
        node.dirs.set(part, child);
      }
      node = child;
    }
  };

  for (const folder of folderRels) ensureDir(folder);

  for (const rel of filterProjectRels(rels)) {
    const parts = rel.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (part === undefined) continue;
      let child = node.dirs.get(part);
      if (!child) {
        child = emptyNode();
        node.dirs.set(part, child);
      }
      node = child;
    }
    const leaf = parts[parts.length - 1];
    if (leaf) node.files.push(leaf);
  }

  const toNodes = (node: MutableNode, prefix: string): FolderTreeNode<IdeTreeEntry>[] => {
    const folders: FolderTreeNode<IdeTreeEntry>[] = [...node.dirs.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, child]) => {
        const path = prefix ? `${prefix}/${name}` : name;
        return {
          kind: 'folder' as const,
          label: name,
          path,
          children: toNodes(child, path),
          defaultOpen: openMode === 'default' ? prefix === '' : openMode === 'all',
        };
      });
    const leaves: FolderTreeNode<IdeTreeEntry>[] = [...node.files]
      .sort((a, b) => a.localeCompare(b))
      .map((name) => {
        const rel = prefix ? `${prefix}/${name}` : name;
        return {
          kind: 'leaf' as const,
          label: name,
          data: { rel },
        };
      });
    return [...folders, ...leaves];
  };

  return toNodes(root, '');
}

