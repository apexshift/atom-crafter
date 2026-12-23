// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, test, vi } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import type { Node } from '../../engine/page/pageModel.ts';
import type { StructureSelectMods } from '../../electron-renderer/features/structure/StructurePanel.tsx';

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function el(id: string, name: string, children: Node[] = []): Node {
  return { id, kind: 'element', name, props: {}, children };
}

function pageTree(): Node {
  return el('html', 'html', [
    el('head', 'head'),
    el('body', 'body', [el('wrap', 'div', [el('title', 'h1'), el('extra', 'p')])]),
  ]);
}

function layoutTree(): Node {
  const copy: Node = { id: 'copy', kind: 'element', name: 'p', props: {}, children: [] };
  const host: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [copy] };
  return { id: 'layout', kind: 'component', name: 'Base', props: {}, children: [host] };
}

type Pick = { id: string; mods?: StructureSelectMods };

function panelProps(nodes: Node[], extra: Record<string, unknown> = {}) {
  return {
    pageState: { editable: true as const, model: { nodes, imports: [] } },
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
    ...extra,
  };
}

function selectedIds(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[role="treeitem"][aria-selected="true"]')].map((row) => {
    const id = row.getAttribute('data-node-id');
    const pseudo = row.getAttribute('data-pseudo');
    if (pseudo) return `${id}::${pseudo}`;
    if (row.classList.contains('structure-lane-head')) return `${id}::slot`;
    return id ?? '';
  });
}

function mustEl(container: HTMLElement, selector: string): HTMLElement {
  const node = container.querySelector(selector);
  if (!(node instanceof HTMLElement)) throw new Error(`missing ${selector}`);
  return node;
}

async function mount(nodes: Node[], extra: Record<string, unknown> = {}) {
  vi.stubGlobal('bridge', { platform: 'darwin' });
  usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const picks: Pick[] = [];
  await act(async () => {
    root.render(
      React.createElement(
        WithPanelView,
        null,
        React.createElement(StructurePanel, {
          ...panelProps(nodes, extra),
          onSelect: (id: string, _pseudo?: unknown, mods?: StructureSelectMods) => {
            picks.push({ id, ...(mods ? { mods } : {}) });
          },
        }),
      ),
    );
    await settle(20);
  });
  return {
    container,
    picks,
    async rerender(next: Record<string, unknown>) {
      await act(async () => {
        root.render(
          React.createElement(
            WithPanelView,
            null,
            React.createElement(StructurePanel, {
              ...panelProps(nodes, { ...extra, ...next }),
              onSelect: (id: string, _pseudo?: unknown, mods?: StructureSelectMods) => {
                picks.push({ id, ...(mods ? { mods } : {}) });
              },
            }),
          ),
        );
        await settle(0);
      });
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

function press(target: EventTarget, key: string, mods: { shiftKey?: boolean } = {}) {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, shiftKey: !!mods.shiftKey }),
  );
}

describe('structure keys walk the drawn rows', () => {
  test('arrows, Home, and End follow the drawn list when the tree has focus', async () => {
    const ui = await mount([pageTree()], { selectedId: 'html' });
    try {
      const html = mustEl(ui.container, '[data-node-id="html"]');
      await act(async () => {
        html.click();
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['html']);
      await act(async () => {
        press(html, 'ArrowDown');
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['head']);
      const head = mustEl(ui.container, '[data-node-id="head"]');
      await act(async () => {
        press(head, 'ArrowDown');
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['body']);
      const body = mustEl(ui.container, '[data-node-id="body"]');
      await act(async () => {
        press(body, 'ArrowRight');
        await settle(0);
      });
      expect(ui.container.querySelector('[data-node-id="wrap"]')).toBeTruthy();
      await act(async () => {
        press(body, 'ArrowRight');
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['wrap']);
      const wrap = mustEl(ui.container, '[data-node-id="wrap"]');
      await act(async () => {
        press(wrap, 'ArrowLeft');
        await settle(0);
        press(wrap, 'ArrowLeft');
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['body']);
      await act(async () => {
        press(body, 'Home');
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['html']);
      await act(async () => {
        press(html, 'End');
        await settle(0);
      });
      expect(selectedIds(ui.container).at(-1)).toBe('body');
    } finally {
      await ui.unmount();
    }
  });

  test('keys on the window keep the canvas parent, child, and sibling walk', async () => {
    const ui = await mount([pageTree()], { selectedId: 'html' });
    try {
      ui.picks.length = 0;
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await settle(0);
      });
      expect(ui.picks.at(-1)?.id).toBe('head');
      await ui.rerender({ selectedId: 'head' });
      ui.picks.length = 0;
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        await settle(0);
      });
      expect(ui.picks.at(-1)?.id).toBe('body');
    } finally {
      await ui.unmount();
    }
  });

  test('⌘-click toggles, ⇧-click and ⇧↓ select a range of drawn rows', async () => {
    const ui = await mount([pageTree()], { selectedId: 'html' });
    try {
      const html = mustEl(ui.container, '[data-node-id="html"]');
      const head = mustEl(ui.container, '[data-node-id="head"]');
      const body = mustEl(ui.container, '[data-node-id="body"]');
      await act(async () => {
        html.click();
        await settle(0);
      });
      await act(async () => {
        head.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['html', 'head']);
      await act(async () => {
        head.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['html']);
      await act(async () => {
        html.click();
        await settle(0);
        body.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['html', 'head', 'body']);
      expect(ui.picks.at(-1)?.mods?.rangeIds).toEqual(['html', 'head', 'body']);
      await act(async () => {
        html.click();
        await settle(0);
        press(html, 'ArrowDown', { shiftKey: true });
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['html', 'head']);
    } finally {
      await ui.unmount();
    }
  });

  test('replacing a multi-selection with one id and bumping revealTick selects only that row', async () => {
    const ui = await mount([pageTree()], { selectedId: 'html', revealTick: 0 });
    try {
      await act(async () => {
        mustEl(ui.container, '[aria-label="Expand body"]').click();
        await settle(0);
        mustEl(ui.container, '[aria-label="Expand div"]').click();
        await settle(0);
      });
      const title = mustEl(ui.container, '[data-node-id="title"]');
      const extra = mustEl(ui.container, '[data-node-id="extra"]');
      await act(async () => {
        title.click();
        await settle(0);
        extra.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
        await settle(0);
      });
      expect(selectedIds(ui.container)).toEqual(['title', 'extra']);
      await ui.rerender({ selectedId: 'wrap', selectedIds: ['wrap'], revealTick: 1 });
      expect(selectedIds(ui.container)).toEqual(['wrap']);
    } finally {
      await ui.unmount();
    }
  });

  test('⌥-click on a chevron expands everything inside that row', async () => {
    const ui = await mount([pageTree()]);
    try {
      expect(ui.container.querySelector('[data-node-id="wrap"]')).toBeNull();
      const expand = mustEl(ui.container, '[aria-label="Expand body"]');
      await act(async () => {
        expand.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
        await settle(0);
      });
      expect(ui.container.querySelector('[data-node-id="wrap"]')).toBeTruthy();
      expect(ui.container.querySelector('[data-node-id="title"]')).toBeTruthy();
    } finally {
      await ui.unmount();
    }
  });

  test('typing a letter does not move the selection', async () => {
    const ui = await mount([pageTree()], { selectedId: 'html' });
    try {
      const html = mustEl(ui.container, '[data-node-id="html"]');
      await act(async () => {
        html.click();
        await settle(0);
      });
      ui.picks.length = 0;
      await act(async () => {
        press(html, 'h');
        press(html, 'b');
        await settle(0);
      });
      expect(ui.picks).toEqual([]);
      expect(selectedIds(ui.container)).toEqual(['html']);
    } finally {
      await ui.unmount();
    }
  });

  test('the walk includes layout, slot, component, and pseudo rows, and aria-level keeps climbing in a slot', async () => {
    const ui = await mount([layoutTree()], {
      selectedId: 'layout',
      insertables: [
        { name: 'Base', slots: ['header', 'default'] },
        { name: 'Card', slots: ['header', 'default'] },
      ],
      beforeIds: new Set(['copy']),
      afterIds: new Set(['copy']),
    });
    try {
      const expandCard = ui.container.querySelector('[aria-label="Expand Card"]');
      if (expandCard instanceof HTMLElement) {
        await act(async () => {
          expandCard.click();
          await settle(0);
        });
      }
      const layout = mustEl(ui.container, '[data-node-id="layout"]');
      await act(async () => {
        layout.click();
        await settle(0);
        press(layout, 'ArrowDown');
        await settle(0);
      });
      expect(selectedIds(ui.container).some((id) => id.endsWith('::slot'))).toBe(true);
      const copy = ui.container.querySelector('[data-node-id="copy"]:not([data-pseudo])');
      expect(copy instanceof HTMLElement).toBe(true);
      expect(ui.container.querySelector('[data-pseudo="before"]')).toBeTruthy();
      const slot = [...ui.container.querySelectorAll('.structure-lane-head')].find((row) =>
        (row.textContent ?? '').toLowerCase().includes('default'),
      );
      expect(slot instanceof HTMLElement).toBe(true);
      if (!(copy instanceof HTMLElement) || !(slot instanceof HTMLElement)) return;
      expect(Number(copy.getAttribute('aria-level'))).toBeGreaterThan(Number(slot.getAttribute('aria-level')));
    } finally {
      await ui.unmount();
    }
  });
});
