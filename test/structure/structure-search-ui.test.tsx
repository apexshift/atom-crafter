// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, test, vi } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import type { Node } from '../../engine/page/pageModel.ts';

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function el(id: string, name: string, children: Node[] = [], className?: string): Node {
  return {
    id,
    kind: 'element',
    name,
    props: className ? { class: { type: 'string', value: className } } : {},
    children,
  };
}

const panelProps = {
  layouts: [],
  currentLayoutName: '',
  selectedId: null,
  onSelect: () => {},
  onDropComponent: () => {},
  onMoveNode: () => {},
  onRemoveNode: () => {},
  onCopyNode: () => {},
  onDuplicateNode: () => {},
  onPasteNode: () => {},
  onRawChange: () => {},
  onConvertNode: () => {},
  onUnlinkNode: () => {},
};

describe('structure search bar', () => {
  test('sits above Frontmatter, outlines matches, and turns dragging off while a query is set', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(
          WithPanelView,
          null,
          React.createElement(StructurePanel, {
            ...panelProps,
            pageState: {
              editable: true as const,
              model: {
                nodes: [el('html', 'html', [el('body', 'body', [el('title', 'h1', [], 'hero')])])],
                imports: [],
              },
            },
          }),
        ),
      );
      await settle(20);
    });
    try {
      const search = container.querySelector<HTMLInputElement>('input[aria-label="Search structure"]');
      const tree = container.querySelector('[role="tree"][aria-label="Page structure"]');
      expect(search).toBeTruthy();
      expect(search?.closest('.structure-search-field')).toBeTruthy();
      expect(tree).toBeTruthy();
      expect(search!.compareDocumentPosition(tree!) & 4).toBeTruthy();
      expect(container.querySelector('.frontmatter-node')).toBeTruthy();
      const row = container.querySelector('[data-node-id="html"]');
      expect(row?.getAttribute('draggable')).toBe('true');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(search, 'hero');
        search!.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(0);
      });
      expect(container.querySelector('[data-node-id="title"]')?.getAttribute('data-search-hit')).toBe('match');
      expect(container.querySelector('[data-node-id="body"]')?.getAttribute('data-search-hit')).toBe('dim');
      expect(container.querySelector('[data-node-id="html"]')?.getAttribute('draggable')).toBe('false');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(search, '');
        search!.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(0);
      });
      expect(container.querySelector('[data-node-id="html"]')?.getAttribute('draggable')).toBe('true');
      const filterBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Filter structure"]');
      await act(async () => { filterBtn!.click(); await settle(0); });
      const radios = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
      expect(radios.map((el) => el.getAttribute('aria-checked'))).toContain('true');
      expect(radios.find((el) => el.getAttribute('aria-checked') === 'true')?.textContent).toContain('All');
      expect(radios.find((el) => el.getAttribute('aria-checked') === 'true')?.textContent).toContain('✓');
      const elements = radios.find((el) => el.textContent?.includes('Elements'));
      await act(async () => { elements!.click(); await settle(0); });
      expect(container.querySelector('[data-node-id="html"]')?.getAttribute('draggable')).toBe('false');
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('the search-focus tick focuses the field', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    useSelectionStore.setState({ structureSearchFocus: 0 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(
          WithPanelView,
          null,
          React.createElement(StructurePanel, {
            ...panelProps,
            pageState: {
              editable: true as const,
              model: { nodes: [el('html', 'html')], imports: [] },
            },
          }),
        ),
      );
      await settle(20);
    });
    try {
      await act(async () => {
        useSelectionStore.getState().setStructureSearchFocus((n) => n + 1);
        await settle(0);
      });
      expect(document.activeElement).toBe(container.querySelector('input[aria-label="Search structure"]'));
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
