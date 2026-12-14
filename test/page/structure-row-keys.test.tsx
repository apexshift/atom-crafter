// @vitest-environment jsdom

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, test } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { matchEvent, type AppMode } from '../../electron-renderer/app/shortcuts/matcher.ts';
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

const el = (id: string, name: string, children: Node[] = []): Node => ({
  id,
  kind: 'element',
  name,
  props: { class: { type: 'string', value: id } },
  children,
});

const page = (): Node[] => [
  el('sec', 'section', [el('title', 'h1'), el('wrap', 'div', [el('copy', 'p')])]),
  el('foot', 'footer'),
];

type Pick = { id: string; scope: 'before' | 'after' | null };

function harness() {
  usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const picks: Pick[] = [];
  const nodes = page();

  const render = async (selectedId: string | null) => {
    await act(async () => {
      root.render(
        React.createElement(WithPanelView, null, React.createElement(asLoose(StructurePanel), {
          pageState: { editable: true, model: { nodes, imports: [] } },
          layouts: [],
          currentLayoutName: '',
          selectedId,
          beforeIds: new Set<string>(),
          afterIds: new Set<string>(),
          pseudoScope: null,
          onSelect: (id: string, scope?: Pick['scope']) => picks.push({ id, scope: scope ?? null }),
          onDropComponent: () => {},
          onMoveNode: () => {},
          onRemoveNode: () => {},
          onCopyNode: () => {},
          onDuplicateNode: () => {},
          onConvertNode: () => {},
          onUnlinkNode: () => {},
          onPasteNode: () => {},
          onRawChange: () => {},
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

  const row = (id: string) =>
    id === 'frontmatter'
      ? host.querySelector<HTMLElement>('.frontmatter-node')!
      : host.querySelector<HTMLElement>(`.structure-node[data-node-id="${id}"]`)!;

  const press = async (target: EventTarget, key: string, mods: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods });
    await act(async () => {
      target.dispatchEvent(event);
      await settle(0);
    });
    return event;
  };

  const focusRow = async (id: string) => {
    await act(async () => {
      row(id).focus();
      await settle(0);
    });
  };

  const unmount = async () => {
    await act(async () => { root.unmount(); });
    host.remove();
  };

  return { host, picks, render, expandAll, row, press, focusRow, unmount };
}

describe('keys while a Structure row has focus', () => {
  test('↓ ↑ → ← Home End follow the rows as drawn', async () => {
    const ui = harness();
    await ui.render('title');
    await ui.expandAll();
    await ui.focusRow('title');

    const down = await ui.press(ui.row('title'), 'ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(ui.picks.at(-1)).toEqual({ id: 'wrap', scope: null });

    await ui.render('wrap');
    expect(document.activeElement).toBe(ui.row('wrap'));

    await ui.press(ui.row('wrap'), 'ArrowRight');
    expect(ui.picks.at(-1)).toEqual({ id: 'copy', scope: null });

    await ui.render('copy');
    await ui.press(ui.row('copy'), 'ArrowDown');
    expect(ui.picks.at(-1)).toEqual({ id: 'foot', scope: null });

    await ui.press(ui.row('copy'), 'ArrowLeft');
    expect(ui.picks.at(-1)).toEqual({ id: 'wrap', scope: null });

    await ui.press(ui.row('copy'), 'Home');
    expect(ui.picks.at(-1)).toEqual({ id: 'frontmatter', scope: null });

    await ui.press(ui.row('copy'), 'End');
    expect(ui.picks.at(-1)).toEqual({ id: 'foot', scope: null });

    await ui.render('wrap');
    expect(document.activeElement).toBe(ui.row('wrap'));
    const picked = ui.picks.length;
    await ui.press(ui.row('wrap'), 'ArrowLeft');
    expect(ui.row('wrap').getAttribute('aria-expanded')).toBe('false');
    expect(ui.row('copy')).toBeNull();
    await ui.press(ui.row('wrap'), 'ArrowRight');
    expect(ui.row('wrap').getAttribute('aria-expanded')).toBe('true');
    expect(ui.picks.length).toBe(picked);

    await ui.render('sec');
    await ui.press(ui.row('sec'), 'ArrowLeft');
    expect(ui.row('sec').getAttribute('aria-expanded')).toBe('true');
    expect(ui.row('sec').querySelector('[aria-label="Collapse .sec"]')).toBeNull();
    expect(ui.row('title')).not.toBeNull();
    expect(ui.picks.length).toBe(picked);

    await ui.unmount();
  });

  test('the frontmatter row takes focus and ↓ leaves it for the first page row', async () => {
    const ui = harness();
    await ui.render('frontmatter');
    await ui.focusRow('frontmatter');
    expect(document.activeElement).toBe(ui.row('frontmatter'));

    await ui.press(ui.row('frontmatter'), 'ArrowDown');
    expect(ui.picks.at(-1)).toEqual({ id: 'sec', scope: null });

    await ui.unmount();
  });

  test('letters do not move the selection', async () => {
    const ui = harness();
    await ui.render('title');
    await ui.expandAll();
    await ui.focusRow('title');

    await ui.press(ui.row('title'), 'f');
    expect(ui.picks).toEqual([]);

    await ui.unmount();
  });

  test('Delete, ⌘D, ⌘C, ⌘V, ⌘E and Enter still reach the global commands', async () => {
    const ui = harness();
    await ui.render('title');
    await ui.expandAll();
    await ui.focusRow('title');

    const mode: AppMode = { preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false };
    const heard: Array<{ command: string | null; prevented: boolean }> = [];
    const listen = (e: Event) => {
      if (e instanceof KeyboardEvent) heard.push({ command: matchEvent(e, mode), prevented: e.defaultPrevented });
    };
    document.addEventListener('keydown', listen);

    await ui.press(ui.row('title'), 'Delete');
    await ui.press(ui.row('title'), 'Backspace');
    await ui.press(ui.row('title'), 'd', { metaKey: true });
    await ui.press(ui.row('title'), 'c', { metaKey: true });
    await ui.press(ui.row('title'), 'v', { metaKey: true });
    await ui.press(ui.row('title'), 'e', { metaKey: true });
    await ui.press(ui.row('title'), 'Enter');
    document.removeEventListener('keydown', listen);

    expect(heard.map((h) => h.command)).toEqual([
      'deleteElement',
      'deleteElement',
      'duplicateElement',
      'copy',
      'paste',
      'insert',
      'editCodeForSelection',
    ]);
    expect(heard.every((h) => !h.prevented)).toBe(true);
    expect(ui.picks).toEqual([]);

    await ui.unmount();
  });
});

describe('keys from outside Structure', () => {
  test('a window keydown keeps the parent, child and sibling walk', async () => {
    const ui = harness();
    await ui.render('sec');
    await ui.expandAll();

    await ui.press(window, 'ArrowRight');
    expect(ui.picks.at(-1)).toEqual({ id: 'foot', scope: null });

    await ui.render('title');
    const picked = ui.picks.length;
    await ui.press(document, 'ArrowDown');
    expect(ui.picks.length).toBe(picked);

    await ui.press(document, 'ArrowUp');
    expect(ui.picks.at(-1)).toEqual({ id: 'sec', scope: null });

    await ui.unmount();
  });
});

describe('the buttons on a hovered row', () => {
  const press = async (button: HTMLElement | null) => {
    if (!button) throw new Error('no button');
    await act(async () => {
      button.click();
      await settle(0);
    });
  };
  const button = (row: HTMLElement, label: string) => row.querySelector<HTMLElement>(`button[aria-label="${label}"]`);

  test('the branch toggle opens and closes everything inside a row, and the root stays open', async () => {
    const ui = harness();
    await ui.render(null);
    expect(ui.row('copy')).toBeNull();
    expect(button(ui.row('title'), 'Expand this and everything inside')).toBeNull();

    await press(button(ui.row('sec'), 'Expand this and everything inside'));
    expect(ui.row('copy')).not.toBeNull();

    await press(button(ui.row('sec'), 'Collapse this and everything inside'));
    expect(ui.row('copy')).toBeNull();
    expect(ui.row('wrap')).not.toBeNull();
    expect(ui.row('sec').getAttribute('aria-expanded')).toBe('true');
    expect(ui.picks).toEqual([]);

    await ui.unmount();
  });

  test('⠇ opens the row menu, and Unlink lives there', async () => {
    const ui = harness();
    await ui.render(null);

    await press(button(ui.row('sec'), 'Element actions'));
    const items = [...ui.host.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent ?? '');
    expect(items.some((text) => text.startsWith('Unlink component'))).toBe(true);
    expect(ui.picks.at(-1)).toEqual({ id: 'sec', scope: null });

    await ui.unmount();
  });

  test('pressing a hover button leaves focus on the row', async () => {
    const ui = harness();
    await ui.render(null);
    for (const label of ['Expand this and everything inside', 'Element actions']) {
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      button(ui.row('sec'), label)?.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
    }
    await ui.unmount();
  });
});
