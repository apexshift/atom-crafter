// @vitest-environment jsdom
// Panel.Rail compound sub-component (#426). Seam: Panel.Rail + panel store + keyboard shortcuts.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Panel from '../src/ui/Panel.tsx';
import { usePanelStore } from '../src/store/panels.ts';
import { AppModeContext } from '../src/shortcuts/appModeContext.ts';
import type { RailTab } from '../src/ui/Rail.tsx';

const MockIcon = () => React.createElement('span', null, 'i');

const PAGES_TAB: RailTab = { id: 'pages', commandId: 'togglePagesPanel', Icon: MockIcon };
const NAV_TAB: RailTab = { id: 'navigator', commandId: 'toggleNavigatorPanel', Icon: MockIcon };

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

describe('Panel.Rail (#426)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('avb', { platform: 'darwin' });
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

  test('renders data-tab buttons for all groups', async () => {
    await mountRail();
    const tabs = [...host.querySelectorAll('.rail-btn[data-tab]')].map((b) =>
      b.getAttribute('data-tab'),
    );
    expect(tabs).toContain('pages');
    expect(tabs).toContain('navigator');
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

  test('Z key (toggleNavigatorPanel) calls toggleView via matchEvent', async () => {
    await mountRail();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true, cancelable: true }));
    });
    expect(usePanelStore.getState().manager.view).toBe('navigator');
  });

  test('active rail button matches the store view', async () => {
    usePanelStore.setState({ manager: { view: 'navigator' } });
    await mountRail();
    const navBtn = host.querySelector<HTMLElement>('[data-tab="navigator"]')!;
    expect(navBtn.classList.contains('on')).toBe(true);
    const pagesBtn = host.querySelector<HTMLElement>('[data-tab="pages"]')!;
    expect(pagesBtn.classList.contains('on')).toBe(false);
  });
});
