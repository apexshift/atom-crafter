import type { CatalogueEntry } from './types.ts';

// Raw ts/tsx source content — used only to detect // consumer: markers.
// Loaded eagerly since the tree is computed once at module init.
const rawSources = import.meta.glob<string>('../**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

// Examples modules (same glob as entries.ts)
const exampleModules = import.meta.glob<{ default: CatalogueEntry }>(
  '../**/*.examples.tsx',
  { eager: true },
);

// All ts/tsx paths — used to enumerate every directory in src/
const allSourceKeys = Object.keys(import.meta.glob('../**/*.{ts,tsx}'));

function toSrcPath(globPath: string): string {
  return globPath.replace(/^\.\.\//, 'src/');
}

// Base paths (no extension) of source files carrying a // consumer: marker
const consumerBasePaths = new Set(
  Object.entries(rawSources)
    .filter(([, content]) => /^\/\/ consumer:/m.test(content))
    .map(([p]) => toSrcPath(p).replace(/\.tsx?$/, '')),
);

function isConsumerExamples(globPath: string): boolean {
  const base = toSrcPath(globPath).replace(/\.examples\.tsx$/, '');
  return consumerBasePaths.has(base);
}

// src path without extension → CatalogueEntry (non-consumer entries only)
export const entryByPath = new Map<string, CatalogueEntry>(
  Object.entries(exampleModules)
    .filter(([p]) => !isConsumerExamples(p))
    .map(([p, mod]) => [
      toSrcPath(p).replace(/\.examples\.tsx$/, ''),
      {
        ...mod.default,
        category: mod.default.category ?? p.split('/').slice(-2, -1)[0],
      },
    ]),
);

export type TreeEntry = {
  kind: 'entry';
  label: string; // entry.name — display text
  entryName: string; // same as label; kept separate for clarity
};

export type TreeFile = {
  kind: 'file';
  label: string; // filename without extension
  path: string; // full path, e.g. 'src/ui/FileStatus.tsx'
};

export type TreeFolder = {
  kind: 'folder';
  label: string; // directory base name
  path: string; // full path, e.g. 'src/ui'
  hasExamples: boolean; // true if any descendant has a non-consumer examples file
  children: TreeNode[];
};

export type TreeNode = TreeEntry | TreeFile | TreeFolder;

export function buildSrcTree(): TreeFolder {
  // Collect every ancestor directory that contains at least one ts/tsx file
  const allDirs = new Set<string>();
  for (const p of allSourceKeys) {
    const parts = toSrcPath(p).split('/');
    for (let d = 2; d <= parts.length - 1; d++) {
      allDirs.add(parts.slice(0, d).join('/'));
    }
  }
  // Ensure directories that only contain examples files are also covered
  for (const p of entryByPath.keys()) {
    const parts = p.split('/');
    for (let d = 2; d <= parts.length - 1; d++) {
      allDirs.add(parts.slice(0, d).join('/'));
    }
  }

  function buildFolder(folderPath: string): TreeFolder {
    const label = folderPath.split('/').pop()!;

    // Direct child folder paths (exactly one level deeper)
    const childFolderPaths = [...allDirs]
      .filter((d) => {
        if (!d.startsWith(folderPath + '/')) return false;
        const rel = d.slice(folderPath.length + 1);
        return !rel.includes('/');
      })
      .sort();

    // Direct entry children (entries whose folder is exactly this path)
    const directEntries: TreeEntry[] = [...entryByPath.entries()]
      .filter(([p]) => p.split('/').slice(0, -1).join('/') === folderPath)
      .sort(([, a], [, b]) => a.name.localeCompare(b.name))
      .map(([, entry]) => ({
        kind: 'entry' as const,
        label: entry.name,
        entryName: entry.name,
      }));

    // All other ts/tsx source files in this folder (no examples, not .examples.tsx)
    const entryBasePaths = new Set(directEntries.map((e) => `${folderPath}/${e.label}`));
    const directFiles: TreeFile[] = allSourceKeys
      .map(toSrcPath)
      .filter((p) => {
        if (p.endsWith('.examples.tsx')) return false;
        return p.split('/').slice(0, -1).join('/') === folderPath;
      })
      .filter((p) => !entryBasePaths.has(p.replace(/\.tsx?$/, '')))
      .map((p) => ({
        kind: 'file' as const,
        label: p.split('/').pop()!.replace(/\.tsx?$/, ''),
        path: p,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));

    const childFolders = childFolderPaths.map(buildFolder);
    const hasExamples =
      directEntries.length > 0 || childFolders.some((f) => f.hasExamples);

    // Entries and plain files sorted together alphabetically after sub-folders.
    const leaves: (TreeEntry | TreeFile)[] = [...directEntries, ...directFiles].sort((a, b) =>
      a.label.localeCompare(b.label),
    );

    return {
      kind: 'folder',
      label,
      path: folderPath,
      hasExamples,
      children: [...childFolders, ...leaves],
    };
  }

  return buildFolder('src');
}

export const srcTree: TreeFolder = buildSrcTree();
