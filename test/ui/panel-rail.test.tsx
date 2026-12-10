// @vitest-environment jsdom
// Panel.Rail compound sub-component (#426, #433). Seam: Panel.Rail + panel store + keyboard shortcuts.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { AppModeContext } from '../../electron-renderer/shortcuts/appModeContext.ts';
import type { RailTab } from '../../electron-renderer/primitives/ui/Rail.tsx';

const MockIcon = () => React.createElement('span', null, 'i');

const PAGES_TAB: RailTab = { id: 'pages', commandId: 'togglePagesPanel', Icon: MockIcon };
const NAV_TAB: RailTab = { id: 'structure', commandId: 'toggleStructurePanel', Icon: MockIcon };

const GROUPS: RailTab[][] = [[PAGES_TAB], [NAV_TAB]];

const DEFAULT_APP_MODE = {
  preview: false,
  cms: false,
  codeDock: false,
  codeFullscreen: false,
  drilledIn: false,
};

function settle(ms = 0) {
  return new Promise((r) => setTimeout(r, ms));
}

describe('Panel.Rail (#426, #433)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: null }, inspector: { view: null } });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  });

  async function mountRail() {
    await act(async () => {
      root.render(
        React.createElement(
          AppModeContext.Provider,
          { value: DEFAULT_APP_MODE },
          React.createElement(
            Panel,
            { name: 'manager', available: true },
            React.createElement(Panel.Rail, { groups: GROUPS }),
          ),
        ),
      );
      await settle(0);
    });
  }

  function tabs(): HTMLElement[] {
    return [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
  }

  test('renders data-tab buttons for all groups', async () => {
    await mountRail();
    const ids = tabs().map((b) => b.getAttribute('data-tab'));
    expect(ids).toContain('pages');
    expect(ids).toContain('structure');
  });

  test('clicking a rail button calls toggleView on the store', async () => {
    await mountRail();
    const pagesBtn = host.querySelector<HTMLElement>('[data-tab="pages"]')!;
    expect(pagesBtn).toBeTruthy();
    await act(async () => {
      pagesBtn.click();
    });
    expect(usePanelStore.getState().manager.view).toBe('pages');
  });

  test('clicking the active tab collapses the view', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await mountRail();
    const pagesBtn = host.querySelector<HTMLElement>('[data-tab="pages"]')!;
    await act(async () => {
      pagesBtn.click();
    });
    expect(usePanelStore.getState().manager.view).toBeNull();
  });

  test('P key (togglePagesPanel) calls toggleView via matchEvent', async () => {
    await mountRail();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', bubbles: true, cancelable: true }));
    });
    expect(usePanelStore.getState().manager.view).toBe('pages');
  });

  test('Z key (toggleStructurePanel) calls toggleView via matchEvent', async () => {
    await mountRail();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true, cancelable: true }));
    });
    expect(usePanelStore.getState().manager.view).toBe('structure');
  });

  test('active rail button matches the store view', async () => {
    usePanelStore.setState({ manager: { view: 'structure' } });
    await mountRail();
    const navBtn = host.querySelector<HTMLElement>('[data-tab="structure"]')!;
    expect(navBtn.classList.contains('is-active')).toBe(true);
    const pagesBtn = host.querySelector<HTMLElement>('[data-tab="pages"]')!;
    expect(pagesBtn.classList.contains('is-active')).toBe(false);
  });

  test('rail root is a tablist with orientation and label', async () => {
    await mountRail();
    const tablist = host.querySelector<HTMLElement>('[role="tablist"]')!;
    expect(tablist).toBeTruthy();
    expect(tablist.classList.contains('rail')).toBe(true);
    expect(tablist.getAttribute('aria-orientation')).toBe('vertical');
    expect(tablist.getAttribute('aria-label')).toBeTruthy();
    expect(tablist.id).toBeTruthy();
  });

  test('each tab has role, aria-selected, aria ids, and Button classes', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await mountRail();
    const all = tabs();
    expect(all).toHaveLength(2);
    const railId = host.querySelector('[role="tablist"]')!.id;

    for (const tab of all) {
      expect(tab.classList.contains('ui-button')).toBe(true);
      expect(tab.classList.contains('rail-btn')).toBe(false);
      expect(tab.getAttribute('role')).toBe('tab');
      const viewId = tab.getAttribute('data-tab')!;
      expect(tab.id).toBe(`${railId}-tab-${viewId}`);
      expect(tab.getAttribute('aria-controls')).toBe(`${railId}-view-${viewId}`);
    }

    const pages = host.querySelector<HTMLElement>('[data-tab="pages"]')!;
    const nav = host.querySelector<HTMLElement>('[data-tab="structure"]')!;
    expect(pages.getAttribute('aria-selected')).toBe('true');
    expect(nav.getAttribute('aria-selected')).toBe('false');
  });

  test('roving tabindex: active tab is 0, others are -1', async () => {
    usePanelStore.setState({ manager: { view: 'structure' } });
    await mountRail();
    const pages = host.querySelector<HTMLElement>('[data-tab="pages"]')!;
    const nav = host.querySelector<HTMLElement>('[data-tab="structure"]')!;
    expect(nav.tabIndex).toBe(0);
    expect(pages.tabIndex).toBe(-1);
  });

  test('ArrowDown / ArrowUp move focus without calling toggleView', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await mountRail();
    const [pages, nav] = tabs();
    const tablist = host.querySelector<HTMLElement>('[role="tablist"]')!;

    await act(async () => {
      pages.focus();
    });
    expect(document.activeElement).toBe(pages);

    await act(async () => {
      tablist.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(nav);
    expect(usePanelStore.getState().manager.view).toBe('pages');

    await act(async () => {
      tablist.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(pages);
    expect(usePanelStore.getState().manager.view).toBe('pages');
  });

  test('Home / End move focus to first / last tab', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await mountRail();
    const [pages, nav] = tabs();
    const tablist = host.querySelector<HTMLElement>('[role="tablist"]')!;

    await act(async () => {
      pages.focus();
      tablist.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(nav);

    await act(async () => {
      tablist.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(pages);
  });

  test('arrow navigation wraps around', async () => {
    usePanelStore.setState({ manager: { view: 'structure' } });
    await mountRail();
    const [pages, nav] = tabs();
    const tablist = host.querySelector<HTMLElement>('[role="tablist"]')!;

    await act(async () => {
      nav.focus();
      tablist.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(pages);

    await act(async () => {
      tablist.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(nav);
  });
});
