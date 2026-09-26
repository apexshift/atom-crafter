import React, { useEffect, useMemo, useState } from 'react';
import { ConfirmHost } from '../ui/ConfirmDialog.tsx';
import ExampleBoundary from './ExampleBoundary.tsx';
import type { CatalogueEntry, CatalogueExample } from './types.ts';
import { srcTree } from './tree.ts';
import type { TreeFolder, TreeNode } from './tree.ts';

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

function FolderNode({
  node,
  current,
  visibleNames,
  defaultOpen,
}: {
  node: TreeFolder;
  current: CatalogueEntry | undefined;
  visibleNames: Set<string>;
  defaultOpen: boolean;
}): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen);

  const renderedChildren = node.children.map((child: TreeNode) => {
    if (child.kind === 'folder') {
      return (
        <FolderNode
          key={child.path}
          node={child}
          current={current}
          visibleNames={visibleNames}
          defaultOpen={child.hasExamples}
        />
      );
    }
    // entry node — only render if in the visible set
    if (!visibleNames.has(child.entryName)) return null;
    return (
      <li key={child.entryName} className="catalogue-tree-entry">
        <a
          href={`#${encodeURIComponent(child.entryName)}`}
          aria-current={current?.name === child.entryName ? 'page' : undefined}
        >
          {child.label}
        </a>
      </li>
    );
  });

  const hasVisibleChildren = renderedChildren.some((c) => c !== null);

  return (
    <li className={`catalogue-tree-folder${node.hasExamples ? '' : ' catalogue-tree-folder--empty'}`}>
      <button
        type="button"
        className="catalogue-tree-toggle"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        disabled={!node.hasExamples && node.children.length === 0}
      >
        <span className="catalogue-tree-arrow">{open ? '▾' : '▸'}</span>
        {node.label}
      </button>
      {open && hasVisibleChildren && <ul>{renderedChildren}</ul>}
    </li>
  );
}

export default function Catalogue({ entries, expandOverlays = false }: Props): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(fromHash);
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
        {isFiltering ? (
          <>
            {groups.map(([category, list]) => (
              <section key={category}>
                <h2>{category} <span className="catalogue-count">{list.length}</span></h2>
                <ul>
                  {list.map((entry) => (
                    <li key={entry.name}>
                      <a
                        href={`#${encodeURIComponent(entry.name)}`}
                        aria-current={entry === current ? 'page' : undefined}
                      >
                        {entry.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {visible.length === 0 && <p className="catalogue-empty">No widget matches "{query}".</p>}
          </>
        ) : (
          <ul className="catalogue-tree">
            {srcTree.children.map((child: TreeNode) =>
              child.kind === 'folder' ? (
                <FolderNode
                  key={child.path}
                  node={child}
                  current={current}
                  visibleNames={visibleNames}
                  defaultOpen={child.hasExamples}
                />
              ) : null,
            )}
          </ul>
        )}
      </nav>
      <main className="catalogue-main">
        {current && (
          <section key={current.name} className="catalogue-entry">
            <h2>{current.name}</h2>
            <p>{current.description}</p>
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
