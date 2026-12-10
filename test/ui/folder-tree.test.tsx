import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, vi } from 'vitest';
import FolderTree, { collectLeaves } from '../../electron-renderer/primitives/ui/FolderTree.tsx';
import type { FolderTreeNode } from '../../electron-renderer/primitives/ui/FolderTree.tsx';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

type Item = { id: string; label: string };

const leaf = (id: string, label = id): FolderTreeNode<Item> => ({
  kind: 'leaf',
  label,
  data: { id, label },
});

const folder = (
  label: string,
  children: FolderTreeNode<Item>[],
  opts?: { defaultOpen?: boolean },
): FolderTreeNode<Item> => ({
  kind: 'folder',
  label,
  path: `root/${label}`,
  children,
  ...opts,
});

const tree: FolderTreeNode<Item>[] = [
  folder('alpha', [leaf('a1', 'A-one'), leaf('a2', 'A-two')]),
  folder('beta', [
    folder('nested', [leaf('n1', 'Nested-one')]),
    leaf('b1', 'B-one'),
  ]),
  leaf('top', 'Top'),
];

let host: HTMLElement | null = null;

function mount(ui: React.ReactNode): HTMLElement {
  host = document.createElement('div');
  document.body.append(host);
  act(() => createRoot(host!).render(<>{ui}</>));
  return host;
}

function unmount(): void {
  host?.remove();
  host = null;
}

// ---------------------------------------------------------------------------
// collectLeaves
// ---------------------------------------------------------------------------

describe('collectLeaves', () => {
  it('returns leaf data from flat nodes', () => {
    const nodes: FolderTreeNode<string>[] = [
      { kind: 'leaf', label: 'x', data: 'x' },
      { kind: 'leaf', label: 'y', data: 'y' },
    ];
    expect(collectLeaves(nodes)).toEqual(['x', 'y']);
  });

  it('descends through nested folders', () => {
    const nodes: FolderTreeNode<string>[] = [
      {
        kind: 'folder',
        label: 'f',
        path: 'f',
        children: [
          { kind: 'leaf', label: 'a', data: 'a' },
          {
            kind: 'folder',
            label: 'g',
            path: 'f/g',
            children: [{ kind: 'leaf', label: 'b', data: 'b' }],
          },
        ],
      },
    ];
    expect(collectLeaves(nodes)).toEqual(['a', 'b']);
  });

  it('returns empty array for empty nodes', () => {
    expect(collectLeaves([])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// FolderTree rendering
// ---------------------------------------------------------------------------

describe('FolderTree', () => {
  afterEach(unmount);

  const renderLeaf = (item: Item) => <span data-id={item.id}>{item.label}</span>;

  it('renders leaf items via renderLeaf', () => {
    const el = mount(<FolderTree nodes={[leaf('x', 'X-label')]} renderLeaf={renderLeaf} />);
    expect(el.querySelector('[data-id="x"]')?.textContent).toBe('X-label');
  });

  it('renders folders with toggle buttons', () => {
    const el = mount(<FolderTree nodes={tree} renderLeaf={renderLeaf} />);
    const buttons = el.querySelectorAll('button.folder-tree-toggle');
    expect(buttons.length).toBeGreaterThanOrEqual(2);
  });

  it('starts folders open by default and shows their leaves', () => {
    const el = mount(<FolderTree nodes={tree} renderLeaf={renderLeaf} />);
    // alpha's leaves should be visible
    expect(el.querySelector('[data-id="a1"]')).not.toBeNull();
    expect(el.querySelector('[data-id="a2"]')).not.toBeNull();
    // top-level leaf
    expect(el.querySelector('[data-id="top"]')).not.toBeNull();
  });

  it('starts folders closed when defaultOpen=false', () => {
    const el = mount(
      <FolderTree nodes={tree} renderLeaf={renderLeaf} defaultOpen={false} />,
    );
    // No folder children visible — only the top-level leaf
    expect(el.querySelector('[data-id="a1"]')).toBeNull();
    expect(el.querySelector('[data-id="top"]')).not.toBeNull();
  });

  it('node-level defaultOpen overrides the prop', () => {
    const nodes: FolderTreeNode<Item>[] = [
      folder('open-me', [leaf('in', 'Inside')], { defaultOpen: true }),
    ];
    const el = mount(
      <FolderTree nodes={nodes} renderLeaf={renderLeaf} defaultOpen={false} />,
    );
    expect(el.querySelector('[data-id="in"]')).not.toBeNull();
  });

  it('toggle button collapses and expands a folder', () => {
    const el = mount(
      <FolderTree
        nodes={[folder('alpha', [leaf('a1', 'A-one')])]}
        renderLeaf={renderLeaf}
      />,
    );
    expect(el.querySelector('[data-id="a1"]')).not.toBeNull();

    const btn = el.querySelector<HTMLButtonElement>('button.folder-tree-toggle')!;
    act(() => btn.click());
    expect(el.querySelector('[data-id="a1"]')).toBeNull();

    act(() => btn.click());
    expect(el.querySelector('[data-id="a1"]')).not.toBeNull();
  });

  it('marks structurally empty folders with --empty class and keeps them expandable', () => {
    const nodes: FolderTreeNode<Item>[] = [
      { kind: 'folder', label: 'empty', path: 'empty', children: [] },
    ];
    const el = mount(<FolderTree nodes={nodes} renderLeaf={renderLeaf} />);
    const li = el.querySelector('.folder-tree-folder--empty');
    expect(li).not.toBeNull();
    const btn = li!.querySelector<HTMLButtonElement>('button')!;
    // Dimmed but still interactive — users can expand to see the structure.
    expect(btn.disabled).toBe(false);
  });

  it('isLeafEnabled dims folders that have leaves but none enabled', () => {
    const nodes: FolderTreeNode<Item>[] = [
      folder('has-files', [leaf('f1', 'File1'), leaf('f2', 'File2')]),
      folder('has-entry', [leaf('e1', 'Entry1')]),
    ];
    // Only leaves with id starting 'e' are "enabled"
    const isLeafEnabled = (item: Item) => item.id.startsWith('e');
    const el = mount(
      <FolderTree nodes={nodes} renderLeaf={renderLeaf} isLeafEnabled={isLeafEnabled} />,
    );
    const folders = el.querySelectorAll('.folder-tree-folder');
    const emptyFolders = el.querySelectorAll('.folder-tree-folder--empty');
    expect(folders.length).toBe(2);
    // Only 'has-files' is dimmed — it has leaves but none are enabled.
    expect(emptyFolders.length).toBe(1);
    expect(emptyFolders[0]!.querySelector('button')!.textContent).toContain('has-files');
  });

  it('isLeafEnabled does not hide the leaves themselves', () => {
    const nodes: FolderTreeNode<Item>[] = [
      folder('dir', [leaf('f1', 'File1'), leaf('e1', 'Entry1')]),
    ];
    const el = mount(
      <FolderTree
        nodes={nodes}
        renderLeaf={renderLeaf}
        isLeafEnabled={(item) => item.id.startsWith('e')}
      />,
    );
    // Both leaves are still rendered; isLeafEnabled only affects folder dimming.
    expect(el.querySelector('[data-id="f1"]')).not.toBeNull();
    expect(el.querySelector('[data-id="e1"]')).not.toBeNull();
  });

  it('hides leaves where isVisible returns false', () => {
    const el = mount(
      <FolderTree
        nodes={tree}
        renderLeaf={renderLeaf}
        isVisible={(item) => item.id === 'a1'}
      />,
    );
    expect(el.querySelector('[data-id="a1"]')).not.toBeNull();
    expect(el.querySelector('[data-id="a2"]')).toBeNull();
    expect(el.querySelector('[data-id="b1"]')).toBeNull();
    expect(el.querySelector('[data-id="top"]')).toBeNull();
  });

  it('hides folders whose subtree has no visible leaves', () => {
    const nodes: FolderTreeNode<Item>[] = [
      folder('visible', [leaf('v', 'V')]),
      folder('hidden', [leaf('h', 'H')]),
    ];
    const el = mount(
      <FolderTree
        nodes={nodes}
        renderLeaf={renderLeaf}
        isVisible={(item) => item.id === 'v'}
      />,
    );
    const toggles = el.querySelectorAll('button.folder-tree-toggle');
    // Only the 'visible' folder toggle should appear
    expect(toggles.length).toBe(1);
    expect(toggles[0]!.textContent).toContain('visible');
  });

  it('force-expands folders when isVisible is provided and matches exist', () => {
    const nodes: FolderTreeNode<Item>[] = [
      folder('closed-start', [leaf('c', 'C')], { defaultOpen: false }),
    ];
    const el = mount(
      <FolderTree
        nodes={nodes}
        renderLeaf={renderLeaf}
        // isVisible provided and matching → should force-expand
        isVisible={() => true}
        defaultOpen={false}
      />,
    );
    expect(el.querySelector('[data-id="c"]')).not.toBeNull();
  });

  it('accepts a custom renderFolderHead', () => {
    const el = mount(
      <FolderTree
        nodes={[folder('mydir', [leaf('x', 'X')])]}
        renderLeaf={renderLeaf}
        renderFolderHead={({ label, toggleOpen }) => (
          <div data-testid="custom-head" onClick={toggleOpen}>
            {label}
          </div>
        )}
      />,
    );
    expect(el.querySelector('[data-testid="custom-head"]')?.textContent).toBe('mydir');
  });

  it('passes leaf data array to renderFolderHead', () => {
    const received: Item[][] = [];
    mount(
      <FolderTree
        nodes={[folder('f', [leaf('x', 'X'), leaf('y', 'Y')])]}
        renderLeaf={renderLeaf}
        renderFolderHead={({ leaves, toggleOpen }) => {
          received.push(leaves);
          return <button onClick={toggleOpen}>head</button>;
        }}
      />,
    );
    expect(received[0]?.map((l) => l.id)).toEqual(['x', 'y']);
  });

  it('a folder and a leaf with the same name keep separate keys across re-renders', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const docsFolder: FolderTreeNode<Item> = {
      kind: 'folder', label: 'docs', path: 'docs', children: [leaf('g', 'guide.md')],
    };
    const docsLeaf = leaf('docs-file', 'docs');
    const root = createRoot((host = document.createElement('div')));
    document.body.append(host);
    const render = (nodes: FolderTreeNode<Item>[]) =>
      act(() => root.render(<FolderTree nodes={nodes} renderLeaf={renderLeaf} />));

    render([docsFolder, docsLeaf]);
    render([docsFolder, folder('public', [leaf('p')]), docsLeaf]);
    render([docsFolder, docsLeaf]);

    expect(host.querySelectorAll('.folder-tree-folder')).toHaveLength(1);
    expect(host.querySelectorAll(':scope > ul > .folder-tree-leaf')).toHaveLength(1);
    expect(errors.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false);
    errors.mockRestore();
  });

  it('applies className to the root ul', () => {
    const el = mount(
      <FolderTree nodes={[]} renderLeaf={renderLeaf} className="my-custom" />,
    );
    expect(el.querySelector('ul.folder-tree.my-custom')).not.toBeNull();
  });
});
