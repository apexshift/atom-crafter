// Double-click rename in the Pages panel (#938). The input stays open when the
// typed name is already a sibling, and Escape never reaches onRenamePage.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import PagesPanel from '../../src/panels/PagesPanel.jsx';
import type { PageRenameResult } from '../../shared/ipcContracts.ts';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent {
  if (typeof C !== 'function') throw new Error('expected component');
  return C as LooseComponent;
}

const pages = [
  { path: '/p/src/pages/about.astro', name: 'about.astro', route: '/about' },
  { path: '/p/src/pages/team.astro', name: 'team.astro', route: '/team' },
];

function harness(onRenamePage: (page: { path: string; name: string }, to: string) => Promise<PageRenameResult>) {
  const onMovePage = vi.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = async () => {
    await act(async () => {
      root.render(
        React.createElement(asLoose(PagesPanel), {
          scan: { pages, pageFolders: [] },
          currentPage: null,
          onSelect: () => {},
          onCreate: () => {},
          onDelete: () => {},
          onRescan: () => {},
          onMovePage,
          onRenamePage,
          onCreateFolder: () => {},
          onRenameFolder: () => {},
          onDeleteFolder: () => {},
        })
      );
    });
  };
  return { container, root, onMovePage, render };
}

async function openAbout(container: HTMLElement) {
  const row = [...container.querySelectorAll('.list-item')].find((el) => el.textContent?.includes('about'));
  if (!row) throw new Error('about row missing');
  await act(async () => {
    row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  });
  const input = container.querySelector<HTMLInputElement>('input.rename-input');
  if (!input) throw new Error('rename input missing');
  return input;
}

function setInput(input: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (!setter) throw new Error('input value setter missing');
  setter.call(input, text);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('PagesPanel page rename', () => {
  test('an existing sibling name marks the input invalid and does not rename', async () => {
    const onRenamePage = vi.fn(async () => ({ ok: true as const, value: { renamedFile: '/x', updatedFiles: [] } }));
    const h = harness(onRenamePage);
    await h.render();
    const input = await openAbout(h.container);
    await act(async () => {
      setInput(input, 'team');
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 180));
    });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(h.container.textContent).toContain('name already in use');
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onRenamePage).not.toHaveBeenCalled();
    expect(h.onMovePage).not.toHaveBeenCalled();
    expect(h.container.querySelector('input.rename-input')).toBe(input);
    await act(async () => { h.root.unmount(); });
    h.container.remove();
  });

  test('Escape closes the input and a following blur does not rename', async () => {
    const onRenamePage = vi.fn(async () => ({ ok: true as const, value: { renamedFile: '/x', updatedFiles: [] } }));
    const h = harness(onRenamePage);
    await h.render();
    const input = await openAbout(h.container);
    await act(async () => {
      setInput(input, 'contact');
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    });
    expect(onRenamePage).not.toHaveBeenCalled();
    expect(h.container.querySelector('input.rename-input')).toBeNull();
    await act(async () => { h.root.unmount(); });
    h.container.remove();
  });

  test('a free name stays open until the rename result, then closes', async () => {
    let finish: (result: PageRenameResult) => void = () => {};
    const onRenamePage = vi.fn(() => new Promise<PageRenameResult>((resolve) => { finish = resolve; }));
    const h = harness(onRenamePage);
    await h.render();
    const input = await openAbout(h.container);
    await act(async () => {
      setInput(input, 'contact');
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onRenamePage).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/p/src/pages/about.astro', name: 'about.astro' }),
      'contact.astro',
    );
    expect(h.container.querySelector('input.rename-input')).toBe(input);
    await act(async () => {
      finish({ ok: true, value: { renamedFile: '/p/src/pages/contact.astro', updatedFiles: [] } });
    });
    expect(h.container.querySelector('input.rename-input')).toBeNull();
    await act(async () => { h.root.unmount(); });
    h.container.remove();
  });
});
