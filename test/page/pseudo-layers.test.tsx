// @vitest-environment jsdom
// Pseudo layers on an element: rows, selection, and scope. The Structure seam.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, test } from 'vitest';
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

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent {
  if (typeof C !== 'function') throw new Error('expected component');
  return C as LooseComponent;
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const el = (
  id: string,
  name: string,
  children: Node[] = [],
  extra: Record<string, { type: 'string'; value: string }> = {},
): Node => ({
  id,
  kind: 'element',
  name,
  props: { class: { type: 'string', value: id }, ...extra },
  children,
});

type Scope = 'before' | 'after' | null;

function harness() {
  usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const picks: { id: string; scope: Scope }[] = [];
  const hovers: Array<string | null> = [];

  const render = async (nodes: Node[], extra: Record<string, unknown> = {}) => {
    await act(async () => {
      root.render(
        React.createElement(WithPanelView, null, React.createElement(asLoose(StructurePanel), {
          pageState: { editable: true, model: { nodes, imports: [] } },
          layouts: [],
          currentLayoutName: '',
          selectedId: null,
          beforeIds: new Set<string>(),
          afterIds: new Set<string>(),
          pseudoScope: null,
          onSelect: (id: string, scope?: Scope) => picks.push({ id, scope: scope ?? null }),
          onDropComponent: () => {},
          onMoveNode: () => {},
          onRemoveNode: () => {},
          onCopyNode: () => {},
          onDuplicateNode: () => {},
          onPasteNode: () => {},
          onChangeLayout: () => {},
          onRawChange: () => {},
          onHoverNode: (id: string | null) => hovers.push(id),
          hasClipboard: false,
          ...extra,
        })),
      );
      await settle(20);
    });
  };

  const expandAll = async () => {
    await act(async () => {
      host.querySelector<HTMLElement>('.panel__head button')!.click();
      await settle(20);
    });
  };

  const labels = () =>
    [...host.querySelectorAll<HTMLElement>('.structure-node')].map((row) => {
      if (row.classList.contains('structure-lane-head')) {
        const kind = row.querySelector('.structure-box-kind')?.textContent || '';
        const name = row.querySelector('.label')?.textContent || '';
        return `${kind}${name}`;
      }
      if (row.classList.contains('frontmatter-node')) return 'Frontmatter';
      const label = row.querySelector('.label')?.textContent || '';
      const chip = row.querySelector('.structure-chip')?.getAttribute('title') || row.querySelector('.structure-chip')?.textContent || '';
      return label || chip;
    });

  const layer = (id: string, pseudo: 'before' | 'after') =>
    host.querySelector<HTMLElement>(`.structure-node[data-pseudo="${pseudo}"][data-pseudo-for="${id}"]`);

  const row = (id: string) =>
    host.querySelector<HTMLElement>(`.structure-node[data-node-id="${id}"]:not([data-pseudo])`);

  return { host, root, picks, hovers, render, expandAll, labels, layer, row };
}

describe('pseudo layers on an element', () => {
  test('a generated ::before is the first child and ::after is the last', async () => {
    const ui = harness();
    const section = el('section', 'section', [el('title', 'h1')]);
    await ui.render([section], { beforeIds: new Set(['section']), afterIds: new Set(['section']) });
    await ui.expandAll();

    expect(ui.labels().filter((label) => label !== 'Frontmatter')).toEqual(['.section', '::before', '.title', '::after']);
    expect(ui.layer('section', 'before')?.getAttribute('draggable')).toBe('false');
    expect(ui.layer('title', 'before')).toBeNull();

    await act(async () => { ui.root.unmount(); });
  });

  test('a leaf and an element whose text is folded away still show the row and a disclosure', async () => {
    const ui = harness();
    const leaf = el('leaf', 'div');
    const words = el('words', 'p', [{ id: 'w', kind: 'text', value: 'Hello' }]);
    await ui.render([leaf, words], { beforeIds: new Set(['leaf', 'words']) });
    await ui.expandAll();

    expect(ui.layer('leaf', 'before')).not.toBeNull();
    expect(ui.row('leaf')?.getAttribute('aria-expanded')).toBe('true');
    expect(ui.layer('words', 'before')).not.toBeNull();
    expect(ui.labels().some((label) => label === 'Hello')).toBe(false);

    await act(async () => { ui.root.unmount(); });
  });

  test('::before sits before a named slot and ::after sits after it', async () => {
    const ui = harness();
    const media = el('media', 'img', [], { slot: { type: 'string', value: 'media' } });
    const card: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [media] };
    await ui.render([card], {
      beforeIds: new Set(['card']),
      afterIds: new Set(['card']),
      insertables: [{ name: 'Card', slots: ['media', 'body'] }],
    });
    await ui.expandAll();

    const labels = ui.labels().filter((label) => label !== 'Frontmatter');
    expect(labels[0]).toBe('Card');
    expect(labels[1]).toBe('::before');
    expect(labels[2]).toBe('Slot / media');
    expect(labels.at(-1)).toBe('::after');
    expect(labels.indexOf('::before')).toBeLessThan(labels.lastIndexOf('.media'));

    await act(async () => { ui.root.unmount(); });
  });

  test('selecting a pseudo layer marks that row, and the element row clears the scope', async () => {
    const ui = harness();
    const section = el('section', 'section', [el('title', 'h1')]);
    await ui.render([section], {
      selectedId: 'section',
      pseudoScope: 'before',
      beforeIds: new Set(['section']),
    });
    await ui.expandAll();

    expect(ui.layer('section', 'before')?.classList.contains('selected')).toBe(true);
    expect(ui.layer('section', 'before')?.getAttribute('aria-selected')).toBe('true');
    expect(ui.row('section')?.classList.contains('selected')).toBe(false);
    expect(ui.row('section')?.getAttribute('aria-expanded')).toBe('true');

    ui.layer('section', 'before')?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(ui.hovers.at(-1)).toBe('section');

    await act(async () => {
      ui.row('section')!.click();
      await settle(0);
    });
    expect(ui.picks.at(-1)).toEqual({ id: 'section', scope: null });

    await act(async () => { ui.root.unmount(); });
  });

  test('arrow down from the element lands on ::before', async () => {
    const ui = harness();
    const section = el('section', 'section', [el('title', 'h1')]);
    await ui.render([section], {
      selectedId: 'section',
      beforeIds: new Set(['section']),
      afterIds: new Set(['section']),
    });
    await ui.expandAll();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await settle(0);
    });
    expect(ui.picks.at(-1)).toEqual({ id: 'section', scope: 'before' });

    await act(async () => { ui.root.unmount(); });
  });

  test('a scope whose box is no longer generated clears, and the page node stays selected', async () => {
    const ui = harness();
    const section = el('section', 'section');
    const scoped = { selectedId: 'section', pseudoScope: 'before' };
    await ui.render([section], { ...scoped, beforeIds: new Set(['section']) });
    expect(ui.picks).toEqual([]);

    await ui.render([section], { ...scoped, beforeIds: new Set() });

    expect(ui.layer('section', 'before')).toBeNull();
    expect(ui.picks.at(-1)).toEqual({ id: 'section', scope: null });

    await act(async () => { ui.root.unmount(); });
  });

  test('a scope whose box has not been generated yet stays', async () => {
    const ui = harness();
    const section = el('section', 'section');
    await ui.render([section], {
      selectedId: 'section',
      pseudoScope: 'after',
      beforeIds: new Set(['section']),
      afterIds: new Set(),
    });

    expect(ui.picks).toEqual([]);

    await act(async () => { ui.root.unmount(); });
  });
});
