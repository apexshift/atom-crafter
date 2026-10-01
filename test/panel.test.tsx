// @vitest-environment jsdom
// Panel compound component (#426). Seam: Panel root + Panel.View + panel store.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Panel from '../src/ui/Panel.tsx';
import { usePanelStore } from '../src/store/panels.ts';

function settle(ms = 0) {
  return new Promise((r) => setTimeout(r, ms));
}

describe('Panel root (#426)', () => {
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

  async function mountPanel(name: 'manager' | 'inspector', available: boolean, content?: React.ReactNode) {
    await act(async () => {
      root.render(
        React.createElement(Panel, { name, available }, content),
      );
      await settle(0);
    });
  }

  test('data-panel reflects the name prop', async () => {
    await mountPanel('manager', true);
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('data-panel')).toBe('manager');
  });

  test('data-panel-state is "active" when available=true', async () => {
    await mountPanel('manager', true);
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('data-panel-state')).toBe('active');
  });

  test('data-panel-state is "inactive" when available=false', async () => {
    await mountPanel('inspector', false);
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('data-panel-state')).toBe('inactive');
  });

  test('data-panel-state defaults to "active" when available is omitted', async () => {
    await act(async () => {
      root.render(React.createElement(Panel, { name: 'manager' }));
      await settle(0);
    });
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('data-panel-state')).toBe('active');
  });
});

describe('Panel.View (#426)', () => {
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

  async function mountWithView(viewId: string | null) {
    usePanelStore.setState({ manager: { view: viewId } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages', title: 'Pages' },
            React.createElement('span', null, 'pages content'),
          ),
          React.createElement(
            Panel.View,
            { id: 'navigator', title: 'Navigator' },
            React.createElement('span', null, 'nav content'),
          ),
        ),
      );
      await settle(0);
    });
  }

  test('only the active view renders its children', async () => {
    await mountWithView('pages');
    expect(host.querySelector('[data-panel-view="pages"]')).toBeTruthy();
    expect(host.querySelector('[data-panel-view="navigator"]')).toBeNull();
    expect(host.textContent).toContain('pages content');
    expect(host.textContent).not.toContain('nav content');
  });

  test('no view renders when store view is null', async () => {
    await mountWithView(null);
    expect(host.querySelector('[data-panel-view]')).toBeNull();
  });

  test('data-panel-view reflects the active view id', async () => {
    await mountWithView('navigator');
    const pane = host.querySelector('[data-panel-view]');
    expect(pane?.getAttribute('data-panel-view')).toBe('navigator');
  });

  test('panel__pane__footer renders only when footer prop is provided', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages', title: 'Pages', footer: React.createElement('span', null, 'footer') },
            'body',
          ),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__pane__footer')).toBeTruthy();
  });

  test('panel__pane__footer is absent when footer prop is omitted', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(Panel.View, { id: 'pages', title: 'Pages' }, 'body'),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__pane__footer')).toBeNull();
  });

  test('panel__pane__header and panel__pane__body are always rendered for the active view', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(Panel.View, { id: 'pages', title: 'Pages' }, 'body'),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__pane__header')).toBeTruthy();
    expect(host.querySelector('.panel__pane__body')).toBeTruthy();
  });
});
