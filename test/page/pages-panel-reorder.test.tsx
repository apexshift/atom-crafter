// Same-folder drags reorder. A drop into another folder still moves the file.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import { DND } from '../../shared/canvasProtocol.ts';
import PagesPanel from '../../src/panels/PagesPanel.jsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent {
  if (typeof C !== 'function') throw new Error('expected component');
  return C as LooseComponent;
}

const about = { path: '/p/src/pages/about.astro', name: 'about.astro', route: '/about' };
const team = { path: '/p/src/pages/team.astro', name: 'team.astro', route: '/team' };
const post = { path: '/p/src/pages/blog/post.astro', name: 'blog/post.astro', route: '/blog/post' };

function harness(opts: { pageOrder?: string[] } = {}) {
  const onMovePage = vi.fn();
  const onReorder = vi.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = async () => {
    await act(async () => {
      root.render(
        React.createElement(asLoose(PagesPanel), {
          scan: { pages: [about, team, post], pageFolders: ['blog'] },
          currentPage: null,
          pageOrder: opts.pageOrder ?? [],
          onSelect: () => {},
          onCreate: () => {},
          onDelete: () => {},
          onRescan: () => {},
          onMovePage,
          onRenamePage: async () => ({ ok: true, value: { renamedFile: about.path, updatedFiles: [] } }),
          onReorder,
          onCreateFolder: () => {},
          onRenameFolder: () => {},
          onDeleteFolder: () => {},
        })
      );
    });
  };
  const row = (label: string) => {
    const found = [...container.querySelectorAll('.list-item')].find((el) => {
      const text = el.querySelector('.label')?.textContent?.trim();
      return text === label;
    });
    if (!found) throw new Error(`missing row ${label}`);
    return found;
  };
  return { container, root, onMovePage, onReorder, render, row };
}

function drop(payload: { path: string; name: string }, target: Element, clientY: number) {
  const dataTransfer = {
    types: [DND.page],
    setData() {},
    getData(type: string) {
      return type === DND.page ? JSON.stringify(payload) : '';
    },
  };
  target.dispatchEvent(Object.assign(new Event('dragover', { bubbles: true, cancelable: true }), { dataTransfer }));
  target.dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer, clientY }));
}

describe('PagesPanel drag reorder', () => {
  test('a stored order renders listed names ahead of the default sort', async () => {
    const scanPages = [
      { path: '/p/src/pages/about.astro', name: 'about.astro', route: '/about' },
      { path: '/p/src/pages/index.astro', name: 'index.astro', route: '/' },
      { path: '/p/src/pages/404.astro', name: '404.astro', route: '/404' },
    ];
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(asLoose(PagesPanel), {
          scan: { pages: scanPages, pageFolders: [] },
          currentPage: null,
          pageOrder: ['404.astro', 'about.astro'],
          onSelect: () => {},
          onCreate: () => {},
          onDelete: () => {},
          onRescan: () => {},
          onMovePage: () => {},
          onRenamePage: async () => ({ ok: false, error: { code: 'INVALID', message: 'no' } }),
          onReorder: () => {},
          onCreateFolder: () => {},
          onRenameFolder: () => {},
          onDeleteFolder: () => {},
        })
      );
    });
    const labels = [...container.querySelectorAll('.list-item .label')].map((el) => el.textContent?.trim());
    expect(labels).toEqual(['index', '404', 'about']);
    await act(async () => { root.unmount(); });
    container.remove();
  });

  test('a same-folder drop reorders and a cross-folder drop moves', async () => {
    const h = harness();
    await h.render();
    const aboutRow = h.row('about');
    aboutRow.getBoundingClientRect = () => ({
      top: 100,
      height: 20,
      left: 0,
      width: 200,
      bottom: 120,
      right: 200,
      x: 0,
      y: 100,
      toJSON() { return {}; },
    });
    await act(async () => {
      drop(team, aboutRow, 101);
    });
    expect(h.onReorder).toHaveBeenCalledWith(['team.astro', 'about.astro']);
    expect(h.onMovePage).not.toHaveBeenCalled();

    await act(async () => {
      drop(post, aboutRow, 101);
    });
    expect(h.onMovePage).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'blog/post.astro' }),
      'post.astro',
    );
    expect(h.onReorder).toHaveBeenCalledTimes(1);
    await act(async () => { h.root.unmount(); });
    h.container.remove();
  });

  test('reordering two pages under a folder leaves index above that folder', async () => {
    const pages = [
      { path: '/p/src/pages/blog/index.astro', name: 'blog/index.astro', route: '/blog' },
      { path: '/p/src/pages/blog/a.astro', name: 'blog/a.astro', route: '/blog/a' },
      { path: '/p/src/pages/blog/b.astro', name: 'blog/b.astro', route: '/blog/b' },
      { path: '/p/src/pages/blog/drafts/note.astro', name: 'blog/drafts/note.astro', route: '/blog/drafts/note' },
    ];
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(asLoose(PagesPanel), {
          scan: { pages, pageFolders: ['blog', 'blog/drafts'] },
          currentPage: null,
          pageOrder: ['blog/b.astro', 'blog/a.astro'],
          onSelect: () => {},
          onCreate: () => {},
          onDelete: () => {},
          onRescan: () => {},
          onMovePage: () => {},
          onRenamePage: async () => ({ ok: false, error: { code: 'INVALID', message: 'no' } }),
          onReorder: () => {},
          onCreateFolder: () => {},
          onRenameFolder: () => {},
          onDeleteFolder: () => {},
        })
      );
    });
    const labels = [...container.querySelectorAll('.list-item')].map((el) => {
      const label = el.querySelector('.label')?.textContent?.trim() || '';
      return el.classList.contains('folder') ? `${label}/` : label;
    });
    expect(labels).toEqual(['blog/', 'index', 'drafts/', 'note', 'b', 'a']);
    await act(async () => { root.unmount(); });
    container.remove();
  });
});
