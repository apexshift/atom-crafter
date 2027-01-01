// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, test, vi } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import type { Node } from '../../engine/page/pageModel.ts';

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function layoutTree(): Node {
  return {
    id: 'layout',
    kind: 'component',
    name: 'Base',
    props: {},
    children: [
      {
        id: 'h',
        kind: 'element',
        name: 'h1',
        props: { slot: { type: 'string', value: 'header' } },
        children: [],
      },
      { id: 'hero-note', kind: 'comment', value: 'Hero' },
      {
        id: 'card',
        kind: 'component',
        name: 'Card',
        props: {},
        children: [{ id: 'copy', kind: 'element', name: 'p', props: {}, children: [] }],
      },
    ],
  };
}

function panelProps(extra: Record<string, unknown> = {}) {
  return {
    pageState: { editable: true as const, model: { nodes: [layoutTree()], imports: [] } },
    layouts: [{ name: 'Base' }, { name: 'Side' }],
    currentLayoutName: 'Base',
    insertables: [
      { name: 'Base', slots: ['header', 'default'] },
      { name: 'Card', slots: ['header', 'footer'] },
    ],
    selectedId: null,
    onSelect: () => {},
    onDropComponent: () => {},
    onMoveNode: () => {},
    onRemoveNode: () => {},
    onCopyNode: () => {},
    onDuplicateNode: () => {},
    onPasteNode: () => {},
    onChangeLayout: () => {},
    onRawChange: () => {},
    onHoverNode: () => {},
    hasClipboard: () => false,
    onConvertNode: () => {},
    onUnlinkNode: () => {},
    ...extra,
  };
}

describe('structure — the layout header menu', () => {
  const rightClick = async (container: HTMLElement, id: string) =>
    act(async () => {
      container
        .querySelector(`.structure-node[data-node-id="${id}"]`)!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
      await settle(10);
    });
  const item = (label: RegExp) =>
    [...document.querySelectorAll<HTMLElement>('.ctx-menu-item')].find((el) => label.test(el.textContent || ''));

  const setup = async (extra: Record<string, unknown> = {}) => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(WithPanelView, null, React.createElement(StructurePanel, panelProps(extra))),
      );
      await settle(20);
    });
    return { container, root };
  };

  test('the layout menu offers change, open, remove, and collapse inside', async () => {
    const { container, root } = await setup();
    try {
      const layoutRow = container.querySelector('.structure-node.layout-node');
      expect(layoutRow?.querySelector('.structure-box-kind')?.textContent).toBe('Layout');
      expect(layoutRow?.querySelector('.label')?.textContent).toBe('Base');
      expect(container.querySelector('.structure-host-box.is-layout > .structure-branch')).toBeNull();
      expect(container.querySelector('.structure-host-box.is-layout > .structure-slot-box')).toBeTruthy();
      expect(container.querySelector('.structure-slot-kids')).toBeTruthy();
      const slotHeads = [...container.querySelectorAll('.structure-lane-head')];
      const headerSlot = slotHeads.find((el) => {
        return el.querySelector('.structure-slot-chip')?.textContent === 'Slot: header';
      });
      expect(headerSlot?.querySelector('.prop-preview')?.textContent).toBe('1');
      expect(
        slotHeads.some((el) => (el.querySelector('.structure-slot-chip')?.textContent || '').startsWith('Slot:')),
      ).toBe(true);
      const cardHead = [...container.querySelectorAll('.structure-node')].find(
        (el) => el.querySelector('.structure-box-kind')?.textContent === 'Component',
      );
      expect(cardHead?.querySelector('.structure-host-note')?.textContent).toBe('Hero');
      expect(cardHead?.querySelector('.label')?.textContent).toBe('Card');
      const expand = cardHead?.querySelector<HTMLElement>('[aria-label^="Expand"]');
      expect(!!expand, 'Card starts collapsed').toBe(true);
      await act(async () => { expand!.click(); await settle(10); });
      const emptySlot = [...container.querySelectorAll('.structure-lane-head')].find(
        (el) => el.querySelector('.prop-preview')?.textContent === 'empty',
      );
      expect(emptySlot?.querySelector('.prop-preview')?.classList.contains('is-empty-slot')).toBe(true);
      const hint = emptySlot?.querySelector('.prop-preview');
      const actions = emptySlot?.querySelector('.structure-row-actions');
      expect(hint && actions && hint.nextElementSibling === actions, 'the hint sits immediately before the row actions').toBe(true);
      expect(!!emptySlot?.querySelector('.row-action')).toBe(true);
      const undeclaredHeads = [...container.querySelectorAll('.structure-slot-box.is-undeclared .structure-lane-head')];
      expect(undeclaredHeads.length).toBeGreaterThan(0);
      expect(
        undeclaredHeads.every((el) => el.querySelector('.structure-slot-chip.is-undeclared')),
        'undeclared slots keep an amber chip',
      ).toBe(true);
      expect(
        undeclaredHeads.every((el) => !el.querySelector('[aria-label$="everything inside"]')),
        'undeclared slot headers hide expand-all',
      ).toBe(true);
      await rightClick(container, 'layout');
      const menu = document.querySelector('.ctx-menu');
      expect(menu?.getAttribute('aria-label')).toBe('Layout · Base');
      expect(menu?.querySelector('.ctx-menu-tag')?.textContent).toBe('Layout');
      expect(menu?.querySelector('.ctx-menu-sep')?.textContent).toBe('·');
      expect(menu?.querySelector('.ctx-menu-label')?.textContent).toBe('Base');
      expect(item(/^Change layout/)?.getAttribute('aria-haspopup')).toBe('menu');
      expect(item(/^Open layout file$/)).toBeTruthy();
      expect(item(/^Remove layout$/)).toBeTruthy();
      expect(item(/everything inside/)).toBeTruthy();
      expect(item(/^Copy/)).toBeUndefined();
      expect(item(/unlink/i)).toBeUndefined();
      expect(item(/Add layout/i)).toBeUndefined();
      expect(item(/^Add child/)).toBeUndefined();
      expect(item(/Convert/)).toBeUndefined();
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('Change layout lists layouts with the current one ticked', async () => {
    const picked: string[] = [];
    const { container, root } = await setup({
      onChangeLayout: (name: string | null) => {
        if (name) picked.push(name);
      },
    });
    try {
      await rightClick(container, 'layout');
      await act(async () => {
        item(/^Change layout/)!.click();
        await settle(10);
      });
      const current = document.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]');
      expect(current?.textContent).toContain('Base');
      const side = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find((el) =>
        (el.textContent || '').includes('Side'),
      );
      expect(side?.getAttribute('aria-checked')).toBe('false');
      await act(async () => {
        side!.click();
        await settle(5);
      });
      expect(picked).toEqual(['Side']);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('Remove layout and Open layout file act on the layout', async () => {
    const layouts: Array<string | null> = [];
    const opened: string[] = [];
    const { container, root } = await setup({
      onChangeLayout: (name: string | null) => layouts.push(name),
      onOpenComponent: (name: string) => opened.push(name),
    });
    try {
      await rightClick(container, 'layout');
      await act(async () => {
        item(/^Open layout file$/)!.click();
        await settle(5);
      });
      expect(opened).toEqual(['Base']);
      await rightClick(container, 'layout');
      await act(async () => {
        item(/^Remove layout$/)!.click();
        await settle(5);
      });
      expect(layouts).toEqual([null]);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('a component box header offers the full component menu', async () => {
    const { container, root } = await setup();
    try {
      await rightClick(container, 'card');
      const menu = document.querySelector('.ctx-menu');
      expect(menu?.querySelector('.ctx-menu-tag')?.textContent).toBe('Card');
      expect(item(/^Copy/)).toBeTruthy();
      expect(item(/^Duplicate/)).toBeTruthy();
      expect(item(/Unlink component/)).toBeTruthy();
      expect(item(/Convert to component/)).toBeUndefined();
      expect(item(/^Change layout/)).toBeUndefined();
      expect(item(/^Remove layout/)).toBeUndefined();
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
