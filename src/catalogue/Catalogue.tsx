import React, { useEffect, useMemo, useState } from 'react';
import { ConfirmHost } from '../ui/ConfirmDialog.tsx';
import ExampleBoundary from './ExampleBoundary.tsx';
import type { CatalogueEntry, CatalogueExample } from './types.ts';
import { srcTree } from './tree.ts';
import type { TreeNode } from './tree.ts';

type CatalogueLeaf =
  | { kind: 'entry'; entryName: string }
  | { kind: 'file' };
import CompletionBanner from './CompletionBanner.tsx';
import DevIntelligencePanel from './DevIntelligencePanel.tsx';
import {
  missingCoverageCount,
  getWidgetUsage,
  getWidgetConformance,
  getWidgetProps,
  type PropInfo,
} from './devIntelligence.ts';
import FolderTree from '../ui/FolderTree.tsx';
import type { FolderTreeNode } from '../ui/FolderTree.tsx';

type Props = {
  entries: CatalogueEntry[];
  // Mount overlay examples without the Show button; the render sweep uses it so
  // a throwing overlay is still caught.
  expandOverlays?: boolean;
};

const UNCATEGORISED = 'Other';

export function matches(entry: CatalogueEntry, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [entry.name, entry.description, entry.category ?? '', ...entry.examples.map((e) => e.label)]
    .some((text) => text.toLowerCase().includes(q));
}

export function groupByCategory(list: CatalogueEntry[]): [string, CatalogueEntry[]][] {
  const groups = new Map<string, CatalogueEntry[]>();
  for (const entry of list) {
    const key = entry.category ?? UNCATEGORISED;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

const fromHash = (): string => decodeURIComponent(window.location.hash.slice(1));

function toCatalogueTreeNodes(nodes: TreeNode[]): FolderTreeNode<CatalogueLeaf>[] {
  return nodes.map((node) => {
    if (node.kind === 'folder') {
      return {
        kind: 'folder',
        label: node.label,
        path: node.path,
        children: toCatalogueTreeNodes(node.children),
        defaultOpen: node.hasExamples,
      };
    }
    if (node.kind === 'entry') {
      return { kind: 'leaf', label: node.label, data: { kind: 'entry', entryName: node.entryName } };
    }
    return { kind: 'leaf', label: node.label, data: { kind: 'file' } };
  });
}

const isEntryLeaf = (leaf: CatalogueLeaf): boolean => leaf.kind === 'entry';

// Computed once — srcTree is a module-level constant that never changes.
const catalogueTreeNodes = toCatalogueTreeNodes([srcTree]);

function Example({ example, expand }: { example: CatalogueExample; expand: boolean }): React.JSX.Element {
  const [shown, setShown] = useState(false);
  let body: React.ReactNode;
  if (example.needsRealApp !== undefined) {
    body = <p className="catalogue-needs-app">Needs the real app: {example.needsRealApp}</p>;
  } else if (example.overlay && !expand) {
    body = (
      <>
        <button type="button" className="catalogue-toggle" aria-pressed={shown} onClick={() => setShown(!shown)}>
          {shown ? 'Hide' : 'Show'}
        </button>
        {shown && <ExampleBoundary>{example.render()}</ExampleBoundary>}
      </>
    );
  } else {
    body = <ExampleBoundary>{example.render()}</ExampleBoundary>;
  }
  return (
    <figure className="catalogue-example">
      <figcaption>{example.label}</figcaption>
      <div className="catalogue-stage">{body}</div>
    </figure>
  );
}

export default function Catalogue({ entries, expandOverlays = false }: Props): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(fromHash);
  const [propsData, setPropsData] = useState<Record<string, PropInfo>>({});

  useEffect(() => {
    const onHash = (): void => setSelected(fromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const visible = useMemo(() => entries.filter((e) => matches(e, query)), [entries, query]);
  const groups = useMemo(() => groupByCategory(visible), [visible]);
  const current = visible.find((e) => e.name === selected) ?? visible[0];

  const visibleNames = useMemo(() => new Set(visible.map((e) => e.name)), [visible]);
  const isFiltering = query.trim().length > 0;

  useEffect(() => {
    if (!current) return;
    setPropsData({});
    void getWidgetProps(current.name).then(setPropsData);
  }, [current?.name]);

  return (
    <div className="catalogue">
      <nav className="catalogue-nav" aria-label="Widgets">
        <h1>Widget catalogue</h1>
        <input
          type="search"
          className="catalogue-search"
          placeholder={`Filter ${entries.length} widgets`}
          aria-label="Filter widgets"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {visible.length === 0 && <p className="catalogue-empty">No widget matches "{query}".</p>}
        <FolderTree
          nodes={catalogueTreeNodes}
          isLeafEnabled={isEntryLeaf}
          isVisible={isFiltering ? (leaf) => leaf.kind === 'entry' && visibleNames.has(leaf.entryName) : undefined}
          renderLeaf={(leaf, label) =>
            leaf.kind === 'entry' ? (
              <a
                href={`#${encodeURIComponent(leaf.entryName)}`}
                aria-current={current?.name === leaf.entryName ? 'page' : undefined}
              >
                {label}
              </a>
            ) : (
              <span className="catalogue-file">{label}</span>
            )
          }
        />
      </nav>
      <main className="catalogue-main">
        <CompletionBanner count={missingCoverageCount} />
        {current && (
          <section key={current.name} className="catalogue-entry">
            <h2>{current.name}</h2>
            <p>{current.description}</p>
            <DevIntelligencePanel
              entryName={current.name}
              usage={getWidgetUsage(current.name)}
              conformance={getWidgetConformance(current.name)}
              propsData={propsData}
            />
            <div className="catalogue-examples">
              {current.examples.map((example) => (
                <Example key={example.label} example={example} expand={expandOverlays} />
              ))}
            </div>
          </section>
        )}
      </main>
      <ConfirmHost />
    </div>
  );
}
