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

function el(id: string, name: string): Node {
  return {
    id,
    kind: 'element',
    name,
    props: { class: { type: 'string', value: id } },
    children: [],
  };
}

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
    onChangeLayout: () => {},
    onRawChange: () => {},
    onHoverNode: () => {},
    hasClipboard: () => false,
    onConvertNode: () => {},
    onUnlinkNode: () => {},
    ...extra,
  };
}

describe('structure — the element menu', () => {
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
        React.createElement(
          WithPanelView,
          null,
          React.createElement(StructurePanel, panelProps([el('card', 'div'), el('other', 'section')], extra)),
        ),
      );
      await settle(20);
    });
    return { container, root };
  };

  test('right-click and the menu button open the same menu headed by the tag and label', async () => {
    const { container, root } = await setup();
    const groupsOf = () =>
      [...document.querySelectorAll<HTMLElement>('[data-menu-group]')].map((el) => el.getAttribute('data-menu-group'));
    try {
      await rightClick(container, 'card');
      const fromClick = document.querySelector('.ctx-menu');
      expect(fromClick?.classList.contains('structure-menu')).toBe(true);
      expect(fromClick?.getAttribute('aria-label')).toBe('div · .card');
      expect(fromClick?.querySelector('.ctx-menu-tag')?.textContent).toBe('div');
      expect(fromClick?.querySelector('.ctx-menu-sep')?.textContent).toBe('·');
      expect(fromClick?.querySelector('.ctx-menu-label')?.textContent).toBe('.card');
      expect(groupsOf()).toEqual(['move', 'labels-and-styles', 'clipboard', 'visibility', 'structure', 'components']);
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle(5);
      });
      const menuBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Open menu for .card"]');
      expect(!!menuBtn, 'the row has a menu button').toBe(true);
      await act(async () => { menuBtn!.click(); await settle(10); });
      const fromButton = document.querySelector('.ctx-menu');
      expect(fromButton?.getAttribute('aria-label')).toBe('div · .card');
      expect(fromButton?.querySelector('.ctx-menu-tag')?.textContent).toBe('div');
      expect(groupsOf()).toEqual(['move', 'labels-and-styles', 'clipboard', 'visibility', 'structure', 'components']);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('Add child and Insert after call the structure insert callbacks', async () => {
    const inserted: Array<{ where: string }> = [];
    const searches: Array<{ where: string }> = [];
    const { container, root } = await setup({
      onInsertFromStructure: (_anchor: unknown, where: string) => inserted.push({ where }),
      onOpenInsertSearch: (_anchor: unknown, where: string) => searches.push({ where }),
    });
    try {
      await rightClick(container, 'card');
      expect(item(/^Add child$/)).toBeTruthy();
      expect(item(/^Add child…$/)).toBeTruthy();
      expect(item(/^Insert after$/)).toBeTruthy();
      expect(item(/^Insert after…$/)).toBeTruthy();
      expect(item(/^Wrap in Div/)).toBeTruthy();
      expect(item(/^Unwrap$/)).toBeTruthy();
      expect(item(/before/i)).toBeUndefined();
      await act(async () => { item(/^Add child$/)!.click(); await settle(5); });
      expect(inserted).toEqual([{ where: 'child' }]);
      await rightClick(container, 'card');
      await act(async () => { item(/^Insert after…$/)!.click(); await settle(5); });
      expect(searches).toEqual([{ where: 'after' }]);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('opening the menu on a selected row keeps the multi-selection', async () => {
    const selected: string[] = [];
    const wrapped: string[][] = [];
    const { container, root } = await setup({
      selectedId: 'card',
      selectedIds: ['card', 'other'],
      onSelect: (id: string) => selected.push(id),
      onWrapInDiv: (ids: readonly string[]) => wrapped.push([...ids]),
    });
    try {
      await rightClick(container, 'card');
      expect(selected).toEqual([]);
      await act(async () => { item(/^Wrap in Div/)!.click(); await settle(5); });
      expect(wrapped).toEqual([['card', 'other']]);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('opening the menu on an unselected row selects it', async () => {
    const selected: string[] = [];
    const { container, root } = await setup({
      selectedId: 'other',
      selectedIds: ['other'],
      onSelect: (id: string) => selected.push(id),
    });
    try {
      await rightClick(container, 'card');
      expect(selected).toEqual(['card']);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('Wrap in Div and Unwrap call the structure wrap callbacks', async () => {
    const wrapped: string[][] = [];
    const unwrapped: string[] = [];
    const host: Node = {
      id: 'wrap',
      kind: 'element',
      name: 'div',
      props: { class: { type: 'string', value: 'wrap' } },
      children: [el('h', 'h1')],
    };
    const { container, root } = await setup({
      pageState: { editable: true, model: { nodes: [host], imports: [] } },
      selectedId: 'wrap',
      selectedIds: ['wrap'],
      onWrapInDiv: (ids: readonly string[]) => wrapped.push([...ids]),
      onUnwrap: (id: string) => unwrapped.push(id),
    });
    try {
      await rightClick(container, 'wrap');
      await act(async () => { item(/^Wrap in Div/)!.click(); await settle(5); });
      expect(wrapped).toEqual([['wrap']]);
      await rightClick(container, 'wrap');
      await act(async () => { item(/^Unwrap$/)!.click(); await settle(5); });
      expect(unwrapped).toEqual(['wrap']);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('Change tag… is in labels-and-styles, and the tag chip opens the same list', async () => {
    const changed: Array<{ id: string; tag: string }> = [];
    const { container, root } = await setup({
      onChangeTag: (id: string, tag: string) => changed.push({ id, tag }),
    });
    try {
      await rightClick(container, 'other');
      const changeItem = item(/change tag/i);
      expect(!!changeItem, 'the menu offers Change tag').toBe(true);
      expect(changeItem?.closest('[data-menu-group="labels-and-styles"]')).not.toBeNull();
      await act(async () => { changeItem!.click(); await settle(5); });
      expect(document.querySelector('.ctx-menu')).toBeNull();
      const picker = container.querySelector('.structure-node[data-node-id="other"]')
        ?.parentElement?.querySelector('.structure-tag-picker');
      expect(picker?.getAttribute('role')).toBe('dialog');
      expect(document.querySelector('input[aria-label="Change <section> to…"]')).not.toBeNull();
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle(5);
      });
      const chip = container.querySelector<HTMLButtonElement>('.structure-node[data-node-id="other"] .structure-chip');
      expect(chip?.getAttribute('aria-label')).toBe('Change section to…');
      await act(async () => { chip!.click(); await settle(10); });
      const field = document.querySelector<HTMLInputElement>('input[aria-label="Change <section> to…"]');
      expect(!!field, 'the chip opens the change-tag list').toBe(true);
      expect(field?.placeholder).toBe('Change <section> to…');
      const options = [...document.querySelectorAll<HTMLButtonElement>('.structure-tag-option')].map((el) => el.textContent);
      expect(options).not.toContain('section');
      expect(options).toContain('article');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(field, 'art');
        field!.dispatchEvent(new Event('input', { bubbles: true }));
        field!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await settle(5);
      });
      expect(changed).toEqual([{ id: 'other', tag: 'article' }]);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('a tag in no family has a disabled chip and a disabled Change tag item', async () => {
    const changed: Array<{ id: string; tag: string }> = [];
    const img: Node = { id: 'pic', kind: 'element', name: 'img', props: {}, children: [] };
    const { container, root } = await setup({
      pageState: { editable: true, model: { nodes: [img], imports: [] } },
      onChangeTag: (id: string, tag: string) => changed.push({ id, tag }),
    });
    try {
      const chip = container.querySelector('.structure-node[data-node-id="pic"] .structure-chip');
      expect(chip?.classList.contains('is-disabled')).toBe(true);
      expect(chip?.tagName).toBe('SPAN');
      expect(chip?.hasAttribute('title')).toBe(false);
      await rightClick(container, 'pic');
      const changeItem = item(/change tag/i);
      expect(changeItem?.classList.contains('disabled')).toBe(true);
      expect(changeItem?.getAttribute('title')).toBe('This tag has no related tags.');
      await act(async () => { changeItem!.click(); await settle(5); });
      expect(changed).toEqual([]);
      expect(document.querySelector('input[aria-label="Change img to…"]')).toBeNull();
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('an element menu omits Unlink and a component menu omits Convert', async () => {
    const { container, root } = await setup();
    try {
      await rightClick(container, 'card');
      expect(item(/Unlink component/)).toBeUndefined();
      expect(item(/Convert to component/)).toBeTruthy();
      expect(item(/^Delete/)?.classList.contains('is-danger')).toBe(true);
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle(5);
      });
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
    const host: Node = { id: 'btn', kind: 'component', name: 'Button', props: {}, children: [] };
    const second = await setup({
      pageState: { editable: true, model: { nodes: [host], imports: [] } },
    });
    try {
      await rightClick(second.container, 'btn');
      expect(item(/Unlink component/)).toBeTruthy();
      expect(item(/Convert to component/)).toBeUndefined();
    } finally {
      second.root.unmount();
      second.container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('the change-tag picker labels a as a link and shows no matches', async () => {
    const btn: Node = {
      id: 'btn',
      kind: 'element',
      name: 'button',
      props: { class: { type: 'string', value: 'btn' } },
      children: [],
    };
    const { container, root } = await setup({
      pageState: { editable: true, model: { nodes: [btn], imports: [] } },
    });
    try {
      const chip = container.querySelector<HTMLButtonElement>('.structure-node[data-node-id="btn"] .structure-chip');
      await act(async () => { chip!.click(); await settle(10); });
      const names = [...document.querySelectorAll<HTMLButtonElement>('.structure-tag-option')].map((el) => el.textContent);
      expect(names).toEqual(['a [Link]']);
      expect(names).not.toContain('button');
      const field = document.querySelector<HTMLInputElement>('input[aria-label="Change <button> to…"]');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(field, 'zzz');
        field!.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(0);
      });
      expect(document.querySelector('.structure-tag-empty')?.textContent).toBe('No related tag matches');
      expect(document.querySelectorAll('.structure-tag-option')).toHaveLength(0);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('the Move row offers four arrow buttons and Move down reorders siblings', async () => {
    const moved: Array<{ id: string; dir: string }> = [];
    const { container, root } = await setup({
      onMoveStructure: (id: string, dir: string) => moved.push({ id, dir }),
    });
    try {
      await rightClick(container, 'card');
      const row = document.querySelector('[data-menu-group="move"] [aria-label="Move"]');
      expect(row?.textContent).toContain('Move');
      const labels = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-group="move"] [role="menuitem"]')]
        .map((btn) => btn.getAttribute('aria-label'));
      expect(labels).toEqual(['Move out', 'Move in', 'Move up', 'Move down']);
      const arrows = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-group="move"] [role="menuitem"]')]
        .map((btn) => btn.textContent);
      expect(arrows).toEqual(['←', '→', '↑', '↓']);
      const down = document.querySelector<HTMLButtonElement>('[aria-label="Move down"]');
      expect(down?.disabled).toBe(false);
      await act(async () => { down!.click(); await settle(5); });
      expect(moved).toEqual([{ id: 'card', dir: 'down' }]);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
